"""
Authoritative server-side basket pricing, coupon evaluation, atomic usage claim,
and full bill breakdown calculations. Never trusts client prices or discounts.
"""

from datetime import datetime, timezone
from typing import Any, Optional
from fastapi import HTTPException, status
from pymongo import ReturnDocument

from app.services.delivery_zone import GST_RATE, PLATFORM_FEE_INR
from app.services.ownership import parse_object_id


NON_CANCELLED_STATUSES = [
    "Placed",
    "Accepted",
    "Preparing",
    "Picked Up",
    "Out for Delivery",
    "Delivered",
]
MAX_QTY_PER_ITEM = 20
MAX_ITEMS_PER_BASKET = 50


async def compute_basket_from_db(
    db: Any,
    restaurant_id: str,
    cart_items: list[Any],
    strict: bool = True,
) -> dict[str, Any]:
    """
    Reload menu item prices, size deltas, add-on prices, and availability from MongoDB.
    When `strict=False` (basket refresh), flags unavailable or changed-price items cleanly.
    """
    rest_oid = parse_object_id(restaurant_id, "restaurant_id")
    restaurant = await db.restaurants.find_one({"_id": rest_oid})
    if not restaurant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Restaurant not found.")

    if strict and not restaurant.get("is_open", True):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Restaurant is currently closed.")

    total_units = sum(int(i.qty) for i in cart_items)
    if total_units > MAX_ITEMS_PER_BASKET:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can order up to {MAX_ITEMS_PER_BASKET} items per basket.",
        )

    item_oids = [parse_object_id(i.menu_item_id, "menu_item_id") for i in cart_items]
    menu_docs = await db.menu_items.find(
        {"_id": {"$in": item_oids}, "restaurant_id": rest_oid}
    ).to_list(length=100)
    menu_by_id = {str(m["_id"]): m for m in menu_docs}

    order_items: list[dict[str, Any]] = []
    notices: list[str] = []
    subtotal = 0.0

    for item in cart_items:
        if int(item.qty) > MAX_QTY_PER_ITEM:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum {MAX_QTY_PER_ITEM} units allowed per dish.",
            )
        doc = menu_by_id.get(item.menu_item_id)
        if not doc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Menu item '{item.menu_item_id}' does not belong to this restaurant.",
            )
        available = bool(doc.get("is_available", True))
        if strict and not available:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"'{doc['name']}' is currently sold out.",
            )
        if not available:
            notices.append(f"'{doc['name']}' is no longer available and cannot be ordered.")

        base_price = float(doc["price"])
        size_label = getattr(item, "size_label", "") or ""
        size_delta = 0.0
        if size_label:
            matched_size = next(
                (s for s in (doc.get("sizes") or []) if str(s.get("label", "")).lower() == size_label.lower()),
                None,
            )
            if matched_size:
                size_delta = float(matched_size.get("price_delta", 0))
                size_label = str(matched_size.get("label", size_label))

        req_addons = list(getattr(item, "addons", []) or [])
        valid_addons: list[dict[str, Any]] = []
        addons_total = 0.0
        addon_lookup = {
            str(a.get("name", "")).lower(): a for a in (doc.get("addons") or [])
        }
        for ad_name in req_addons:
            found = addon_lookup.get(str(ad_name).strip().lower())
            if found:
                ad_price = float(found.get("price", 0))
                addons_total += ad_price
                valid_addons.append({"name": found["name"], "price": ad_price})

        unit_price = round(base_price + size_delta + addons_total, 2)
        client_price = getattr(item, "client_price", None)
        if not strict and available and client_price is not None and abs(float(client_price) - unit_price) > 0.01:
            notices.append(
                f"'{doc['name']}' price updated from ₹{float(client_price):.0f} to ₹{unit_price:.0f}."
            )
        if available:
            subtotal += unit_price * int(item.qty)

        order_items.append(
            {
                "menu_item_id": doc["_id"],
                "name": doc["name"],
                "price": unit_price,
                "base_price": base_price,
                "qty": int(item.qty),
                "size_label": size_label,
                "addons": valid_addons,
                "notes": (item.notes or "").strip(),
                "is_veg": bool(doc.get("is_veg", True)),
                "is_available": available,
                "image_url": doc.get("image_url", ""),
            }
        )

    return {
        "restaurant": restaurant,
        "order_items": order_items,
        "subtotal": round(subtotal, 2),
        "total_units": total_units,
        "notices": notices,
    }


def _to_utc(dt: Any) -> Optional[datetime]:
    if not isinstance(dt, datetime):
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def evaluate_coupon(
    db: Any,
    coupon_doc: Optional[dict[str, Any]],
    user_id: str,
    restaurant: dict[str, Any],
    subtotal: float,
    delivery_fee: float,
) -> dict[str, Any]:
    """Validate all business rules for `coupon_doc` and compute exact savings or reason."""
    if not coupon_doc:
        return {"valid": False, "reason": "Coupon code not found.", "discount": 0.0, "delivery_fee_discount": 0.0}

    if not coupon_doc.get("active", True):
        return {"valid": False, "reason": "This coupon is currently disabled.", "discount": 0.0, "delivery_fee_discount": 0.0}

    now = datetime.now(timezone.utc)
    start_dt = _to_utc(coupon_doc.get("start_date"))
    end_dt = _to_utc(coupon_doc.get("end_date"))
    if start_dt and now < start_dt:
        return {"valid": False, "reason": "Coupon promotion has not started yet.", "discount": 0.0, "delivery_fee_discount": 0.0}
    if end_dt and now > end_dt:
        return {"valid": False, "reason": "Expired", "discount": 0.0, "delivery_fee_discount": 0.0}

    usage_limit = coupon_doc.get("usage_limit")
    used_count = int(coupon_doc.get("used_count", 0))
    if usage_limit is not None and used_count >= int(usage_limit):
        return {"valid": False, "reason": "Coupon usage limit reached", "discount": 0.0, "delivery_fee_discount": 0.0}

    uid_oid = parse_object_id(user_id, "user_id")
    code = str(coupon_doc.get("code", "")).upper()

    if coupon_doc.get("first_order_only"):
        prior_orders = await db.orders.count_documents(
            {"customer_id": uid_oid, "status": {"$in": NON_CANCELLED_STATUSES}}
        )
        if prior_orders > 0:
            return {"valid": False, "reason": "Valid only on first order", "discount": 0.0, "delivery_fee_discount": 0.0}

    per_user_limit = int(coupon_doc.get("per_user_limit", 1))
    used_by_user = await db.orders.count_documents(
        {
            "customer_id": uid_oid,
            "coupon_code": code,
            "status": {"$in": NON_CANCELLED_STATUSES},
        }
    )
    if used_by_user >= per_user_limit:
        return {"valid": False, "reason": "Usage limit reached for your account", "discount": 0.0, "delivery_fee_discount": 0.0}

    rest_restrict = coupon_doc.get("restaurant_id")
    if rest_restrict and str(rest_restrict) != str(restaurant["_id"]):
        return {"valid": False, "reason": "Valid only on selected kitchen", "discount": 0.0, "delivery_fee_discount": 0.0}

    cuisine_restrict = str(coupon_doc.get("cuisine") or "").strip()
    if cuisine_restrict:
        rest_cuisines = [str(c).lower() for c in (restaurant.get("cuisines") or [restaurant.get("category", "")])]
        if cuisine_restrict.lower() not in rest_cuisines:
            return {
                "valid": False,
                "reason": f"Valid only on {cuisine_restrict} kitchens",
                "discount": 0.0,
                "delivery_fee_discount": 0.0,
            }

    min_order = float(coupon_doc.get("min_order", 0))
    if subtotal < min_order:
        needed = int(round(min_order - subtotal))
        return {
            "valid": False,
            "reason": f"Add ₹{needed} more to unlock",
            "discount": 0.0,
            "delivery_fee_discount": 0.0,
        }

    c_type = coupon_doc.get("type", "flat")
    val = float(coupon_doc.get("value", 0))
    max_disc = float(coupon_doc.get("max_discount", 0))

    discount = 0.0
    delivery_discount = 0.0
    if c_type == "percent":
        discount = subtotal * (val / 100.0)
        if max_disc > 0:
            discount = min(discount, max_disc)
        discount = round(min(discount, subtotal), 2)
    elif c_type == "delivery":
        cap = max_disc if max_disc > 0 else val
        delivery_discount = round(min(delivery_fee, val, cap), 2)
    else:
        discount = round(min(val, subtotal), 2)

    return {
        "valid": True,
        "code": code,
        "reason": "",
        "discount": discount,
        "delivery_fee_discount": delivery_discount,
    }


async def atomic_claim_coupon(db: Any, coupon_doc: dict[str, Any]) -> None:
    """Atomically increment used_count so two users cannot claim the final use concurrently."""
    limit = int(coupon_doc.get("usage_limit", 10**9))
    claimed = await db.coupons.find_one_and_update(
        {
            "_id": coupon_doc["_id"],
            "active": True,
            "used_count": {"$lt": limit},
        },
        {"$inc": {"used_count": 1}},
        return_document=ReturnDocument.AFTER,
    )
    if claimed is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Coupon usage limit was just reached.",
        )


async def release_coupon_use(db: Any, coupon_code: Optional[str]) -> None:
    """Restore one coupon use when an order is cancelled before preparation begins."""
    if not coupon_code:
        return
    doc = await db.coupons.find_one({"code": coupon_code.upper()})
    if doc and int(doc.get("used_count", 0)) > 0:
        await db.coupons.update_one(
            {"_id": doc["_id"]},
            {"$inc": {"used_count": -1}},
        )


def compute_bill_breakdown(
    subtotal: float,
    discount: float,
    delivery_fee: float,
    delivery_fee_discount: float = 0.0,
) -> dict[str, float]:
    """Build exact bill breakdown: item total, discount, delivery, platform fee, GST, grand total, savings."""
    net_items = max(0.0, subtotal - discount)
    effective_delivery = round(max(0.0, delivery_fee - delivery_fee_discount), 2)
    platform_fee = PLATFORM_FEE_INR
    gst = round(net_items * GST_RATE, 2)
    grand_total = round(net_items + effective_delivery + platform_fee + gst, 2)
    savings = round(discount + delivery_fee_discount, 2)
    return {
        "subtotal": round(subtotal, 2),
        "discount": round(discount, 2),
        "delivery_fee": round(delivery_fee, 2),
        "delivery_fee_discount": round(delivery_fee_discount, 2),
        "effective_delivery_fee": effective_delivery,
        "platform_fee": platform_fee,
        "gst": gst,
        "total": grand_total,
        "savings": savings,
    }

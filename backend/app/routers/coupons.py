"""Basket refresh, coupon validation/availability, and admin coupon management."""

from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.core.config import get_settings
from app.core.rate_limit import get_client_ip, rate_limiter
from app.core.security import get_current_user, require_roles
from app.db.mongodb import get_db
from app.models.schemas import (
    BasketRefreshRequest,
    CouponCreateRequest,
    CouponUpdateRequest,
    CouponValidateRequest,
)
from app.services.billing import (
    compute_basket_from_db,
    compute_bill_breakdown,
    evaluate_coupon,
)
from app.services.delivery_zone import calculate_distance_fee, compute_delivery_quote
from app.services.ownership import parse_object_id
from app.services.runtime import is_sample_doc, serialize_doc


router = APIRouter(tags=["Basket & Coupons"])


@router.post("/api/basket/refresh")
async def refresh_basket(
    body: BasketRefreshRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """Recalculate authoritative prices, add-ons, and availability for a saved basket."""
    result = await compute_basket_from_db(db, body.restaurant_id, body.items, strict=False)
    return {
        "restaurant": serialize_doc(result["restaurant"]),
        "items": serialize_doc(result["order_items"]),
        "subtotal": result["subtotal"],
        "notices": result["notices"],
    }


async def _resolve_delivery_fee_for_preview(db, restaurant: dict, user_id: str, address_id: Optional[str], lat: Optional[float], lng: Optional[float]) -> float:
    rest_coords = restaurant["location"]["coordinates"]
    if address_id:
        addr_oid = parse_object_id(address_id, "address_id")
        addr = await db.addresses.find_one({"_id": addr_oid})
        if addr and str(addr["user_id"]) == str(user_id):
            q = compute_delivery_quote(rest_coords[1], rest_coords[0], float(addr["lat"]), float(addr["lng"]))
            return q["delivery_fee"]
    if lat is not None and lng is not None:
        try:
            q = compute_delivery_quote(rest_coords[1], rest_coords[0], float(lat), float(lng))
            return q["delivery_fee"]
        except HTTPException:
            pass
    return calculate_distance_fee(float(restaurant.get("distance_km", 2.0)))


@router.post("/api/coupons/validate")
async def validate_coupon_endpoint(
    body: CouponValidateRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """Validate a promo code against authoritative server basket prices (rate-limited)."""
    ip = get_client_ip(request)
    rate_limiter.record(
        f"coupon:{current_user['id']}:{ip}",
        max_attempts=20,
        window_seconds=60,
        detail="Too many coupon checks. Please wait a minute before trying again.",
    )

    basket = await compute_basket_from_db(db, body.restaurant_id, body.items, strict=True)
    delivery_fee = await _resolve_delivery_fee_for_preview(
        db, basket["restaurant"], current_user["id"], body.address_id, body.lat, body.lng
    )
    clean_code = body.code.strip().upper()
    coupon_doc = await db.coupons.find_one({"code": clean_code})
    if coupon_doc and get_settings().is_live_mode and is_sample_doc(coupon_doc):
        coupon_doc = None
    eval_res = await evaluate_coupon(
        db, coupon_doc, current_user["id"], basket["restaurant"], basket["subtotal"], delivery_fee
    )
    bill = compute_bill_breakdown(
        basket["subtotal"], eval_res["discount"], delivery_fee, eval_res["delivery_fee_discount"]
    )
    return {
        "valid": eval_res["valid"],
        "code": clean_code,
        "discount": eval_res["discount"],
        "delivery_fee_discount": eval_res["delivery_fee_discount"],
        "message": (
            f"You saved ₹{int(round(bill['savings']))} with {clean_code}!"
            if eval_res["valid"]
            else eval_res["reason"]
        ),
        "bill": bill,
    }


@router.get("/api/coupons/available")
async def list_available_coupons(
    restaurant_id: Optional[str] = None,
    subtotal: float = 0.0,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """List coupons showing which ones are eligible right now and why others are locked."""
    coupons = await db.coupons.find({}).to_list(length=50)
    if get_settings().is_live_mode:
        coupons = [c for c in coupons if not is_sample_doc(c)]
    restaurant = {"_id": None, "category": "", "cuisines": []}
    delivery_fee = 39.0
    if restaurant_id:
        rest_oid = parse_object_id(restaurant_id, "restaurant_id")
        found = await db.restaurants.find_one({"_id": rest_oid})
        if found:
            restaurant = found
            delivery_fee = calculate_distance_fee(float(found.get("distance_km", 2.0)))

    annotated = []
    for c in coupons:
        res = await evaluate_coupon(db, c, current_user["id"], restaurant, float(subtotal), delivery_fee)
        item = serialize_doc(c)
        item["eligible"] = res["valid"]
        item["reason"] = res["reason"]
        item["discount_preview"] = round(res["discount"] + res["delivery_fee_discount"], 2)
        annotated.append(item)

    annotated.sort(key=lambda x: (not x["eligible"], -x["discount_preview"]))
    return {"coupons": annotated}


@router.get("/api/admin/coupons")
async def admin_list_coupons(
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    docs = await db.coupons.find({}).to_list(length=100)
    docs.sort(key=lambda d: str(d.get("created_at", "")), reverse=True)
    return {"coupons": serialize_doc(docs)}


@router.post("/api/admin/coupons", status_code=status.HTTP_201_CREATED)
async def admin_create_coupon(
    body: CouponCreateRequest,
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    code = body.code.strip().upper()
    existing = await db.coupons.find_one({"code": code})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Coupon '{code}' already exists.",
        )

    now = datetime.now(timezone.utc)
    rest_oid = parse_object_id(body.restaurant_id, "restaurant_id") if body.restaurant_id else None
    doc = {
        "code": code,
        "description": body.description.strip(),
        "type": body.type,
        "value": float(body.value),
        "max_discount": float(body.max_discount),
        "min_order": float(body.min_order),
        "start_date": body.start_date or now - timedelta(days=1),
        "end_date": body.end_date or now + timedelta(days=90),
        "usage_limit": int(body.usage_limit),
        "per_user_limit": int(body.per_user_limit),
        "used_count": 0,
        "first_order_only": bool(body.first_order_only),
        "restaurant_id": rest_oid,
        "cuisine": body.cuisine.strip() if body.cuisine else None,
        "active": bool(body.active),
        "created_at": now,
    }
    res = await db.coupons.insert_one(doc)
    doc["_id"] = res.inserted_id
    return {"coupon": serialize_doc(doc)}


@router.patch("/api/admin/coupons/{coupon_id}")
async def admin_update_coupon(
    coupon_id: str,
    body: CouponUpdateRequest,
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    c_oid = parse_object_id(coupon_id, "coupon_id")
    existing = await db.coupons.find_one({"_id": c_oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found.")

    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if "description" in updates:
        updates["description"] = updates["description"].strip()
    if updates:
        await db.coupons.update_one({"_id": c_oid}, {"$set": updates})
    fresh = await db.coupons.find_one({"_id": c_oid})
    return {"coupon": serialize_doc(fresh)}


@router.delete("/api/admin/coupons/{coupon_id}")
async def admin_delete_coupon(
    coupon_id: str,
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    c_oid = parse_object_id(coupon_id, "coupon_id")
    existing = await db.coupons.find_one({"_id": c_oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found.")
    await db.coupons.delete_one({"_id": c_oid})
    return {"deleted": True, "deleted_id": coupon_id}

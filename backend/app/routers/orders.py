"""Order creation, ownership-checked viewing, cancellation, and state transitions."""

from datetime import datetime, timezone
import random
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import get_settings
from app.core.security import get_current_user, require_roles
from app.db.mongodb import get_db
from app.dsa.order_state import InvalidTransitionError, OrderStateMachine
from app.models.schemas import (
    CreateOrderRequest,
    OrderCancelRequest,
    OrderStatusUpdateRequest,
)
from app.services.billing import (
    atomic_claim_coupon,
    compute_basket_from_db,
    compute_bill_breakdown,
    evaluate_coupon,
    release_coupon_use,
)
from app.services.delivery_zone import compute_delivery_quote
from app.services.ownership import (
    assert_can_view_order,
    get_order_or_404,
    parse_object_id,
    sanitize_order_for_role,
)
from app.services.runtime import runtime, serialize_doc, sync_order_in_memory
from app.ws.manager import ws_manager


router = APIRouter(prefix="/api/orders", tags=["Orders"])


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_order(
    body: CreateOrderRequest,
    current_user: dict = Depends(require_roles("customer")),
    db=Depends(get_db),
):
    """
    Create a new order from the customer's cart.
    Re-verifies saved address ownership & Bengaluru delivery zone, reloads
    authoritative ₹ prices from MongoDB, validates & atomically claims any
    promo coupon, computes distance-based fee + A* route, and stores full snapshots.
    """
    settings = get_settings()
    if settings.is_live_mode:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Live online payments are coming soon. Simulated checkout is disabled in live mode.",
        )

    basket = await compute_basket_from_db(db, body.restaurant_id, body.items, strict=True)
    restaurant = basket["restaurant"]
    rest_oid = restaurant["_id"]
    subtotal = basket["subtotal"]

    customer_oid = parse_object_id(current_user["id"], "customer_id")
    address_snapshot: dict

    if body.address_id:
        addr_oid = parse_object_id(body.address_id, "address_id")
        saved_addr = await db.addresses.find_one({"_id": addr_oid})
        if not saved_addr:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Address not found.")
        if str(saved_addr["user_id"]) != str(current_user["id"]):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot use another user's delivery address.",
            )
        addr_lat = float(saved_addr["lat"])
        addr_lng = float(saved_addr["lng"])
        address_snapshot = {
            "source_address_id": saved_addr["_id"],
            "label": saved_addr.get("label", "Home"),
            "receiver_name": saved_addr.get("receiver_name", current_user.get("name", "")),
            "receiver_phone": saved_addr.get("receiver_phone", ""),
            "flat_house_no": saved_addr.get("flat_house_no", ""),
            "street_building": saved_addr.get("street_building", ""),
            "area": saved_addr.get("area", "Bengaluru"),
            "landmark": saved_addr.get("landmark", ""),
            "city": saved_addr.get("city", "Bengaluru"),
            "pincode": saved_addr.get("pincode", ""),
            "instructions": saved_addr.get("instructions", ""),
            "text": saved_addr.get("text", ""),
        }
    elif body.delivery_address:
        addr_lat = float(body.delivery_address.lat)
        addr_lng = float(body.delivery_address.lng)
        clean_text = body.delivery_address.text.strip()
        address_snapshot = {
            "source_address_id": None,
            "label": "Other",
            "receiver_name": current_user.get("name", "Customer"),
            "receiver_phone": current_user.get("phone", ""),
            "flat_house_no": "",
            "street_building": clean_text,
            "area": clean_text.split(",")[-2].strip() if "," in clean_text else "Bengaluru",
            "landmark": "",
            "city": "Bengaluru",
            "pincode": "",
            "instructions": "",
            "text": clean_text,
        }
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select a saved delivery address or drop a pin.",
        )

    # Distance, fee, ETA & A* route (rejects pins outside Bengaluru zone or too far)
    rest_coords = restaurant["location"]["coordinates"]  # [lng, lat]
    quote = compute_delivery_quote(
        rest_lat=rest_coords[1],
        rest_lng=rest_coords[0],
        addr_lat=addr_lat,
        addr_lng=addr_lng,
        prep_mins=int(restaurant.get("prep_time_mins", 15)),
    )
    if quote["too_far"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This kitchen is {quote['distance_km']} km away, outside its delivery range.",
        )

    address_snapshot["snapped_node_id"] = quote["snapped_node_id"]
    address_snapshot["location"] = {"type": "Point", "coordinates": [addr_lng, addr_lat]}

    # Coupon validation & atomic usage claim
    coupon_code = (body.coupon_code or "").strip().upper() or None
    discount = 0.0
    delivery_fee_discount = 0.0
    if coupon_code:
        coupon_doc = await db.coupons.find_one({"code": coupon_code})
        eval_res = await evaluate_coupon(
            db, coupon_doc, current_user["id"], restaurant, subtotal, quote["delivery_fee"]
        )
        if not eval_res["valid"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=eval_res["reason"])
        await atomic_claim_coupon(db, coupon_doc)
        discount = eval_res["discount"]
        delivery_fee_discount = eval_res["delivery_fee_discount"]

    bill = compute_bill_breakdown(
        subtotal=subtotal,
        discount=discount,
        delivery_fee=quote["delivery_fee"],
        delivery_fee_discount=delivery_fee_discount,
    )

    now = datetime.now(timezone.utc)
    order_code = f"TB-{random.randint(2000, 9999)}"
    handover_otp = f"{random.randint(1000, 9999)}"

    order_doc = {
        "order_code": order_code,
        "handover_otp": handover_otp,
        "customer_id": customer_oid,
        "restaurant_id": rest_oid,
        "restaurant_name": restaurant["name"],
        "restaurant_location": restaurant["location"],
        "driver_id": None,
        "items": basket["order_items"],
        "subtotal": bill["subtotal"],
        "discount": bill["discount"],
        "delivery_fee": bill["effective_delivery_fee"],
        "delivery_fee_base": bill["delivery_fee"],
        "delivery_fee_discount": bill["delivery_fee_discount"],
        "platform_fee": bill["platform_fee"],
        "gst": bill["gst"],
        "savings": bill["savings"],
        "total": bill["total"],
        "coupon_code": coupon_code,
        "currency": "INR",
        "is_express": body.is_express,
        "allergy_note": body.allergy_note.strip(),
        "leave_at_door": bool(body.leave_at_door),
        "scheduled_for": body.scheduled_for,
        "status": "Placed",
        "delivery_address": address_snapshot,
        "payment": {"method": body.payment_method, "status": "Simulated Paid"},
        "eta_minutes": quote["eta_minutes"],
        "route_coordinates": quote["route_coordinates"],
        "route_distance_km": quote["distance_km"],
        "status_history": [
            {
                "status": "Placed",
                "changed_by": customer_oid,
                "role": "customer",
                "timestamp": now,
                "note": "Order placed",
            }
        ],
        "created_at": now,
        "updated_at": now,
    }

    insert_res = await db.orders.insert_one(order_doc)
    order_doc["_id"] = insert_res.inserted_id
    serialized = sync_order_in_memory(order_doc)
    return {"order": sanitize_order_for_role(serialized, current_user)}


@router.get("")
async def list_my_orders(
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """List orders visible to the current user based on role & ownership."""
    role = current_user["role"].lower()
    uid = parse_object_id(current_user["id"], "user_id")

    if role == "customer":
        query = {"customer_id": uid}
    elif role == "delivery":
        query = {"driver_id": uid}
    elif role == "restaurant":
        owned = await db.restaurants.find({"owner_id": uid}, {"_id": 1}).to_list(length=50)
        rest_ids = [r["_id"] for r in owned]
        query = {"restaurant_id": {"$in": rest_ids}}
    elif role == "admin":
        query = {}
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unknown role.")

    docs = await db.orders.find(query).sort("created_at", -1).to_list(length=100)
    sanitized = [sanitize_order_for_role(d, current_user) for d in serialize_doc(docs)]
    return {"orders": sanitized}


@router.get("/{order_id}")
async def get_order_detail(
    order_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """Fetch one order (checking ActiveOrderHashMap first for O(1) lookup, plus ownership)."""
    order_doc = await get_order_or_404(db, order_id)
    await assert_can_view_order(db, order_doc, current_user)

    cached = runtime.active_orders.get(order_id)
    order_payload = cached if cached is not None else serialize_doc(order_doc)

    # Enrich with restaurant location & assigned driver live location if available
    if "restaurant_location" not in order_payload:
        rest = await db.restaurants.find_one({"_id": order_doc["restaurant_id"]})
        if rest:
            order_payload["restaurant_name"] = rest["name"]
            order_payload["restaurant_location"] = serialize_doc(rest["location"])

    driver_location = None
    if order_doc.get("driver_id"):
        drv = await db.users.find_one({"_id": order_doc["driver_id"]}, {"name": 1, "driver_profile": 1})
        if drv and drv.get("driver_profile"):
            coords = drv["driver_profile"]["current_location"]["coordinates"]
            driver_location = {"lat": coords[1], "lng": coords[0], "driver_name": drv.get("name", "Rider")}

    return {
        "order": sanitize_order_for_role(order_payload, current_user),
        "driver_location": driver_location,
    }


@router.post("/{order_id}/cancel")
async def cancel_order(
    order_id: str,
    body: OrderCancelRequest,
    current_user: dict = Depends(require_roles("customer", "restaurant")),
    db=Depends(get_db),
):
    """Cancel an order strictly before 'Preparing' begins, after ownership verification."""
    order_doc = await get_order_or_404(db, order_id)
    await assert_can_view_order(db, order_doc, current_user)

    try:
        OrderStateMachine.validate_transition(order_doc["status"], "Cancelled", current_user["role"])
    except InvalidTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    now = datetime.now(timezone.utc)
    actor_oid = parse_object_id(current_user["id"], "user_id")
    history_entry = {
        "status": "Cancelled",
        "changed_by": actor_oid,
        "role": current_user["role"],
        "timestamp": now,
        "note": body.reason.strip() or "Cancelled",
    }

    await db.orders.update_one(
        {"_id": order_doc["_id"]},
        {
            "$set": {"status": "Cancelled", "eta_minutes": 0, "updated_at": now},
            "$push": {"status_history": history_entry},
        },
    )
    updated_doc = await db.orders.find_one({"_id": order_doc["_id"]})
    if order_doc.get("coupon_code"):
        await release_coupon_use(db, order_doc["coupon_code"])
    serialized = sync_order_in_memory(updated_doc)

    await ws_manager.broadcast(
        order_id,
        "status_changed",
        {"status": "Cancelled", "eta_minutes": 0, "order": serialized},
    )
    return {"order": serialized}


@router.patch("/{order_id}/status")
async def update_order_status(
    order_id: str,
    body: OrderStatusUpdateRequest,
    current_user: dict = Depends(require_roles("restaurant", "delivery")),
    db=Depends(get_db),
):
    """
    Advance order status according to the State Machine Graph and role rules:
    - Restaurant owner: Placed -> Accepted -> Preparing
    - Assigned Delivery Partner: Preparing -> Picked Up -> Out for Delivery -> Delivered
    """
    order_doc = await get_order_or_404(db, order_id)
    await assert_can_view_order(db, order_doc, current_user)

    try:
        OrderStateMachine.validate_transition(
            order_doc["status"], body.status, current_user["role"]
        )
    except InvalidTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    now = datetime.now(timezone.utc)
    actor_oid = parse_object_id(current_user["id"], "user_id")
    history_entry = {
        "status": body.status,
        "changed_by": actor_oid,
        "role": current_user["role"],
        "timestamp": now,
        "note": body.note.strip() or f"Marked {body.status}",
    }

    update_fields: dict = {"status": body.status, "updated_at": now}
    if body.status == "Delivered":
        update_fields["eta_minutes"] = 0

    await db.orders.update_one(
        {"_id": order_doc["_id"]},
        {"$set": update_fields, "$push": {"status_history": history_entry}},
    )

    # Free up the driver once the delivery completes
    if body.status == "Delivered" and order_doc.get("driver_id"):
        await db.users.update_one(
            {"_id": order_doc["driver_id"]},
            {"$set": {"driver_profile.is_available": True}},
        )

    updated_doc = await db.orders.find_one({"_id": order_doc["_id"]})
    if order_doc.get("coupon_code"):
        await release_coupon_use(db, order_doc["coupon_code"])
    serialized = sync_order_in_memory(updated_doc)

    await ws_manager.broadcast(
        order_id,
        "status_changed",
        {"status": body.status, "eta_minutes": serialized.get("eta_minutes", 0), "order": serialized},
    )
    return {"order": serialized}

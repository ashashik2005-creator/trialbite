"""Ownership and resource lookup guards shared across HTTP endpoints and WebSockets."""

from copy import deepcopy
from typing import Any
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status


def parse_object_id(raw_id: str, field_name: str = "id") -> ObjectId:
    """Safely convert a string ID into a MongoDB ObjectId or return HTTP 400."""
    try:
        return ObjectId(raw_id)
    except (InvalidId, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {field_name} format.",
        ) from exc


async def get_order_or_404(db: Any, order_id: str) -> dict[str, Any]:
    """Fetch an order document from MongoDB or raise HTTP 404."""
    oid = parse_object_id(order_id, "order_id")
    order_doc = await db.orders.find_one({"_id": oid})
    if not order_doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    return order_doc


async def can_user_view_order(db: Any, order_doc: dict[str, Any], user: dict[str, Any]) -> bool:
    """
    Verify whether `user` is permitted to view or subscribe to `order_doc`:
    - admin: always allowed
    - customer: only if order.customer_id == user.id
    - delivery: only if order.driver_id == user.id
    - restaurant: only if order.restaurant_id belongs to a restaurant owned by user.id
    """
    role = user["role"].lower()
    uid = str(user["id"])

    if role == "admin":
        return True
    if role == "customer":
        return str(order_doc.get("customer_id")) == uid
    if role == "delivery":
        driver_id = order_doc.get("driver_id")
        return driver_id is not None and str(driver_id) == uid
    if role == "restaurant":
        restaurant = await db.restaurants.find_one(
            {"_id": order_doc["restaurant_id"]},
            {"owner_id": 1},
        )
        return restaurant is not None and str(restaurant.get("owner_id")) == uid
    return False


async def assert_can_view_order(db: Any, order_doc: dict[str, Any], user: dict[str, Any]) -> None:
    """Raise HTTP 403 Forbidden if `user` does not own or operate `order_doc`."""
    allowed = await can_user_view_order(db, order_doc, user)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this order.",
        )


def _masked_address(addr: dict[str, Any]) -> dict[str, Any]:
    area = addr.get("area") or addr.get("city") or "Bengaluru"
    city = addr.get("city") or "Bengaluru"
    pincode = addr.get("pincode") or ""
    area_line = ", ".join(p for p in (area, city, pincode) if p)
    return {
        "area": area,
        "city": city,
        "pincode": pincode,
        "text": area_line or "Bengaluru delivery area",
        "snapped_node_id": addr.get("snapped_node_id"),
        "privacy_masked": True,
    }


def sanitize_order_for_role(order_payload: dict[str, Any], user: dict[str, Any]) -> dict[str, Any]:
    """
    Enforce delivery address & phone privacy per role:
    - customer: full snapshot of own order
    - restaurant: area/city only (no flat/street, coordinates, or customer phone)
    - delivery: full address + instructions + receiver phone ONLY on active assigned deliveries
    - admin: masked by default (full address requires audited dispute endpoint)
    """
    out = deepcopy(order_payload)
    addr = out.get("delivery_address")
    if not isinstance(addr, dict):
        return out

    role = str(user.get("role", "")).lower()
    uid = str(user.get("id", ""))
    status_val = out.get("status", "")

    if role == "customer":
        return out

    if role == "delivery":
        is_assigned_active = (
            out.get("driver_id") is not None
            and str(out.get("driver_id")) == uid
            and status_val in {"Accepted", "Preparing", "Picked Up", "Out for Delivery"}
        )
        if is_assigned_active:
            return out
        out["delivery_address"] = _masked_address(addr)
        return out

    # Restaurant & default Admin views hide street/flat/receiver phone
    out["delivery_address"] = _masked_address(addr)
    return out

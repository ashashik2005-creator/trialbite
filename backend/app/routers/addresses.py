"""Customer Delivery Address Book CRUD, Bengaluru zone validation, & distance fee quote."""

from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.security import get_current_user
from app.db.mongodb import get_db
from app.models.schemas import AddressCreateRequest, AddressUpdateRequest
from app.services.delivery_zone import (
    DELIVERY_ZONE_BOUNDS,
    compute_delivery_quote,
    validate_and_snap_address,
)
from app.services.ownership import parse_object_id
from app.services.runtime import serialize_doc


router = APIRouter(prefix="/api/addresses", tags=["Addresses"])
MAX_ADDRESSES_PER_USER = 10


def _compose_full_text(doc: dict) -> str:
    parts = [
        doc.get("flat_house_no", ""),
        doc.get("street_building", ""),
        doc.get("landmark", ""),
        doc.get("area", ""),
        f"{doc.get('city', 'Bengaluru')} {doc.get('pincode', '')}".strip(),
    ]
    return ", ".join(p.strip() for p in parts if p and p.strip())


async def _get_owned_address_or_404(db, address_id: str, user_id: str) -> dict:
    addr_oid = parse_object_id(address_id, "address_id")
    doc = await db.addresses.find_one({"_id": addr_oid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Address not found.")
    if str(doc["user_id"]) != str(user_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this address.",
        )
    return doc


@router.get("")
async def list_my_addresses(
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = parse_object_id(current_user["id"], "user_id")
    docs = await db.addresses.find({"user_id": uid}).to_list(length=20)
    docs.sort(key=lambda d: (not bool(d.get("is_default", False)), str(d.get("created_at", ""))))
    return {
        "addresses": serialize_doc(docs),
        "delivery_zone_bounds": DELIVERY_ZONE_BOUNDS,
        "max_addresses": MAX_ADDRESSES_PER_USER,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_address(
    body: AddressCreateRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = parse_object_id(current_user["id"], "user_id")
    existing = await db.addresses.find({"user_id": uid}).to_list(length=15)
    if len(existing) >= MAX_ADDRESSES_PER_USER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can save up to {MAX_ADDRESSES_PER_USER} delivery addresses.",
        )

    snap = validate_and_snap_address(body.lat, body.lng)
    make_default = body.is_default or len(existing) == 0
    if make_default and existing:
        await db.addresses.update_many({"user_id": uid}, {"$set": {"is_default": False}})

    now = datetime.now(timezone.utc)
    doc = {
        "user_id": uid,
        "label": body.label,
        "receiver_name": body.receiver_name.strip(),
        "receiver_phone": body.receiver_phone,
        "flat_house_no": body.flat_house_no.strip(),
        "street_building": body.street_building.strip(),
        "area": body.area.strip(),
        "landmark": body.landmark.strip(),
        "city": body.city.strip(),
        "pincode": body.pincode,
        "instructions": body.instructions.strip(),
        "lat": float(body.lat),
        "lng": float(body.lng),
        "snapped_node_id": snap["snapped_node_id"],
        "is_default": make_default,
        "created_at": now,
        "updated_at": now,
    }
    doc["text"] = _compose_full_text(doc)
    res = await db.addresses.insert_one(doc)
    doc["_id"] = res.inserted_id
    return {"address": serialize_doc(doc)}


@router.patch("/{address_id}")
async def update_address(
    address_id: str,
    body: AddressUpdateRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    existing = await _get_owned_address_or_404(db, address_id, current_user["id"])
    uid = parse_object_id(current_user["id"], "user_id")

    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    for str_key in ("receiver_name", "flat_house_no", "street_building", "area", "landmark", "city", "instructions"):
        if str_key in updates and isinstance(updates[str_key], str):
            updates[str_key] = updates[str_key].strip()

    new_lat = updates.get("lat", existing["lat"])
    new_lng = updates.get("lng", existing["lng"])
    if "lat" in updates or "lng" in updates:
        snap = validate_and_snap_address(float(new_lat), float(new_lng))
        updates["snapped_node_id"] = snap["snapped_node_id"]

    if updates.get("is_default") is True:
        await db.addresses.update_many({"user_id": uid}, {"$set": {"is_default": False}})

    merged = {**existing, **updates}
    updates["text"] = _compose_full_text(merged)
    updates["updated_at"] = datetime.now(timezone.utc)

    await db.addresses.update_one({"_id": existing["_id"]}, {"$set": updates})
    fresh = await db.addresses.find_one({"_id": existing["_id"]})
    return {"address": serialize_doc(fresh)}


@router.post("/{address_id}/default")
async def set_default_address(
    address_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    existing = await _get_owned_address_or_404(db, address_id, current_user["id"])
    uid = parse_object_id(current_user["id"], "user_id")
    await db.addresses.update_many({"user_id": uid}, {"$set": {"is_default": False}})
    await db.addresses.update_one(
        {"_id": existing["_id"]},
        {"$set": {"is_default": True, "updated_at": datetime.now(timezone.utc)}},
    )
    fresh = await db.addresses.find_one({"_id": existing["_id"]})
    return {"address": serialize_doc(fresh)}


@router.delete("/{address_id}")
async def delete_address(
    address_id: str,
    replacement_id: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    existing = await _get_owned_address_or_404(db, address_id, current_user["id"])
    uid = parse_object_id(current_user["id"], "user_id")
    all_user_addrs = await db.addresses.find({"user_id": uid}).to_list(length=15)
    others = [a for a in all_user_addrs if str(a["_id"]) != str(existing["_id"])]

    if existing.get("is_default") and others:
        if not replacement_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please pick another default address before deleting this one.",
            )
        rep = await _get_owned_address_or_404(db, replacement_id, current_user["id"])
        if str(rep["_id"]) == str(existing["_id"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Replacement default address must be a different address.",
            )
        await db.addresses.update_one(
            {"_id": rep["_id"]},
            {"$set": {"is_default": True, "updated_at": datetime.now(timezone.utc)}},
        )

    await db.addresses.delete_one({"_id": existing["_id"]})
    return {"deleted": True, "deleted_id": address_id}


@router.get("/quote")
async def get_delivery_quote(
    restaurant_id: str,
    address_id: Optional[str] = None,
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    rest_oid = parse_object_id(restaurant_id, "restaurant_id")
    rest = await db.restaurants.find_one({"_id": rest_oid})
    if not rest:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Restaurant not found.")

    if address_id:
        addr = await _get_owned_address_or_404(db, address_id, current_user["id"])
        target_lat, target_lng = float(addr["lat"]), float(addr["lng"])
    elif lat is not None and lng is not None:
        target_lat, target_lng = float(lat), float(lng)
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide address_id or coordinates (lat, lng).",
        )

    rest_coords = rest["location"]["coordinates"]
    return compute_delivery_quote(
        rest_lat=rest_coords[1],
        rest_lng=rest_coords[0],
        addr_lat=target_lat,
        addr_lng=target_lng,
        prep_mins=int(rest.get("prep_time_mins", 15)),
    )

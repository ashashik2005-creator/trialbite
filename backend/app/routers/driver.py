"""Delivery partner endpoints: dispatch queue, atomic order claim, and 10s-throttled GPS."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pymongo import ReturnDocument

from app.core.config import get_settings
from app.core.security import require_roles
from app.db.mongodb import get_db
from app.dsa.geohash import encode as geohash_encode, find_nearest_drivers, haversine_km
from app.models.schemas import DriverAvailabilityRequest, DriverLocationUpdateRequest
from app.services.ownership import parse_object_id, sanitize_order_for_role
from app.services.runtime import runtime, serialize_doc, sync_order_in_memory
from app.ws.manager import ws_manager


router = APIRouter(prefix="/api/driver", tags=["Delivery Partner"])


@router.get("/available-orders")
async def get_available_orders(
    current_user: dict = Depends(require_roles("delivery", "admin")),
    db=Depends(get_db),
):
    """
    Return unassigned orders in Accepted/Preparing status ordered by the Min-Heap priority,
    enriched with distance from the logged-in driver's current coordinates.
    """
    driver_oid = parse_object_id(current_user["id"], "driver_id")
    driver_doc = await db.users.find_one({"_id": driver_oid}, {"driver_profile": 1})
    drv_coords = (
        driver_doc.get("driver_profile", {})
        .get("current_location", {})
        .get("coordinates", [77.6190, 12.9716])
        if driver_doc
        else [77.6190, 12.9716]
    )
    drv_lat, drv_lng = drv_coords[1], drv_coords[0]

    # Pull unassigned orders from MongoDB and align order with Min-Heap snapshot
    unassigned = await db.orders.find(
        {"driver_id": None, "status": {"$in": ["Accepted", "Preparing"]}}
    ).to_list(length=50)

    heap_rank = {task.order_id: idx for idx, task in enumerate(runtime.dispatch_heap.to_sorted_list())}
    unassigned.sort(key=lambda o: heap_rank.get(str(o["_id"]), 10**9))

    enriched: list[dict] = []
    for o in unassigned:
        serialized = sanitize_order_for_role(serialize_doc(o), current_user)
        rest_coords = (o.get("restaurant_location") or {}).get("coordinates")
        if rest_coords:
            serialized["pickup_distance_km"] = round(
                haversine_km(drv_lat, drv_lng, rest_coords[1], rest_coords[0]), 2
            )
        enriched.append(serialized)

    return {"orders": enriched}


@router.post("/orders/{order_id}/accept")
async def accept_delivery(
    order_id: str,
    current_user: dict = Depends(require_roles("delivery")),
    db=Depends(get_db),
):
    """
    Atomically assign the logged-in driver to an unassigned order.
    Uses ONE atomic MongoDB find_one_and_update with `driver_id: None` so two drivers
    racing to accept the same order can NEVER both succeed (loser gets 409 Conflict).
    """
    order_oid = parse_object_id(order_id, "order_id")
    driver_oid = parse_object_id(current_user["id"], "driver_id")
    now = datetime.now(timezone.utc)

    updated = await db.orders.find_one_and_update(
        {
            "_id": order_oid,
            "driver_id": None,
            "status": {"$in": ["Accepted", "Preparing"]},
        },
        {
            "$set": {
                "driver_id": driver_oid,
                "updated_at": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Order has already been claimed by another delivery partner or is not ready.",
        )

    await db.users.update_one(
        {"_id": driver_oid},
        {"$set": {"driver_profile.is_available": False}},
    )

    serialized = sync_order_in_memory(updated)
    await ws_manager.broadcast(
        order_id,
        "driver_assigned",
        {
            "driver_id": current_user["id"],
            "driver_name": current_user.get("name", "Rider"),
            "order": serialized,
        },
    )
    return {"order": serialized}


@router.get("/nearest")
async def find_nearest_available_drivers(
    lat: float,
    lng: float,
    current_user: dict = Depends(require_roles("restaurant", "admin")),
    db=Depends(get_db),
):
    """Find closest available riders near (lat, lng) using Geohash with progressive widening."""
    docs = await db.users.find(
        {"role": "delivery", "driver_profile.is_available": True},
        {"name": 1, "driver_profile": 1},
    ).to_list(length=200)

    driver_pool = []
    for d in docs:
        profile = d.get("driver_profile", {})
        coords = profile.get("current_location", {}).get("coordinates")
        if not coords:
            continue
        driver_pool.append(
            {
                "driver_id": str(d["_id"]),
                "lat": coords[1],
                "lng": coords[0],
                "is_available": profile.get("is_available", False),
            }
        )

    ranked = find_nearest_drivers(lat, lng, driver_pool, precision=6, min_precision=3, limit=5)
    return {
        "drivers": [
            {
                "driver_id": c.driver_id,
                "lat": c.lat,
                "lng": c.lng,
                "geohash": c.geohash,
                "distance_km": c.distance_km,
                "matched_precision": c.matched_precision,
            }
            for c in ranked
        ]
    }


@router.patch("/availability")
async def set_driver_availability(
    body: DriverAvailabilityRequest,
    current_user: dict = Depends(require_roles("delivery")),
    db=Depends(get_db),
):
    driver_oid = parse_object_id(current_user["id"], "driver_id")
    await db.users.update_one(
        {"_id": driver_oid},
        {"$set": {"driver_profile.is_available": body.is_available}},
    )
    return {"is_available": body.is_available}


@router.post("/location")
async def update_driver_location(
    body: DriverLocationUpdateRequest,
    current_user: dict = Depends(require_roles("delivery")),
    db=Depends(get_db),
):
    """
    Update driver's live coordinates & Geohash, save to driver_location_history
    at most once every 10 seconds (Atlas free-tier guard), recompute A* ETA,
    sync ActiveOrderHashMap, and broadcast live GPS via WebSocket.
    """
    settings = get_settings()
    if body.is_simulated and settings.is_live_mode:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Live mode accepts real rider GPS updates only. Simulator is disabled.",
        )

    now = datetime.now(timezone.utc)
    driver_id = current_user["id"]
    driver_oid = parse_object_id(driver_id, "driver_id")
    gh = geohash_encode(body.lat, body.lng, precision=5)

    await db.users.update_one(
        {"_id": driver_oid},
        {
            "$set": {
                "driver_profile.current_location": {
                    "type": "Point",
                    "coordinates": [body.lng, body.lat],
                },
                "driver_profile.current_geohash": gh,
                "driver_profile.last_location_at": now,
            }
        },
    )

    # Throttle GPS breadcrumb writes to once per GPS_HISTORY_INTERVAL_SECONDS (10s)
    last_saved = runtime.last_gps_saved_at.get(driver_id)
    saved_history = False
    if last_saved is None or (now - last_saved).total_seconds() >= settings.GPS_HISTORY_INTERVAL_SECONDS:
        history_doc = {
            "driver_id": driver_oid,
            "order_id": parse_object_id(body.order_id, "order_id") if body.order_id else None,
            "location": {"type": "Point", "coordinates": [body.lng, body.lat]},
            "speed_kmh": body.speed_kmh,
            "heading": body.heading,
            "recorded_at": now,
        }
        await db.driver_location_history.insert_one(history_doc)
        runtime.last_gps_saved_at[driver_id] = now
        saved_history = True

    # Recompute A* ETA & broadcast for active orders assigned to this driver
    active_driver_orders = await db.orders.find(
        {
            "driver_id": driver_oid,
            "status": {"$in": ["Preparing", "Picked Up", "Out for Delivery"]},
        }
    ).to_list(length=10)

    updated_etas: dict[str, int] = {}
    for order_doc in active_driver_orders:
        oid_str = str(order_doc["_id"])
        dest_coords = order_doc["delivery_address"]["location"]["coordinates"]  # [lng, lat]
        start_node = runtime.road_graph.snap_to_nearest_node(body.lat, body.lng)
        goal_node = runtime.road_graph.snap_to_nearest_node(dest_coords[1], dest_coords[0])
        route_res = runtime.road_graph.astar(start_node, goal_node)
        new_eta = max(1, round(route_res.eta_minutes))

        await db.orders.update_one(
            {"_id": order_doc["_id"]},
            {"$set": {"eta_minutes": new_eta, "updated_at": now}},
        )
        order_doc["eta_minutes"] = new_eta
        order_doc["updated_at"] = now
        sync_order_in_memory(order_doc)
        updated_etas[oid_str] = new_eta

        await ws_manager.broadcast(
            oid_str,
            "driver_location",
            {
                "lat": body.lat,
                "lng": body.lng,
                "heading": body.heading,
                "speed_kmh": body.speed_kmh,
                "eta_minutes": new_eta,
                "route_coordinates": [[lat, lng] for lat, lng in route_res.coordinates],
            },
        )

    return {
        "geohash": gh,
        "saved_to_history": saved_history,
        "updated_etas": updated_etas,
    }

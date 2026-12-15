"""
Bengaluru delivery-area polygon/bounds validation, road-node snapping, and
distance-based fee & ETA calculations backed by TrailBite's RoadGraph.
"""

from fastapi import HTTPException, status

from app.dsa.geohash import haversine_km
from app.services.runtime import runtime


# Bounding area tightly enveloping our Bengaluru RoadGraph (Indiranagar, MG Road, Ulsoor,
# Domlur, Koramangala, Austin Town, HSR Layout, Silk Board, Agara) with ~0.008 deg margin.
DELIVERY_ZONE_BOUNDS = {
    "min_lat": 12.905,
    "max_lat": 12.990,
    "min_lng": 77.588,
    "max_lng": 77.654,
}
MAX_SNAP_DISTANCE_KM = 2.5
MAX_ORDER_DELIVERY_DISTANCE_KM = 12.0
PLATFORM_FEE_INR = 8.0
GST_RATE = 0.05


def is_in_delivery_zone(lat: float, lng: float) -> bool:
    """Return True iff (lat, lng) sits within Bengaluru service bounds and near a road node."""
    b = DELIVERY_ZONE_BOUNDS
    if not (b["min_lat"] <= lat <= b["max_lat"] and b["min_lng"] <= lng <= b["max_lng"]):
        return False
    node_id = runtime.road_graph.snap_to_nearest_node(lat, lng)
    node = runtime.road_graph.nodes[node_id]
    return haversine_km(lat, lng, node.lat, node.lng) <= MAX_SNAP_DISTANCE_KM


def validate_and_snap_address(lat: float, lng: float) -> dict:
    """
    Ensure coordinates fall inside the active Bengaluru delivery zone, then snap
    to the closest RoadGraph intersection ID.
    """
    b = DELIVERY_ZONE_BOUNDS
    if not (b["min_lat"] <= lat <= b["max_lat"] and b["min_lng"] <= lng <= b["max_lng"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="We don't deliver here yet",
        )

    node_id = runtime.road_graph.snap_to_nearest_node(lat, lng)
    node = runtime.road_graph.nodes[node_id]
    if haversine_km(lat, lng, node.lat, node.lng) > MAX_SNAP_DISTANCE_KM:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="We don't deliver here yet",
        )

    return {
        "snapped_node_id": node_id,
        "snapped_node_label": node.label,
        "snapped_lat": node.lat,
        "snapped_lng": node.lng,
    }


def calculate_distance_fee(distance_km: float) -> float:
    """Deterministic ₹ delivery fee based on road distance: ₹25 base + ₹7/km."""
    return float(round(25.0 + max(0.0, distance_km) * 7.0))


def compute_delivery_quote(
    rest_lat: float,
    rest_lng: float,
    addr_lat: float,
    addr_lng: float,
    prep_mins: int = 15,
) -> dict:
    """Compute exact road route, distance, ETA, and distance-based delivery fee via A*."""
    snap = validate_and_snap_address(addr_lat, addr_lng)
    start_node = runtime.road_graph.snap_to_nearest_node(rest_lat, rest_lng)
    goal_node = snap["snapped_node_id"]
    route_res = runtime.road_graph.astar(start_node, goal_node)

    too_far = route_res.total_distance_km > MAX_ORDER_DELIVERY_DISTANCE_KM
    delivery_fee = calculate_distance_fee(route_res.total_distance_km)
    eta_minutes = max(10, round(prep_mins + route_res.eta_minutes))

    return {
        "distance_km": route_res.total_distance_km,
        "eta_minutes": eta_minutes,
        "delivery_fee": delivery_fee,
        "too_far": too_far,
        "start_node_id": start_node,
        "snapped_node_id": goal_node,
        "route_coordinates": [[lat, lng] for lat, lng in route_res.coordinates],
    }

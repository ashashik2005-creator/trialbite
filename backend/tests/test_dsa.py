"""Unit tests for all 6 plain-Python TrailBite DSA modules."""

import pytest

from app.dsa.geohash import (
    encode,
    decode_bounds,
    neighbors,
    haversine_km,
    find_nearest_drivers,
)
from app.dsa.routing import RoadGraph, build_bengaluru_demo_graph
from app.dsa.dispatch_heap import (
    DispatchTask,
    OrderDispatchHeap,
    compute_priority_score,
)
from app.dsa.trie import SearchEntry, SearchTrie
from app.dsa.order_map import ActiveOrderHashMap
from app.dsa.order_state import InvalidTransitionError, OrderStateMachine


# ======================================================================
# 1. GEOHASH TESTS
# ======================================================================
def test_geohash_encode_and_decode_bounds():
    lat, lng = 12.9784, 77.6408  # Ember & Oak Smash in Indiranagar, Bengaluru
    gh = encode(lat, lng, precision=6)
    assert len(gh) == 6
    (min_lat, max_lat), (min_lng, max_lng) = decode_bounds(gh)
    assert min_lat <= lat <= max_lat
    assert min_lng <= lng <= max_lng


def test_geohash_neighbors_returns_9_unique_cells():
    cells = neighbors("tdr1z4")
    assert len(cells) == 9
    assert len(set(cells)) == 9


def test_find_nearest_drivers_picks_closest_available():
    drivers = [
        {"driver_id": "d_busy", "lat": 12.9785, "lng": 77.6409, "is_available": False},
        {"driver_id": "d_far", "lat": 12.9121, "lng": 77.6446, "is_available": True},
        {"driver_id": "d_near", "lat": 12.9742, "lng": 77.6380, "is_available": True},
    ]
    ranked = find_nearest_drivers(12.9784, 77.6408, drivers, precision=6, limit=2)
    assert len(ranked) == 2
    assert ranked[0].driver_id == "d_near"
    assert ranked[1].driver_id == "d_far"
    assert ranked[0].distance_km < ranked[1].distance_km


def test_find_nearest_drivers_widens_search_when_local_9_cells_empty():
    # Driver is ~7.5 km away (HSR Layout), outside the precision-6 9-cell box around Indiranagar
    drivers = [
        {"driver_id": "d_hsr", "lat": 12.9121, "lng": 77.6446, "is_available": True},
    ]
    ranked = find_nearest_drivers(12.9784, 77.6408, drivers, precision=6, min_precision=3, limit=2)
    assert len(ranked) == 1
    assert ranked[0].driver_id == "d_hsr"
    assert ranked[0].matched_precision < 6


# ======================================================================
# 2. DIJKSTRA & A* ROUTING TESTS
# ======================================================================
def test_dijkstra_and_astar_agree_on_optimal_eta():
    graph = build_bengaluru_demo_graph()
    d_res = graph.dijkstra("koramangala_4th", "indiranagar_12th")
    a_res = graph.astar("koramangala_4th", "indiranagar_12th")

    assert d_res.path[0] == "koramangala_4th"
    assert d_res.path[-1] == "indiranagar_12th"
    assert a_res.path[0] == "koramangala_4th"
    assert a_res.path[-1] == "indiranagar_12th"
    # Admissible heuristic guarantees A* finds the exact same optimal ETA as Dijkstra
    assert a_res.eta_minutes == pytest.approx(d_res.eta_minutes, abs=0.01)
    assert a_res.nodes_visited <= d_res.nodes_visited
    assert len(a_res.coordinates) == len(a_res.path)


def test_routing_unreachable_node_raises():
    g = RoadGraph()
    g.add_node("A", 37.77, -122.41)
    g.add_node("B", 37.78, -122.42)
    with pytest.raises(ValueError, match="No route found"):
        g.astar("A", "B")


# ======================================================================
# 3. MIN-HEAP DISPATCH PRIORITY TESTS
# ======================================================================
def test_dispatch_heap_orders_by_priority_and_supports_remove():
    heap = OrderDispatchHeap()
    t1 = DispatchTask("o1", "TB-101", compute_priority_score(1000.0, "Placed"), 1000.0, "Placed")
    t2 = DispatchTask("o2", "TB-102", compute_priority_score(1050.0, "Preparing"), 1050.0, "Preparing")
    t3 = DispatchTask("o3", "TB-103", compute_priority_score(1100.0, "Placed", is_express=True), 1100.0, "Placed", True)

    heap.push(t1)
    heap.push(t2)
    heap.push(t3)

    # Express order (1100 - 300 = 800) should be peeked first
    assert heap.peek().order_code == "TB-103"
    # Remove the Preparing order before popping
    assert heap.remove("o2") is True
    assert heap.remove("nonexistent") is False

    first = heap.pop()
    second = heap.pop()
    assert first.order_code == "TB-103"
    assert second.order_code == "TB-101"
    assert heap.pop() is None


# ======================================================================
# 4. TRIE SEARCH AUTOCOMPLETE TESTS
# ======================================================================
def test_trie_autocomplete_matches_full_and_word_prefixes():
    trie = SearchTrie()
    trie.insert(SearchEntry("r1", "restaurant", "Ember & Oak Smash", "Wood-Fired Burgers", "ember-oak-burgers", 4.8))
    trie.insert(SearchEntry("d1", "dish", "Double Ember Smash", "Ember & Oak Smash", "ember-oak-burgers", 4.9))
    trie.insert(SearchEntry("d2", "dish", "Smoked Butter Chicken", "Saffron Hearth", "saffron-hearth", 4.7))

    # Word prefix "smash" matches both the restaurant and the dish
    smash_hits = trie.autocomplete("sm")
    titles = [h.title for h in smash_hits]
    assert "Smoked Butter Chicken" in titles
    assert "Double Ember Smash" in titles
    assert "Ember & Oak Smash" in titles

    # Unknown prefix returns empty list
    assert trie.autocomplete("zzzz") == []


# ======================================================================
# 5. ACTIVE ORDER HASH MAP TESTS
# ======================================================================
def test_active_order_hash_map_crud_resize_and_rebuild():
    omap = ActiveOrderHashMap(initial_capacity=4)
    # Insert enough items to trigger automatic resizing (> 0.75 load factor)
    for i in range(10):
        omap.put(f"ord_{i}", {"order_id": f"ord_{i}", "status": "Placed"})

    assert len(omap) == 10
    assert "ord_5" in omap
    assert omap.get("ord_5")["status"] == "Placed"

    # Update existing key
    omap.put("ord_5", {"order_id": "ord_5", "status": "Preparing"})
    assert omap.get("ord_5")["status"] == "Preparing"
    assert len(omap) == 10

    # Delete key
    assert omap.delete("ord_5") is True
    assert omap.get("ord_5") is None
    assert len(omap) == 9

    # Rebuild from active database snapshot
    loaded = omap.rebuild_from_records([
        {"order_id": "a1", "status": "Accepted"},
        {"order_id": "a2", "status": "Out for Delivery"},
    ])
    assert loaded == 2
    assert len(omap) == 2
    assert omap.get("a2")["status"] == "Out for Delivery"


# ======================================================================
# 6. STATE MACHINE GRAPH TESTS
# ======================================================================
def test_state_machine_full_happy_path_with_strict_roles():
    # Restaurant moves Placed -> Accepted -> Preparing
    OrderStateMachine.validate_transition("Placed", "Accepted", "restaurant")
    OrderStateMachine.validate_transition("Accepted", "Preparing", "restaurant")
    # Delivery partner moves Preparing -> Picked Up -> Out for Delivery -> Delivered
    OrderStateMachine.validate_transition("Preparing", "Picked Up", "delivery")
    OrderStateMachine.validate_transition("Picked Up", "Out for Delivery", "delivery")
    OrderStateMachine.validate_transition("Out for Delivery", "Delivered", "delivery")


def test_state_machine_blocks_restaurant_from_delivery_steps():
    with pytest.raises(InvalidTransitionError, match="Role 'restaurant' cannot move"):
        OrderStateMachine.validate_transition("Preparing", "Picked Up", "restaurant")
    with pytest.raises(InvalidTransitionError):
        OrderStateMachine.validate_transition("Out for Delivery", "Delivered", "restaurant")


def test_state_machine_allows_cancel_only_before_preparing():
    assert OrderStateMachine.can_cancel("Placed") is True
    assert OrderStateMachine.can_cancel("Accepted") is True
    assert OrderStateMachine.can_cancel("Preparing") is False
    assert OrderStateMachine.can_cancel("Out for Delivery") is False

    OrderStateMachine.validate_transition("Placed", "Cancelled", "customer")
    OrderStateMachine.validate_transition("Accepted", "Cancelled", "customer")

    with pytest.raises(InvalidTransitionError, match="before Preparing"):
        OrderStateMachine.validate_transition("Preparing", "Cancelled", "customer")


def test_state_machine_admin_override_requires_reason():
    OrderStateMachine.validate_admin_override("Preparing", "Cancelled", "admin", "Kitchen oven failed")
    with pytest.raises(InvalidTransitionError, match="non-empty reason"):
        OrderStateMachine.validate_admin_override("Preparing", "Cancelled", "admin", "   ")
    with pytest.raises(InvalidTransitionError, match="Only an admin"):
        OrderStateMachine.validate_admin_override("Preparing", "Cancelled", "customer", "Wait too long")

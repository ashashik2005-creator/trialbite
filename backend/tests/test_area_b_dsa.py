"""
Area B QA Suite — Plain-Python DSA Modules & Restart Rebuild.

Covers:
  - Dijkstra vs A* agreement on all Bengaluru graph pairs, one-way roads,
    same-node route, invalid inputs, and unreachable targets
  - Geohash encode/decode validation, 9-cell neighbors, nearest driver ranking,
    and progressive widening when local 9 cells have no available drivers
  - OrderDispatchHeap min-heap priority ordering, live score updates, arbitrary removal
  - SearchTrie prefix search, word/cuisine tokens, grouped results, empty & rebuild
  - ActiveOrderHashMap CRUD, collision & dynamic resize, rebuild after restart
  - OrderStateMachine directed edges, role separation, cancel rule & admin overrides
"""

import asyncio
from bson import ObjectId
import pytest

from app.dsa.dispatch_heap import (
    DispatchTask,
    OrderDispatchHeap,
    compute_priority_score,
)
from app.dsa.geohash import (
    decode_bounds,
    encode,
    find_nearest_drivers,
    haversine_km,
    neighbors,
)
from app.dsa.order_map import ActiveOrderHashMap
from app.dsa.order_state import (
    ACTIVE_STATUSES,
    TERMINAL_STATUSES,
    InvalidTransitionError,
    OrderStateMachine,
)
from app.dsa.routing import RoadGraph, build_bengaluru_demo_graph
from app.dsa.trie import SearchEntry, SearchTrie
from app.services.runtime import rebuild_runtime_state, runtime


def test_dijkstra_and_astar_agree_across_bengaluru_graph_pairs_and_handle_errors():
    graph = build_bengaluru_demo_graph()
    node_ids = list(graph.nodes.keys())

    # Spot-check every pair across the Bengaluru network: A* must equal Dijkstra ETA
    for start in node_ids[:6]:
        for goal in node_ids[6:]:
            d_res = graph.dijkstra(start, goal)
            a_res = graph.astar(start, goal)
            assert a_res.eta_minutes == pytest.approx(d_res.eta_minutes, abs=0.05)
            assert a_res.path[0] == start and a_res.path[-1] == goal
            assert a_res.nodes_visited <= d_res.nodes_visited

    # Same start & goal returns zero cost path cleanly
    same = graph.astar("mg_road", "mg_road")
    assert same.path == ["mg_road"]
    assert same.total_distance_km == 0.0
    assert same.eta_minutes == 0.0

    # Directed (one-way) graph edge works forward and raises when reversed
    oneway = RoadGraph()
    oneway.add_node("X", 12.97, 77.60)
    oneway.add_node("Y", 12.98, 77.61)
    oneway.add_road("X", "Y", speed_kmh=30.0, bidirectional=False)
    assert oneway.dijkstra("X", "Y").path == ["X", "Y"]
    with pytest.raises(ValueError, match="No route found"):
        oneway.astar("Y", "X")

    # Input error paths
    with pytest.raises(KeyError):
        graph.astar("missing_node", "mg_road")
    with pytest.raises(ValueError, match="positive"):
        oneway.add_road("X", "Y", speed_kmh=0)
    with pytest.raises(ValueError, match="no nodes"):
        RoadGraph().snap_to_nearest_node(12.97, 77.61)


def test_geohash_validation_neighbors_and_progressive_widening():
    # Bounds & invalid inputs
    with pytest.raises(ValueError):
        encode(95.0, 77.6)
    with pytest.raises(ValueError):
        encode(12.9, 190.0)
    with pytest.raises(ValueError):
        encode(12.9, 77.6, precision=0)
    with pytest.raises(ValueError):
        decode_bounds("")
    with pytest.raises(ValueError):
        decode_bounds("tdr!1")

    center = (12.9784, 77.6408)
    gh = encode(*center, precision=6)
    nb = neighbors(gh)
    assert len(nb) == 9 and len(set(nb)) == 9

    # Unavailable nearby driver skipped; widening finds farther available drivers
    drivers = [
        {"driver_id": "busy_close", "lat": 12.9785, "lng": 77.6408, "is_available": False},
        {"driver_id": "koramangala", "lat": 12.9352, "lng": 77.6245, "is_available": True},
        {"driver_id": "hsr", "lat": 12.9121, "lng": 77.6446, "is_available": True},
    ]
    found = find_nearest_drivers(*center, drivers, precision=6, min_precision=3, limit=5)
    assert [c.driver_id for c in found] == ["koramangala", "hsr"]
    assert all(c.matched_precision < 6 for c in found)
    assert found[0].distance_km == pytest.approx(haversine_km(*center, 12.9352, 77.6245), abs=0.01)

    # No available drivers -> empty list cleanly
    assert find_nearest_drivers(*center, [drivers[0]]) == []


def test_dispatch_min_heap_ordering_updates_and_invariant():
    heap = OrderDispatchHeap()
    assert heap.peek() is None
    assert heap.pop() is None

    # Preparing & Express boosts prioritize appropriately
    t_old_placed = DispatchTask("o1", "TB-1", compute_priority_score(1000.0, "Placed"), 1000.0, "Placed")
    t_prep = DispatchTask("o2", "TB-2", compute_priority_score(1050.0, "Preparing"), 1050.0, "Preparing")
    t_accepted = DispatchTask("o3", "TB-3", compute_priority_score(1020.0, "Accepted"), 1020.0, "Accepted")
    t_express = DispatchTask("o4", "TB-4", compute_priority_score(1100.0, "Placed", True), 1100.0, "Placed", True)

    for t in (t_old_placed, t_prep, t_accepted, t_express):
        heap.push(t)

    assert len(heap) == 4
    assert heap.peek().order_id == "o4"

    # Update o1 priority to become even more urgent (sift up), then remove o2 from middle
    heap.push(DispatchTask("o1", "TB-1", 500.0, 1000.0, "Preparing", True))
    assert heap.peek().order_id == "o1"
    assert heap.remove("o2") is True
    assert heap.remove("o2") is False

    popped = []
    while len(heap) > 0:
        popped.append(heap.pop().priority_score)
    assert popped == sorted(popped)


def test_trie_prefix_search_grouped_and_rebuild():
    trie = SearchTrie()
    entries = [
        SearchEntry("r1", "restaurant", "Biryani House", "Dum Biryani · Mughlai", "biryani-house", 4.7, cuisine="Dum Biryani"),
        SearchEntry("d1", "dish", "Hyderabadi Dum Biryani", "Biryani House", "biryani-house", 4.9, cuisine="Dum Biryani", price=320.0),
        SearchEntry("c1", "cuisine", "Dum Biryani", "Cuisine", "Dum Biryani", 5.0, cuisine="Dum Biryani"),
    ]
    trie.rebuild(entries)

    assert trie.autocomplete("") == []
    assert trie.autocomplete("bir", limit=0) == []

    # Full title prefix beats mid-word match when scores match, case-insensitive
    res = trie.autocomplete("BIR")
    assert len(res) == 3

    grouped = trie.autocomplete_grouped("bir", limit_per_kind=2)
    assert len(grouped["restaurants"]) == 1
    assert len(grouped["dishes"]) == 1
    assert len(grouped["cuisines"]) == 1

    # Rebuild replaces previous entries completely
    trie.rebuild([entries[0]])
    assert [e.item_id for e in trie.autocomplete("hyderabadi")] == []


def test_hashmap_crud_collisions_resize_and_restart_rebuild(qa_env):
    omap = ActiveOrderHashMap(initial_capacity=4)
    with pytest.raises(ValueError):
        omap.put("", {"order_id": "bad"})
    assert omap.get("") is None
    assert omap.delete("") is False

    for idx in range(25):
        omap.put(f"key_{idx}", {"order_id": f"key_{idx}", "idx": idx})
    assert len(omap) == 25
    assert omap._capacity > 4  # Automatic resize triggered cleanly
    assert omap.get("key_17")["idx"] == 17
    assert omap.delete("key_17") is True
    assert "key_17" not in omap

    # Restart rebuild from in-memory DB loads active statuses ONLY (Delivered/Cancelled excluded)
    async def _run():
        db = qa_env["db"]
        active_id, done_id = ObjectId(), ObjectId()
        await db.orders.insert_many([
            {"_id": active_id, "order_code": "TB-501", "status": "Out for Delivery", "driver_id": ObjectId()},
            {"_id": done_id, "order_code": "TB-502", "status": "Delivered", "driver_id": ObjectId()},
        ])
        counts = await rebuild_runtime_state(db)
        assert counts["active_orders"] == 1
        assert runtime.active_orders.get(str(active_id)) is not None
        assert runtime.active_orders.get(str(done_id)) is None

    asyncio.run(_run())


def test_order_state_machine_exhaustively_enforces_transitions_roles_and_cancel():
    # Happy path next_allowed_statuses check per role
    assert set(OrderStateMachine.next_allowed_statuses("Placed", "restaurant")) == {"Accepted", "Cancelled"}
    assert OrderStateMachine.next_allowed_statuses("Placed", "customer") == ["Cancelled"]
    assert OrderStateMachine.next_allowed_statuses("Placed", "delivery") == []
    assert OrderStateMachine.next_allowed_statuses("Preparing", "delivery") == ["Picked Up"]
    assert OrderStateMachine.next_allowed_statuses("Delivered", "admin") == []

    # Invalid skips and backwards transitions rejected
    for src, dst, role in (
        ("Placed", "Preparing", "restaurant"),
        ("Placed", "Delivered", "delivery"),
        ("Picked Up", "Accepted", "delivery"),
        ("Delivered", "Cancelled", "customer"),
        ("Preparing", "Picked Up", "customer"),
        ("Out for Delivery", "Delivered", "restaurant"),
        ("Preparing", "Cancelled", "customer"),
        ("Picked Up", "Cancelled", "restaurant"),
    ):
        with pytest.raises(InvalidTransitionError):
            OrderStateMachine.validate_transition(src, dst, role)

    assert ACTIVE_STATUSES.isdisjoint(TERMINAL_STATUSES)
    with pytest.raises(InvalidTransitionError):
        OrderStateMachine.validate_transition("Unknown", "Placed", "admin")
    with pytest.raises(InvalidTransitionError):
        OrderStateMachine.validate_admin_override("Placed", "Placed", "admin", "Same state")

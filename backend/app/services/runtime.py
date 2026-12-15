"""
Shared runtime state & synchronization helpers between MongoDB and in-memory DSA structures.

Keeps:
- active_orders (ActiveOrderHashMap): O(1) lookup for live orders
- dispatch_heap (OrderDispatchHeap):  Min-Heap of unassigned orders by urgency
- search_trie (SearchTrie):           Prefix tree for restaurants & dishes
- road_graph (RoadGraph):             Bengaluru street graph for A* / Dijkstra ETAs
"""

from datetime import datetime, timezone
from typing import Any

from app.core.config import get_settings
from app.db.indexes import ACTIVE_ORDER_STATUSES
from app.dsa.dispatch_heap import DispatchTask, OrderDispatchHeap, compute_priority_score
from app.dsa.order_map import ActiveOrderHashMap
from app.dsa.order_state import ACTIVE_STATUSES
from app.dsa.routing import RoadGraph, build_bengaluru_demo_graph
from app.dsa.trie import SearchEntry, SearchTrie


class AppRuntimeState:
    """Container for TrailBite's live in-memory DSA structures."""

    def __init__(self) -> None:
        self.active_orders = ActiveOrderHashMap()
        self.dispatch_heap = OrderDispatchHeap()
        self.search_trie = SearchTrie()
        self.road_graph: RoadGraph = build_bengaluru_demo_graph()
        self.last_gps_saved_at: dict[str, datetime] = {}


runtime = AppRuntimeState()


def is_sample_doc(doc: dict[str, Any]) -> bool:
    """Return True if a catalogue/promo record was seeded sample data."""
    return bool(doc.get("is_sample") or doc.get("is_seeded_catalogue"))


def serialize_doc(value: Any) -> Any:
    """Recursively convert MongoDB ObjectIds and datetimes into JSON-safe types."""
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for k, v in value.items():
            key = "id" if k == "_id" else k
            out[key] = serialize_doc(v)
        return out
    if isinstance(value, list):
        return [serialize_doc(item) for item in value]
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    # Handle bson.ObjectId without requiring direct import in tests
    if type(value).__name__ == "ObjectId":
        return str(value)
    return value


def sync_order_in_memory(order_doc: dict[str, Any]) -> dict[str, Any]:
    """
    Keep the in-memory ActiveOrderHashMap and OrderDispatchHeap strictly in sync
    with MongoDB after any order creation, driver claim, or status transition.
    """
    serialized = serialize_doc(order_doc)
    order_id = serialized["id"]
    status = serialized["status"]

    if status in ACTIVE_STATUSES:
        runtime.active_orders.put(order_id, serialized)
        # Only orders waiting for a driver stay in the dispatch Min-Heap
        if serialized.get("driver_id") is None and status in {"Placed", "Accepted", "Preparing"}:
            created_raw = order_doc.get("created_at")
            if isinstance(created_raw, datetime):
                created_epoch = (
                    created_raw if created_raw.tzinfo else created_raw.replace(tzinfo=timezone.utc)
                ).timestamp()
            else:
                created_epoch = datetime.now(timezone.utc).timestamp()

            is_express = bool(serialized.get("is_express", False))
            score = compute_priority_score(created_epoch, status=status, is_express=is_express)
            runtime.dispatch_heap.push(
                DispatchTask(
                    order_id=order_id,
                    order_code=serialized.get("order_code", order_id),
                    priority_score=score,
                    created_epoch=created_epoch,
                    status=status,
                    is_express=is_express,
                )
            )
        else:
            runtime.dispatch_heap.remove(order_id)
    else:
        # Terminal states ('Delivered', 'Cancelled') leave active memory immediately
        runtime.active_orders.delete(order_id)
        runtime.dispatch_heap.remove(order_id)

    return serialized


async def rebuild_runtime_state(db: Any) -> dict[str, int]:
    """
    Rebuild in-memory HashMap, Min-Heap, and Search Trie from MongoDB on server startup.
    Returns counts of loaded objects for health checks and tests.
    """
    # 1. Rebuild ActiveOrderHashMap + DispatchHeap from non-terminal orders
    cursor = db.orders.find({"status": {"$in": ACTIVE_ORDER_STATUSES}})
    active_docs = await cursor.to_list(length=5000)

    runtime.active_orders.clear()
    runtime.dispatch_heap = OrderDispatchHeap()
    for doc in active_docs:
        sync_order_in_memory(doc)

    # 2. Rebuild SearchTrie from restaurants, cuisines, & available menu items
    is_live = get_settings().is_live_mode
    restaurants = await db.restaurants.find({}).to_list(length=1000)
    if is_live:
        restaurants = [r for r in restaurants if not is_sample_doc(r)]
    rest_by_id = {str(r["_id"]): r for r in restaurants}
    entries: list[SearchEntry] = []
    seen_cuisines: set[str] = set()

    for r in restaurants:
        cuisine_list = r.get("cuisines") or ([r["category"]] if r.get("category") else [])
        primary_cuisine = cuisine_list[0] if cuisine_list else r.get("category", "Kitchen")
        entries.append(
            SearchEntry(
                item_id=f"rest:{r['_id']}",
                kind="restaurant",
                title=r["name"],
                subtitle=" · ".join(cuisine_list[:2]) or primary_cuisine,
                slug=r["slug"],
                score=float(r.get("rating") or 0),
                cuisine=primary_cuisine,
                image_url=r.get("image_url", ""),
            )
        )
        for c in cuisine_list:
            c_clean = str(c).strip()
            if c_clean and c_clean.lower() not in seen_cuisines:
                seen_cuisines.add(c_clean.lower())
                entries.append(
                    SearchEntry(
                        item_id=f"cuisine:{c_clean.lower()}",
                        kind="cuisine",
                        title=c_clean,
                        subtitle="Cuisine · Browse kitchens",
                        slug=c_clean,
                        score=5.0,
                        cuisine=c_clean,
                    )
                )

    menu_items = await db.menu_items.find({"is_available": True}).to_list(length=5000)
    for m in menu_items:
        if is_live and is_sample_doc(m):
            continue
        rest = rest_by_id.get(str(m["restaurant_id"]))
        if not rest:
            continue
        dish_cuisine = m.get("cuisine") or rest.get("category", "")
        entries.append(
            SearchEntry(
                item_id=f"dish:{m['_id']}",
                kind="dish",
                title=m["name"],
                subtitle=f"{rest['name']} · ₹{int(m['price'])}",
                slug=rest["slug"],
                score=float(m.get("rating") or rest.get("rating") or 0) - (0.0 if m.get("is_bestseller") else 0.15),
                cuisine=dish_cuisine,
                image_url=m.get("image_url", ""),
                price=float(m["price"]),
            )
        )

    runtime.search_trie.rebuild(entries)
    return {
        "active_orders": len(runtime.active_orders),
        "dispatch_queue": len(runtime.dispatch_heap),
        "search_entries": len(entries),
    }

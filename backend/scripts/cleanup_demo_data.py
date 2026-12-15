"""
Remove all demo accounts (*.demo), their restaurants, menu items, sample orders
(TB-1000, TB-1001, or orders owned by demo users), GPS logs, tokens, and audit logs.
"""

import asyncio
import sys
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.db.mongodb import close_mongo_connection, connect_to_mongo


DEMO_EMAILS = [
    "maya@trailbite.demo",
    "chef@emberkitchen.demo",
    "rider1@trailbite.demo",
    "rider2@trailbite.demo",
    "admin@trailbite.demo",
]
SAMPLE_ORDER_CODES = ["TB-1000", "TB-1001"]


async def purge_demo_records(db: Any) -> dict[str, int]:
    """Delete all demo accounts and associated sample data from `db`."""
    demo_users = await db.users.find(
        {
            "$or": [
                {"email": {"$in": DEMO_EMAILS}},
                {"email": {"$regex": r"\.demo$", "$options": "i"}},
            ]
        },
        {"_id": 1, "email": 1},
    ).to_list(length=500)
    demo_user_ids = [u["_id"] for u in demo_users]

    demo_restaurants = (
        await db.restaurants.find({"owner_id": {"$in": demo_user_ids}}, {"_id": 1}).to_list(length=500)
        if demo_user_ids
        else []
    )
    demo_rest_ids = [r["_id"] for r in demo_restaurants]

    # Collect matching sample orders (by code OR linked to demo users/restaurants)
    order_filters: list[dict] = [{"order_code": {"$in": SAMPLE_ORDER_CODES}}]
    if demo_user_ids:
        order_filters.append({"customer_id": {"$in": demo_user_ids}})
        order_filters.append({"driver_id": {"$in": demo_user_ids}})
    if demo_rest_ids:
        order_filters.append({"restaurant_id": {"$in": demo_rest_ids}})

    sample_orders = await db.orders.find({"$or": order_filters}, {"_id": 1}).to_list(length=5000)
    sample_order_ids = [o["_id"] for o in sample_orders]

    counts = {
        "users": 0,
        "restaurants": 0,
        "menu_items": 0,
        "orders": 0,
        "driver_location_history": 0,
        "admin_audit_logs": 0,
        "auth_tokens": 0,
    }

    if sample_order_ids:
        res = await db.orders.delete_many({"_id": {"$in": sample_order_ids}})
        counts["orders"] = getattr(res, "deleted_count", len(sample_order_ids))

        res_gps = await db.driver_location_history.delete_many({"order_id": {"$in": sample_order_ids}})
        counts["driver_location_history"] += getattr(res_gps, "deleted_count", 0)

        res_audit = await db.admin_audit_logs.delete_many(
            {
                "$or": [
                    {"order_id": {"$in": sample_order_ids}},
                    {"order_code": {"$in": SAMPLE_ORDER_CODES}},
                ]
            }
        )
        counts["admin_audit_logs"] += getattr(res_audit, "deleted_count", 0)

    if demo_rest_ids:
        res_menu = await db.menu_items.delete_many({"restaurant_id": {"$in": demo_rest_ids}})
        counts["menu_items"] = getattr(res_menu, "deleted_count", 0)

        res_rest = await db.restaurants.delete_many({"_id": {"$in": demo_rest_ids}})
        counts["restaurants"] = getattr(res_rest, "deleted_count", 0)

    if demo_user_ids:
        res_gps2 = await db.driver_location_history.delete_many({"driver_id": {"$in": demo_user_ids}})
        counts["driver_location_history"] += getattr(res_gps2, "deleted_count", 0)

        res_tok = await db.auth_tokens.delete_many({"user_id": {"$in": demo_user_ids}})
        counts["auth_tokens"] = getattr(res_tok, "deleted_count", 0)

        res_audit2 = await db.admin_audit_logs.delete_many({"admin_id": {"$in": demo_user_ids}})
        counts["admin_audit_logs"] += getattr(res_audit2, "deleted_count", 0)

        res_users = await db.users.delete_many({"_id": {"$in": demo_user_ids}})
        counts["users"] = getattr(res_users, "deleted_count", len(demo_user_ids))

    return counts


async def main() -> None:
    settings = get_settings()
    print(f"Cleaning demo data from database '{settings.MONGODB_DB_NAME}'...")
    db = await connect_to_mongo()
    try:
        counts = await purge_demo_records(db)
        print("SUCCESS: Demo cleanup complete. Deleted counts:")
        for k, v in counts.items():
            print(f"  - {k}: {v}")
    finally:
        await close_mongo_connection()


if __name__ == "__main__":
    asyncio.run(main())

"""Create MongoDB Atlas indexes automatically on application startup."""

from typing import TYPE_CHECKING, Any
from pymongo import ASCENDING, DESCENDING, GEOSPHERE

if TYPE_CHECKING:
    from pymongo.asynchronous.database import AsyncDatabase
else:
    AsyncDatabase = Any

from app.core.config import get_settings


ACTIVE_ORDER_STATUSES = [
    "Placed",
    "Accepted",
    "Preparing",
    "Picked Up",
    "Out for Delivery",
]


async def ensure_indexes(db: AsyncDatabase) -> list[str]:
    """
    Create all required unique, compound, geospatial, and TTL indexes.
    Safe to run on every server startup (MongoDB skips indexes that already exist).
    """
    settings = get_settings()
    created: list[str] = []

    # 1. Users & Drivers
    created.append(
        await db.users.create_index(
            [("email", ASCENDING)],
            unique=True,
            name="idx_users_email_unique",
        )
    )
    created.append(
        await db.users.create_index(
            [("role", ASCENDING), ("driver_profile.is_available", ASCENDING)],
            name="idx_users_role_driver_available",
        )
    )
    created.append(
        await db.users.create_index(
            [("driver_profile.current_location", GEOSPHERE)],
            name="idx_users_driver_geo",
        )
    )

    # 2. Restaurants
    created.append(
        await db.restaurants.create_index(
            [("slug", ASCENDING)],
            unique=True,
            name="idx_restaurants_slug_unique",
        )
    )
    created.append(
        await db.restaurants.create_index(
            [("location", GEOSPHERE)],
            name="idx_restaurants_geo",
        )
    )
    created.append(
        await db.restaurants.create_index(
            [("category", ASCENDING), ("is_open", ASCENDING)],
            name="idx_restaurants_category_open",
        )
    )
    created.append(
        await db.restaurants.create_index(
            [("cuisines", ASCENDING), ("rating", DESCENDING)],
            name="idx_restaurants_cuisines_rating",
        )
    )
    created.append(
        await db.restaurants.create_index(
            [("name", ASCENDING)],
            name="idx_restaurants_name",
        )
    )
    created.append(
        await db.restaurants.create_index(
            [("rating", DESCENDING), ("delivery_time_mins", ASCENDING)],
            name="idx_restaurants_rating_eta",
        )
    )
    created.append(
        await db.restaurants.create_index(
            [("cost_for_two", ASCENDING)],
            name="idx_restaurants_cost_for_two",
        )
    )

    # 3. Menu Items
    created.append(
        await db.menu_items.create_index(
            [("restaurant_id", ASCENDING), ("category", ASCENDING), ("is_available", ASCENDING)],
            name="idx_menu_restaurant_cat_avail",
        )
    )
    created.append(
        await db.menu_items.create_index(
            [("name", ASCENDING)],
            name="idx_menu_name",
        )
    )
    created.append(
        await db.menu_items.create_index(
            [("cuisine", ASCENDING), ("rating", DESCENDING)],
            name="idx_menu_cuisine_rating",
        )
    )
    created.append(
        await db.menu_items.create_index(
            [("is_bestseller", DESCENDING), ("rating", DESCENDING)],
            name="idx_menu_bestseller_rating",
        )
    )
    created.append(
        await db.menu_items.create_index(
            [("price", ASCENDING)],
            name="idx_menu_price",
        )
    )

    # 4. Orders (including status index for rebuilding the active-order HashMap on restart)
    created.append(
        await db.orders.create_index(
            [("order_code", ASCENDING)],
            unique=True,
            name="idx_orders_code_unique",
        )
    )
    created.append(
        await db.orders.create_index(
            [("customer_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_orders_customer_recent",
        )
    )
    created.append(
        await db.orders.create_index(
            [("restaurant_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)],
            name="idx_orders_restaurant_queue",
        )
    )
    created.append(
        await db.orders.create_index(
            [("driver_id", ASCENDING), ("status", ASCENDING)],
            name="idx_orders_driver_active",
        )
    )
    created.append(
        await db.orders.create_index(
            [("status", ASCENDING)],
            name="idx_orders_status",
        )
    )

    # 5. Driver Location History (TTL index auto-expires old GPS logs to save Atlas free storage)
    created.append(
        await db.driver_location_history.create_index(
            [("recorded_at", ASCENDING)],
            expireAfterSeconds=settings.GPS_LOG_TTL_SECONDS,
            name="idx_driver_loc_ttl",
        )
    )
    created.append(
        await db.driver_location_history.create_index(
            [("driver_id", ASCENDING), ("recorded_at", DESCENDING)],
            name="idx_driver_loc_recent",
        )
    )
    created.append(
        await db.driver_location_history.create_index(
            [("location", GEOSPHERE)],
            name="idx_driver_loc_geo",
        )
    )

    # 6. Admin Override Audit Logs (who, when, old status, new status, reason)
    created.append(
        await db.admin_audit_logs.create_index(
            [("order_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_audit_order_recent",
        )
    )
    created.append(
        await db.admin_audit_logs.create_index(
            [("admin_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_audit_admin_recent",
        )
    )
    created.append(
        await db.admin_audit_logs.create_index(
            [("created_at", DESCENDING)],
            name="idx_audit_created_desc",
        )
    )

    # 7. Auth Verification & Password Reset Tokens (auto-deleted at expires_at via TTL)
    created.append(
        await db.auth_tokens.create_index(
            [("token_hash", ASCENDING)],
            unique=True,
            name="idx_auth_tokens_hash_unique",
        )
    )
    created.append(
        await db.auth_tokens.create_index(
            [("expires_at", ASCENDING)],
            expireAfterSeconds=0,
            name="idx_auth_tokens_ttl",
        )
    )

    # 8. Offers & Collections
    created.append(
        await db.offers.create_index(
            [("code", ASCENDING)],
            unique=True,
            name="idx_offers_code_unique",
        )
    )
    created.append(
        await db.collections.create_index(
            [("slug", ASCENDING)],
            unique=True,
            name="idx_collections_slug_unique",
        )
    )

    # 9. Customer Saved Addresses & Coupons
    created.append(
        await db.addresses.create_index(
            [("user_id", ASCENDING), ("is_default", DESCENDING)],
            name="idx_addresses_user_default",
        )
    )
    created.append(
        await db.coupons.create_index(
            [("code", ASCENDING)],
            unique=True,
            name="idx_coupons_code_unique",
        )
    )

    return created

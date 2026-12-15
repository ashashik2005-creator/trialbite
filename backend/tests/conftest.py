"""
Pytest configuration and shared fixtures for TrailBite tests.

Uses an offline in-memory database double (`FakeAsyncDatabase`) and mocked SMTP
so automated suites never touch MongoDB Atlas or send real emails.
"""

import asyncio
from datetime import datetime, timedelta, timezone
import sys
from pathlib import Path

from bson import ObjectId
import httpx
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import main as app_main
from app.core.config import get_settings
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password
from app.db.mongodb import get_db
from app.main import create_app
from app.routers import auth as auth_router
from app.routers import ws as ws_router
from app.services.runtime import rebuild_runtime_state, runtime


@pytest.fixture
def qa_env(monkeypatch):
    """
    Isolated test fixture providing:
    - Offline in-memory FakeAsyncDatabase populated with customer, restaurant, delivery,
      admin, restaurant, dishes, coupon, and verified Bengaluru delivery address.
    - Mocked SMTP capture list (`sent_emails`).
    - FastAPI test app wired to the in-memory DB without touching Atlas.
    """
    from tests.test_api import FakeAsyncDatabase

    monkeypatch.setenv("MONGODB_URI", "mongodb://localhost:27017")
    monkeypatch.setenv("JWT_SECRET_KEY", "qa_test_secret_key_that_is_at_least_32_bytes_long")
    monkeypatch.setenv("APP_MODE", "demo")
    get_settings.cache_clear()

    db = FakeAsyncDatabase()
    runtime.last_gps_saved_at.clear()
    rate_limiter.clear_all()

    now = datetime.now(timezone.utc)
    pw_hash = hash_password("TrailBite123!")

    customer_id, customer2_id = ObjectId(), ObjectId()
    rest_owner_id = ObjectId()
    driver_id = ObjectId()
    admin_id = ObjectId()
    unverified_id = ObjectId()
    inactive_id = ObjectId()

    db.users.docs.extend([
        {
            "_id": customer_id, "name": "Priya Customer", "email": "priya@qa.in", "role": "customer",
            "phone": "+919845000001", "password_hash": pw_hash, "is_active": True,
            "is_email_verified": True, "created_at": now,
        },
        {
            "_id": customer2_id, "name": "Kabir Customer", "email": "kabir@qa.in", "role": "customer",
            "phone": "+919845000002", "password_hash": pw_hash, "is_active": True,
            "is_email_verified": True, "created_at": now,
        },
        {
            "_id": rest_owner_id, "name": "Chef Vikram", "email": "kitchen@qa.in", "role": "restaurant",
            "phone": "+919845000003", "password_hash": pw_hash, "is_active": True,
            "is_email_verified": True, "created_at": now,
        },
        {
            "_id": driver_id, "name": "Ravi Rider", "email": "rider@qa.in", "role": "delivery",
            "phone": "+919845000004", "password_hash": pw_hash, "is_active": True,
            "is_email_verified": True,
            "driver_profile": {"is_available": True, "current_location": {"type": "Point", "coordinates": [77.6400, 12.9760]}},
            "created_at": now,
        },
        {
            "_id": admin_id, "name": "QA Admin", "email": "admin@qa.in", "role": "admin",
            "phone": "", "password_hash": pw_hash, "is_active": True,
            "is_email_verified": True, "created_at": now,
        },
        {
            "_id": unverified_id, "name": "Unverified User", "email": "unverified@qa.in", "role": "customer",
            "phone": "", "password_hash": pw_hash, "is_active": False,
            "is_email_verified": False, "created_at": now,
        },
        {
            "_id": inactive_id, "name": "Suspended User", "email": "suspended@qa.in", "role": "customer",
            "phone": "", "password_hash": pw_hash, "is_active": False,
            "is_email_verified": True, "created_at": now,
        },
    ])

    rest_id = ObjectId()
    db.restaurants.docs.append({
        "_id": rest_id,
        "owner_id": rest_owner_id,
        "name": "QA Indiranagar Grill",
        "slug": "qa-indiranagar-grill",
        "category": "Burgers",
        "cuisines": ["Burgers"],
        "rating": 4.6,
        "rating_count": 42,
        "prep_time_mins": 15,
        "delivery_time_mins": 25,
        "is_open": True,
        "veg_only": False,
        "location": {"type": "Point", "coordinates": [77.6408, 12.9784]},
    })

    dish1_id, dish2_id = ObjectId(), ObjectId()
    db.menu_items.docs.extend([
        {
            "_id": dish1_id, "restaurant_id": rest_id, "name": "QA Smash Burger",
            "price": 299.0, "currency": "INR", "category": "Bestsellers",
            "is_available": True, "is_veg": False,
            "sizes": [{"label": "Double", "price_delta": 90.0}],
            "addons": [{"name": "Cheddar Slice", "price": 40.0}],
        },
        {
            "_id": dish2_id, "restaurant_id": rest_id, "name": "QA Loaded Fries",
            "price": 149.0, "currency": "INR", "category": "Starters",
            "is_available": True, "is_veg": True,
        },
    ])

    addr_id = ObjectId()
    db.addresses.docs.append({
        "_id": addr_id,
        "user_id": customer_id,
        "label": "Home",
        "receiver_name": "Priya Customer",
        "receiver_phone": "9845000001",
        "flat_house_no": "101",
        "street_building": "12th Main Road",
        "area": "Indiranagar",
        "landmark": "Near Metro",
        "city": "Bengaluru",
        "pincode": "560038",
        "instructions": "Leave at gate",
        "lat": 12.9719,
        "lng": 77.6412,
        "snapped_node_id": "indiranagar_12main",
        "is_default": True,
        "text": "101, 12th Main Road, Near Metro, Indiranagar, Bengaluru 560038",
        "created_at": now,
        "updated_at": now,
    })

    db.coupons.docs.append({
        "_id": ObjectId(),
        "code": "QA50",
        "description": "₹50 off above ₹250",
        "type": "flat",
        "value": 50.0,
        "max_discount": 50.0,
        "min_order": 250.0,
        "start_date": now - timedelta(days=1),
        "end_date": now + timedelta(days=30),
        "usage_limit": 100,
        "used_count": 0,
        "per_user_limit": 2,
        "first_order_only": False,
        "cuisine": None,
        "restaurant_id": None,
        "active": True,
    })

    asyncio.run(rebuild_runtime_state(db))

    async def _fake_connect():
        return db

    async def _fake_close():
        return None

    async def _fake_indexes(_db):
        return []

    monkeypatch.setattr(app_main, "connect_to_mongo", _fake_connect)
    monkeypatch.setattr(app_main, "close_mongo_connection", _fake_close)
    monkeypatch.setattr(app_main, "ensure_indexes", _fake_indexes)

    sent_emails: list[dict] = []

    async def _capture_verify(to_email: str, name: str, otp_code: str) -> None:
        sent_emails.append({"kind": "verify", "email": to_email, "code": otp_code})

    async def _capture_reset(to_email: str, name: str, otp_code: str) -> None:
        sent_emails.append({"kind": "reset", "email": to_email, "code": otp_code})

    monkeypatch.setattr(auth_router, "send_verification_otp_email", _capture_verify)
    monkeypatch.setattr(auth_router, "send_password_reset_email", _capture_reset)

    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    monkeypatch.setattr(ws_router, "get_db", lambda: db)

    return {
        "app": app,
        "db": db,
        "sent_emails": sent_emails,
        "rest_id": str(rest_id),
        "dish1_id": str(dish1_id),
        "dish2_id": str(dish2_id),
        "addr_id": str(addr_id),
    }


def make_client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

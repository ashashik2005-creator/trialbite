"""
End-to-end API & WebSocket tests for TrailBite Step 5.
Uses an in-memory async MongoDB double so tests run fast, offline, and never mutate Atlas.
"""

import asyncio
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
from typing import Any, Optional

from bson import ObjectId
import httpx
import pytest

from app.core.config import get_settings
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password
from app.db.mongodb import get_db
from app import main as app_main
from app.main import create_app
from app.routers import auth as auth_router
from app.routers import ws as ws_router
from app.services.email_service import EmailDeliveryError
from app.services.runtime import rebuild_runtime_state, runtime


# ======================================================================
# Minimal In-Memory Async MongoDB Double (supports atomic find_one_and_update)
# ======================================================================
def _get_nested(doc: dict, dotted_key: str) -> Any:
    curr: Any = doc
    for part in dotted_key.split("."):
        if isinstance(curr, dict) and part in curr:
            curr = curr[part]
        else:
            return None
    return curr


def _set_nested(doc: dict, dotted_key: str, val: Any) -> None:
    parts = dotted_key.split(".")
    curr = doc
    for part in parts[:-1]:
        if part not in curr or not isinstance(curr[part], dict):
            curr[part] = {}
        curr = curr[part]
    curr[parts[-1]] = val


def _matches_filter(doc: dict, flt: dict) -> bool:
    for key, cond in flt.items():
        if key == "$or":
            if not any(_matches_filter(doc, sub) for sub in cond):
                return False
            continue
        val = _get_nested(doc, key)
        if isinstance(cond, dict):
            if "$in" in cond and val not in cond["$in"]:
                return False
            if "$ne" in cond and val == cond["$ne"]:
                return False
            if "$lt" in cond and not (val is not None and val < cond["$lt"]):
                return False
            if "$lte" in cond and not (val is not None and val <= cond["$lte"]):
                return False
            if "$gt" in cond and not (val is not None and val > cond["$gt"]):
                return False
            if "$gte" in cond and not (val is not None and val >= cond["$gte"]):
                return False
            if "$regex" in cond:
                flags = re.IGNORECASE if "i" in cond.get("$options", "") else 0
                if not isinstance(val, str) or not re.search(cond["$regex"], val, flags):
                    return False
        else:
            if val != cond:
                return False
    return True


class FakeInsertResult:
    def __init__(self, inserted_id: ObjectId) -> None:
        self.inserted_id = inserted_id


class FakeCursor:
    def __init__(self, docs: list[dict]) -> None:
        self._docs = docs

    def sort(self, field: str, direction: int) -> "FakeCursor":
        self._docs.sort(key=lambda d: _get_nested(d, field) or "", reverse=(direction < 0))
        return self

    async def to_list(self, length: int = 100) -> list[dict]:
        return [deepcopy(d) for d in self._docs[:length]]


class FakeAsyncCollection:
    def __init__(self) -> None:
        self.docs: list[dict] = []
        self._lock = asyncio.Lock()

    async def find_one(self, flt: dict, projection: Optional[dict] = None) -> Optional[dict]:
        for d in self.docs:
            if _matches_filter(d, flt):
                return deepcopy(d)
        return None

    def find(self, flt: dict, projection: Optional[dict] = None) -> FakeCursor:
        matched = [deepcopy(d) for d in self.docs if _matches_filter(d, flt)]
        return FakeCursor(matched)

    async def count_documents(self, flt: dict) -> int:
        return sum(1 for d in self.docs if _matches_filter(d, flt))

    async def insert_one(self, doc: dict) -> FakeInsertResult:
        copy = deepcopy(doc)
        copy.setdefault("_id", ObjectId())
        self.docs.append(copy)
        return FakeInsertResult(copy["_id"])

    async def insert_many(self, docs: list[dict]) -> list[ObjectId]:
        ids = []
        for doc in docs:
            res = await self.insert_one(doc)
            ids.append(res.inserted_id)
        return ids

    async def update_one(self, flt: dict, update: dict, upsert: bool = False) -> None:
        async with self._lock:
            for d in self.docs:
                if _matches_filter(d, flt):
                    for k, v in update.get("$set", {}).items():
                        _set_nested(d, k, deepcopy(v))
                    for k, v in update.get("$inc", {}).items():
                        curr = _get_nested(d, k)
                        _set_nested(d, k, (curr or 0) + v)
                    for k, v in update.get("$push", {}).items():
                        arr = _get_nested(d, k)
                        if arr is None:
                            _set_nested(d, k, [deepcopy(v)])
                        else:
                            arr.append(deepcopy(v))
                    return

    async def update_many(self, flt: dict, update: dict) -> None:
        async with self._lock:
            for d in self.docs:
                if _matches_filter(d, flt):
                    for k, v in update.get("$set", {}).items():
                        _set_nested(d, k, deepcopy(v))

    async def delete_one(self, flt: dict) -> None:
        async with self._lock:
            for idx, d in enumerate(self.docs):
                if _matches_filter(d, flt):
                    self.docs.pop(idx)
                    return

    async def delete_many(self, flt: dict) -> Any:
        class _DelRes:
            def __init__(self, n: int) -> None:
                self.deleted_count = n

        async with self._lock:
            before = len(self.docs)
            self.docs = [d for d in self.docs if not _matches_filter(d, flt)]
            return _DelRes(before - len(self.docs))

    async def find_one_and_update(
        self, flt: dict, update: dict, return_document: Any = None
    ) -> Optional[dict]:
        async with self._lock:
            for d in self.docs:
                if _matches_filter(d, flt):
                    for k, v in update.get("$set", {}).items():
                        _set_nested(d, k, deepcopy(v))
                    for k, v in update.get("$inc", {}).items():
                        curr = _get_nested(d, k)
                        _set_nested(d, k, (curr or 0) + v)
                    return deepcopy(d)
            return None


class FakeAsyncDatabase:
    def __init__(self) -> None:
        self.users = FakeAsyncCollection()
        self.restaurants = FakeAsyncCollection()
        self.menu_items = FakeAsyncCollection()
        self.orders = FakeAsyncCollection()
        self.driver_location_history = FakeAsyncCollection()
        self.admin_audit_logs = FakeAsyncCollection()
        self.auth_tokens = FakeAsyncCollection()
        self.offers = FakeAsyncCollection()
        self.collections = FakeAsyncCollection()
        self.addresses = FakeAsyncCollection()
        self.coupons = FakeAsyncCollection()


@pytest.fixture
def fake_db(monkeypatch):
    # Ensure Settings always load in test environment even without .env
    monkeypatch.setenv("MONGODB_URI", "mongodb://localhost:27017")
    monkeypatch.setenv("JWT_SECRET_KEY", "test_secret_key_that_is_at_least_32_bytes_long")
    get_settings.cache_clear()

    db = FakeAsyncDatabase()
    runtime.last_gps_saved_at.clear()
    rate_limiter.clear_all()

    now = datetime.now(timezone.utc)
    pw_hash = hash_password("TrailBite123!")

    # Seed 2 customers, 2 restaurant owners, 2 drivers, 1 admin (already verified for order tests)
    c1_id, c2_id = ObjectId(), ObjectId()
    r1_owner, r2_owner = ObjectId(), ObjectId()
    d1_id, d2_id = ObjectId(), ObjectId()
    admin_id = ObjectId()

    db.users.docs.extend([
        {"_id": c1_id, "name": "Maya", "email": "maya@test.in", "role": "customer", "phone": "+919800000001", "password_hash": pw_hash, "is_active": True, "is_email_verified": True, "created_at": now},
        {"_id": c2_id, "name": "Rohan", "email": "rohan@test.in", "role": "customer", "phone": "+919800000002", "password_hash": pw_hash, "is_active": True, "is_email_verified": True, "created_at": now},
        {"_id": r1_owner, "name": "Chef 1", "email": "chef1@test.in", "role": "restaurant", "phone": "+919800000003", "password_hash": pw_hash, "is_active": True, "is_email_verified": True, "created_at": now},
        {"_id": r2_owner, "name": "Chef 2", "email": "chef2@test.in", "role": "restaurant", "phone": "+919800000004", "password_hash": pw_hash, "is_active": True, "is_email_verified": True, "created_at": now},
        {
            "_id": d1_id, "name": "Aarav", "email": "driver1@test.in", "role": "delivery", "phone": "+919800000005",
            "password_hash": pw_hash, "is_active": True, "is_email_verified": True,
            "driver_profile": {"is_available": True, "current_location": {"type": "Point", "coordinates": [77.6380, 12.9742]}},
            "created_at": now,
        },
        {
            "_id": d2_id, "name": "Sofia", "email": "driver2@test.in", "role": "delivery", "phone": "+919800000006",
            "password_hash": pw_hash, "is_active": True, "is_email_verified": True,
            "driver_profile": {"is_available": True, "current_location": {"type": "Point", "coordinates": [77.6260, 12.9368]}},
            "created_at": now,
        },
        {"_id": admin_id, "name": "Admin", "email": "admin@test.in", "role": "admin", "phone": "", "password_hash": pw_hash, "is_active": True, "is_email_verified": True, "created_at": now},
    ])

    rest1_id, rest2_id = ObjectId(), ObjectId()
    db.restaurants.docs.extend([
        {
            "_id": rest1_id, "owner_id": r1_owner, "name": "Ember & Oak Smash", "slug": "ember-oak-burgers",
            "category": "Wood-Fired Burgers", "rating": 4.8, "prep_time_mins": 15, "is_open": True,
            "location": {"type": "Point", "coordinates": [77.6408, 12.9784]},
        },
        {
            "_id": rest2_id, "owner_id": r2_owner, "name": "Saffron Hearth", "slug": "saffron-hearth",
            "category": "Spice & Curry", "rating": 4.9, "prep_time_mins": 20, "is_open": True,
            "location": {"type": "Point", "coordinates": [77.6245, 12.9352]},
        },
    ])

    item1_id = ObjectId()
    db.menu_items.docs.append({
        "_id": item1_id, "restaurant_id": rest1_id, "name": "Double Ember Smash",
        "price": 349.0, "currency": "INR", "is_available": True, "is_veg": False,
    })

    # Pre-run startup rebuild on empty orders
    asyncio.run(rebuild_runtime_state(db))
    return {
        "db": db,
        "rest1_id": str(rest1_id),
        "item1_id": str(item1_id),
    }


@pytest.fixture
def api_app(fake_db, monkeypatch):
    db = fake_db["db"]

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
    app.state.sent_emails = sent_emails
    app.dependency_overrides[get_db] = lambda: db
    # WebSocket route calls get_db() directly instead of Depends
    monkeypatch.setattr(ws_router, "get_db", lambda: db)
    return app


async def _login(client: httpx.AsyncClient, email: str) -> str:
    resp = await client.post("/api/auth/login", json={"email": email, "password": "TrailBite123!"})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_frontend_served_at_root(api_app):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            root_resp = await client.get("/")
            assert root_resp.status_code == 200
            assert "Trail" in root_resp.text

            css_resp = await client.get("/css/styles.css")
            assert css_resp.status_code == 200

            theme_css = await client.get("/css/theme.css")
            assert theme_css.status_code == 200
            assert "--color-ember" in theme_css.text

            auth_css = await client.get("/css/auth.css")
            assert auth_css.status_code == 200
            assert "rgb(" not in auth_css.text.lower()
            assert "rgba(" not in auth_css.text.lower()

            health_resp = await client.get("/api/health")
            assert health_resp.status_code == 200
            assert "is_dev" in health_resp.json()

            signup_page = await client.get("/signup")
            assert signup_page.status_code == 200

            missing_api = await client.get("/api/does-not-exist")
            assert missing_api.status_code == 404

    asyncio.run(_run())


def test_public_signup_creates_customers_only(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            for forbidden_role in ("admin", "restaurant", "delivery"):
                resp = await client.post(
                    "/api/auth/signup",
                    json={
                        "name": "Sneaky User",
                        "email": f"sneaky_{forbidden_role}@test.in",
                        "password": "Password123!",
                        "role": forbidden_role,
                    },
                )
                assert resp.status_code in (403, 422)
                assert await fake_db["db"].users.find_one({"email": f"sneaky_{forbidden_role}@test.in"}) is None

    asyncio.run(_run())


def test_resignup_with_unverified_email_redirects_to_verify_instead_of_conflict(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            r1 = await client.post(
                "/api/auth/signup",
                json={
                    "name": "Old Name",
                    "email": "reverify@test.in",
                    "password": "OldPassword1!",
                    "role": "customer",
                },
            )
            assert r1.status_code == 201

            # Re-submitting signup while still unverified updates details & succeeds (no 409 error)
            r2 = await client.post(
                "/api/auth/signup",
                json={
                    "name": "Updated Name",
                    "email": "reverify@test.in",
                    "password": "NewPassword2!",
                    "role": "customer",
                },
            )
            assert r2.status_code == 201
            assert r2.json()["requires_email_verification"] is True
            assert r2.json()["user"]["name"] == "Updated Name"

            otp = api_app.state.sent_emails[-1]["code"]
            assert (await client.post(
                "/api/auth/verify-email",
                json={"email": "reverify@test.in", "code": otp},
            )).status_code == 200

            assert (await client.post(
                "/api/auth/login",
                json={"email": "reverify@test.in", "password": "NewPassword2!"},
            )).status_code == 200

    asyncio.run(_run())


def test_signup_requires_email_verification_before_login(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            signup_resp = await client.post(
                "/api/auth/signup",
                json={
                    "name": "Asha Rao",
                    "email": "asha@test.in",
                    "phone": "+91 98450 12345",
                    "password": "Password123!",
                    "role": "customer",
                },
            )
            assert signup_resp.status_code == 201
            body = signup_resp.json()
            assert body["requires_email_verification"] is True
            assert body["user"]["is_active"] is False
            assert "is_phone_verified" not in body["user"]
            assert "access_token" not in body

            # 1. Login blocked before email OTP verification
            blocked_login = await client.post(
                "/api/auth/login",
                json={"email": "asha@test.in", "password": "Password123!"},
            )
            assert blocked_login.status_code == 403
            assert "verify" in blocked_login.json()["detail"].lower()

            # 2. Verify 6-digit Email OTP -> activates account immediately
            otp_code = api_app.state.sent_emails[-1]["code"]
            assert len(otp_code) == 6 and otp_code.isdigit()
            assert otp_code not in signup_resp.text
            assert fake_db["db"].auth_tokens.docs[-1]["token_hash"] != otp_code

            ver_email = await client.post(
                "/api/auth/verify-email",
                json={"email": "asha@test.in", "code": otp_code},
            )
            assert ver_email.status_code == 200
            assert ver_email.json()["is_email_verified"] is True
            assert ver_email.json()["is_active"] is True

            # Single-use OTP cannot be replayed
            replay = await client.post(
                "/api/auth/verify-email",
                json={"email": "asha@test.in", "code": otp_code},
            )
            assert replay.status_code == 400

            # 3. Login succeeds immediately after email verification
            ok_login = await client.post(
                "/api/auth/login",
                json={"email": "asha@test.in", "password": "Password123!"},
            )
            assert ok_login.status_code == 200
            user_data = ok_login.json()["user"]
            assert user_data["phone"] == "+91 98450 12345"
            assert "is_phone_verified" not in user_data

            # 4. Pre-existing email-verified accounts & admin account log in cleanly
            admin_login = await client.post(
                "/api/auth/login",
                json={"email": "admin@test.in", "password": "TrailBite123!"},
            )
            assert admin_login.status_code == 200
            assert admin_login.json()["user"]["role"] == "admin"

    asyncio.run(_run())


def test_otp_expiry_wrong_attempts_and_resend_cooldown(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            await client.post(
                "/api/auth/signup",
                json={
                    "name": "Vikram",
                    "email": "vikram@test.in",
                    "password": "Password123!",
                    "role": "customer",
                },
            )
            real_otp = api_app.state.sent_emails[-1]["code"]
            wrong_otp = "000000" if real_otp != "000000" else "999999"

            # 1. Resend blocked within 60 seconds
            too_soon = await client.post(
                "/api/auth/resend-verification",
                json={"email": "vikram@test.in"},
            )
            assert too_soon.status_code == 429
            assert "Retry-After" in too_soon.headers

            # 2. First 4 wrong codes return 400; 5th wrong code returns 429 and burns OTP
            for attempt in range(4):
                r = await client.post(
                    "/api/auth/verify-email",
                    json={"email": "vikram@test.in", "code": wrong_otp},
                )
                assert r.status_code == 400
                assert f"{4 - attempt} attempt(s) remaining" in r.json()["detail"]

            fifth = await client.post(
                "/api/auth/verify-email",
                json={"email": "vikram@test.in", "code": wrong_otp},
            )
            assert fifth.status_code == 429

            # Even the real OTP is now burned after 5 failed attempts
            after_burn = await client.post(
                "/api/auth/verify-email",
                json={"email": "vikram@test.in", "code": real_otp},
            )
            assert after_burn.status_code == 400

            # 3. Simulate 61 seconds passing -> resend succeeds with new OTP
            fake_db["db"].auth_tokens.docs[-1]["created_at"] = datetime.now(timezone.utc) - timedelta(seconds=61)
            resend_ok = await client.post(
                "/api/auth/resend-verification",
                json={"email": "vikram@test.in"},
            )
            assert resend_ok.status_code == 200
            new_otp = api_app.state.sent_emails[-1]["code"]

            # 4. Simulate > 5 minutes passing -> expired OTP rejected
            fake_db["db"].auth_tokens.docs[-1]["expires_at"] = datetime.now(timezone.utc) - timedelta(seconds=1)
            expired_resp = await client.post(
                "/api/auth/verify-email",
                json={"email": "vikram@test.in", "code": new_otp},
            )
            assert expired_resp.status_code == 400
            assert "expired" in expired_resp.json()["detail"].lower()

    asyncio.run(_run())


def test_signup_shows_clear_error_and_rolls_back_when_smtp_fails(api_app, fake_db, monkeypatch):
    async def _fail_smtp(to_email: str, name: str, otp_code: str) -> None:
        raise EmailDeliveryError("Could not send email right now. Please check SMTP settings.")

    monkeypatch.setattr(auth_router, "send_verification_otp_email", _fail_smtp)

    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.post(
                "/api/auth/signup",
                json={
                    "name": "Failed Mail",
                    "email": "failmail@test.in",
                    "password": "Password123!",
                    "role": "customer",
                },
            )
            assert resp.status_code == 503
            assert resp.json()["detail"] == "Could not send the code"
            # User was rolled back cleanly so they can retry signup
            assert await fake_db["db"].users.find_one({"email": "failmail@test.in"}) is None

    asyncio.run(_run())


def test_frontend_has_no_demo_quick_login_buttons():
    pages_dir = Path(__file__).resolve().parents[2] / "frontend" / "js" / "pages"
    for fname in ("ordering.js", "auth.js"):
        content = (pages_dir / fname).read_text(encoding="utf-8")
        assert "DEMO_ACCOUNTS" not in content
        assert "data-demo-email" not in content
        assert "TrailBite123!" not in content


def test_cleanup_demo_data_purges_demo_users_and_sample_orders_only(fake_db):
    from scripts.cleanup_demo_data import purge_demo_records

    db = fake_db["db"]
    demo_uid = ObjectId()
    demo_rest = ObjectId()
    db.users.docs.append({"_id": demo_uid, "email": "maya@trailbite.demo", "role": "customer"})
    db.restaurants.docs.append({"_id": demo_rest, "owner_id": demo_uid, "name": "Demo Kitchen"})
    db.menu_items.docs.append({"_id": ObjectId(), "restaurant_id": demo_rest, "name": "Demo Dish"})
    db.orders.docs.append({"_id": ObjectId(), "order_code": "TB-1001", "customer_id": demo_uid})

    counts = asyncio.run(purge_demo_records(db))
    assert counts["users"] == 1
    assert counts["restaurants"] == 1
    assert counts["menu_items"] == 1
    assert counts["orders"] == 1
    # Real test users/restaurants remain intact
    assert asyncio.run(db.users.find_one({"email": "maya@test.in"})) is not None


def test_create_admin_script_validates_and_creates_verified_admin(fake_db):
    from scripts.create_admin import create_admin_account

    db = fake_db["db"]
    with pytest.raises(ValueError, match="at least 10"):
        asyncio.run(create_admin_account(db, "Owner", "owner@trailbite.in", "short"))

    admin_id = asyncio.run(create_admin_account(db, "Owner", "owner@trailbite.in", "SuperSecureAdmin#2026"))
    assert admin_id
    doc = asyncio.run(db.users.find_one({"email": "owner@trailbite.in"}))
    assert doc["role"] == "admin"
    assert doc["is_email_verified"] is True


def test_unauthenticated_visitors_blocked_from_app_apis(api_app):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            for path in (
                "/api/stats",
                "/api/restaurants",
                "/api/restaurants/ember-oak-burgers",
                "/api/search/autocomplete?q=ember",
                "/api/orders",
            ):
                res = await client.get(path)
                assert res.status_code == 401, f"Expected 401 for {path}, got {res.status_code}"

    asyncio.run(_run())


def test_password_reset_flow_and_single_use_token(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Unknown email still returns generic 200 without leaking existence
            unknown_resp = await client.post(
                "/api/auth/forgot-password",
                json={"email": "nobody@test.in"},
            )
            assert unknown_resp.status_code == 200
            assert len(api_app.state.sent_emails) == 0

            # Registered user receives 6-digit reset OTP
            forgot_resp = await client.post(
                "/api/auth/forgot-password",
                json={"email": "maya@test.in"},
            )
            assert forgot_resp.status_code == 200
            assert len(api_app.state.sent_emails) == 1
            reset_code = api_app.state.sent_emails[0]["code"]
            assert len(reset_code) == 6 and reset_code.isdigit()

            # Verify code step succeeds
            verify_step = await client.post(
                "/api/auth/verify-reset-code",
                json={"email": "maya@test.in", "code": reset_code},
            )
            assert verify_step.status_code == 200

            reset_resp = await client.post(
                "/api/auth/reset-password",
                json={"email": "maya@test.in", "code": reset_code, "new_password": "NewStrongPassword99!"},
            )
            assert reset_resp.status_code == 200

            # Code cannot be used twice
            reuse = await client.post(
                "/api/auth/reset-password",
                json={"email": "maya@test.in", "code": reset_code, "new_password": "AnotherPassword99!"},
            )
            assert reuse.status_code == 400

            # Old password fails, new password succeeds
            assert (await client.post(
                "/api/auth/login",
                json={"email": "maya@test.in", "password": "TrailBite123!"},
            )).status_code == 401
            assert (await client.post(
                "/api/auth/login",
                json={"email": "maya@test.in", "password": "NewStrongPassword99!"},
            )).status_code == 200

    asyncio.run(_run())


def test_login_rate_limit_blocks_after_5_failed_attempts(api_app):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            for _ in range(5):
                r = await client.post(
                    "/api/auth/login",
                    json={"email": "maya@test.in", "password": "wrong-password"},
                )
                assert r.status_code == 401
                assert r.json()["detail"] == "Incorrect email or password"

            # 6th attempt triggers 429 Too Many Requests with plain message & Retry-After header
            blocked = await client.post(
                "/api/auth/login",
                json={"email": "maya@test.in", "password": "TrailBite123!"},
            )
            assert blocked.status_code == 429
            assert blocked.json()["detail"] == "Too many attempts, try again in 5 minutes"
            assert "Retry-After" in blocked.headers

    asyncio.run(_run())


# ======================================================================
# TESTS
# ======================================================================
def test_order_flow_hashmap_sync_role_guards_and_atomic_driver_claim(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            maya_tok = await _login(client, "maya@test.in")
            rohan_tok = await _login(client, "rohan@test.in")
            chef1_tok = await _login(client, "chef1@test.in")
            chef2_tok = await _login(client, "chef2@test.in")
            d1_tok = await _login(client, "driver1@test.in")
            d2_tok = await _login(client, "driver2@test.in")

            # 1. Customer places order -> authoritative INR price (2 * 349 + 39 = 737) + HashMap synced
            create_resp = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 2}],
                    "delivery_address": {
                        "text": "12th Main Indiranagar, Bengaluru",
                        "lat": 12.9719,
                        "lng": 77.6412,
                    },
                },
            )
            assert create_resp.status_code == 201
            order = create_resp.json()["order"]
            order_id = order["id"]
            assert order["subtotal"] == 698.0
            assert order["platform_fee"] == 8.0
            assert order["gst"] == 34.9
            assert order["total"] == 770.9
            assert order["currency"] == "INR"
            assert order["status"] == "Placed"
            assert runtime.active_orders.get(order_id)["status"] == "Placed"

            # 2. Ownership check: another customer (Rohan) or unrelated restaurant (Chef 2) gets 403
            assert (await client.get(f"/api/orders/{order_id}", headers=_auth(rohan_tok))).status_code == 403
            assert (await client.patch(
                f"/api/orders/{order_id}/status",
                headers=_auth(chef2_tok),
                json={"status": "Accepted"},
            )).status_code == 403

            # 3. Restaurant 1 moves Placed -> Accepted -> Preparing, syncing HashMap each time
            assert (await client.patch(
                f"/api/orders/{order_id}/status",
                headers=_auth(chef1_tok),
                json={"status": "Accepted"},
            )).status_code == 200
            assert runtime.active_orders.get(order_id)["status"] == "Accepted"

            assert (await client.patch(
                f"/api/orders/{order_id}/status",
                headers=_auth(chef1_tok),
                json={"status": "Preparing"},
            )).status_code == 200
            assert runtime.active_orders.get(order_id)["status"] == "Preparing"

            # 4. Cancellation blocked once Preparing starts
            cancel_resp = await client.post(
                f"/api/orders/{order_id}/cancel",
                headers=_auth(maya_tok),
                json={"reason": "Changed mind"},
            )
            assert cancel_resp.status_code == 400
            assert "before Preparing" in cancel_resp.json()["detail"]

            # 5. Restaurant CANNOT mark Picked Up
            bad_rest_resp = await client.patch(
                f"/api/orders/{order_id}/status",
                headers=_auth(chef1_tok),
                json={"status": "Picked Up"},
            )
            assert bad_rest_resp.status_code == 400

            # 6. Atomic race: two drivers attempt to accept the same order simultaneously
            r_d1, r_d2 = await asyncio.gather(
                client.post(f"/api/driver/orders/{order_id}/accept", headers=_auth(d1_tok)),
                client.post(f"/api/driver/orders/{order_id}/accept", headers=_auth(d2_tok)),
            )
            statuses = sorted([r_d1.status_code, r_d2.status_code])
            assert statuses == [200, 409]
            winner_tok = d1_tok if r_d1.status_code == 200 else d2_tok
            loser_tok = d2_tok if r_d1.status_code == 200 else d1_tok

            # 7. Losing driver gets 403 trying to update the claimed order
            assert (await client.patch(
                f"/api/orders/{order_id}/status",
                headers=_auth(loser_tok),
                json={"status": "Picked Up"},
            )).status_code == 403

            # 8. Winning driver completes Picked Up -> Out for Delivery -> Delivered
            for next_state in ("Picked Up", "Out for Delivery", "Delivered"):
                res = await client.patch(
                    f"/api/orders/{order_id}/status",
                    headers=_auth(winner_tok),
                    json={"status": next_state},
                )
                assert res.status_code == 200
                assert res.json()["order"]["status"] == next_state

            # Terminal Delivered order is removed from active HashMap
            assert runtime.active_orders.get(order_id) is None

    asyncio.run(_run())


def test_cancellation_allowed_before_preparing_and_removed_from_hashmap(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            maya_tok = await _login(client, "maya@test.in")
            create_resp = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "delivery_address": {"text": "Indiranagar", "lat": 12.9719, "lng": 77.6412},
                },
            )
            order_id = create_resp.json()["order"]["id"]
            assert order_id in runtime.active_orders

            cancel_resp = await client.post(
                f"/api/orders/{order_id}/cancel",
                headers=_auth(maya_tok),
                json={"reason": "Ordered wrong item"},
            )
            assert cancel_resp.status_code == 200
            assert cancel_resp.json()["order"]["status"] == "Cancelled"
            assert order_id not in runtime.active_orders

    asyncio.run(_run())


def test_server_restart_rebuilds_active_order_hashmap_from_mongodb(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            maya_tok = await _login(client, "maya@test.in")
            # Create two orders; cancel one, leave one active
            r1 = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "delivery_address": {"text": "Indiranagar", "lat": 12.9719, "lng": 77.6412},
                },
            )
            r2 = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "delivery_address": {"text": "Domlur", "lat": 12.9610, "lng": 77.6387},
                },
            )
            active_id = r1.json()["order"]["id"]
            cancelled_id = r2.json()["order"]["id"]
            await client.post(
                f"/api/orders/{cancelled_id}/cancel",
                headers=_auth(maya_tok),
                json={"reason": "Cancel before restart"},
            )

        # Simulate server restart: wipe in-memory HashMap and rebuild from MongoDB
        runtime.active_orders.clear()
        assert len(runtime.active_orders) == 0

        counts = await rebuild_runtime_state(fake_db["db"])
        assert counts["active_orders"] == 1
        assert active_id in runtime.active_orders
        assert cancelled_id not in runtime.active_orders

    asyncio.run(_run())


def test_admin_override_writes_audit_log_and_gps_throttle_limits_10s(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            maya_tok = await _login(client, "maya@test.in")
            admin_tok = await _login(client, "admin@test.in")
            d1_tok = await _login(client, "driver1@test.in")

            create_resp = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "delivery_address": {"text": "Indiranagar", "lat": 12.9719, "lng": 77.6412},
                },
            )
            order_id = create_resp.json()["order"]["id"]

            # Two rapid GPS updates within <10s only write 1 history record
            gps1 = await client.post(
                "/api/driver/location",
                headers=_auth(d1_tok),
                json={"lat": 12.9750, "lng": 77.6400, "speed_kmh": 25.0, "heading": 180.0},
            )
            gps2 = await client.post(
                "/api/driver/location",
                headers=_auth(d1_tok),
                json={"lat": 12.9745, "lng": 77.6402, "speed_kmh": 25.0, "heading": 180.0},
            )
            assert gps1.json()["saved_to_history"] is True
            assert gps2.json()["saved_to_history"] is False
            assert len(fake_db["db"].driver_location_history.docs) == 1

            # Admin override records who, when, old_status, new_status, and reason
            ov_resp = await client.post(
                f"/api/admin/orders/{order_id}/override",
                headers=_auth(admin_tok),
                json={"new_status": "Cancelled", "reason": "Customer requested emergency cancellation"},
            )
            assert ov_resp.status_code == 200
            audit = ov_resp.json()["audit_log"]
            assert audit["admin_email"] == "admin@test.in"
            assert audit["old_status"] == "Placed"
            assert audit["new_status"] == "Cancelled"
            assert audit["reason"] == "Customer requested emergency cancellation"
            assert "created_at" in audit
            assert order_id not in runtime.active_orders

    asyncio.run(_run())


async def _run_asgi_websocket(app, path: str, query_string: str, incoming_messages: list[dict]) -> list[dict]:
    """Drive FastAPI's ASGI WebSocket handler directly in tests without TestClient version issues."""
    sent_events: list[dict] = []
    queue: asyncio.Queue = asyncio.Queue()
    for msg in incoming_messages:
        await queue.put(msg)

    async def receive():
        return await queue.get()

    async def send(event: dict):
        sent_events.append(event)
        # Once initial snapshot arrives, simulate client disconnect cleanly
        if event["type"] == "websocket.send":
            await queue.put({"type": "websocket.disconnect", "code": 1000})

    scope = {
        "type": "websocket",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "scheme": "ws",
        "path": path,
        "raw_path": path.encode("utf-8"),
        "query_string": query_string.encode("utf-8"),
        "headers": [],
        "client": ("127.0.0.1", 50000),
        "server": ("testserver", 80),
        "subprotocols": [],
    }
    await app(scope, receive, send)
    return sent_events


def test_websocket_enforces_order_ownership(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            maya_tok = await _login(client, "maya@test.in")
            rohan_tok = await _login(client, "rohan@test.in")

            order_id = (await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "delivery_address": {"text": "Indiranagar", "lat": 12.9719, "lng": 77.6412},
                },
            )).json()["order"]["id"]

        # Unauthorized customer Rohan is rejected over WebSocket with close code 4403
        rohan_events = await _run_asgi_websocket(
            api_app,
            f"/ws/orders/{order_id}",
            f"token={rohan_tok}",
            [{"type": "websocket.connect"}],
        )
        assert rohan_events[0]["type"] == "websocket.close"
        assert rohan_events[0]["code"] == 4403

        # Owner Maya is accepted and receives initial snapshot
        maya_events = await _run_asgi_websocket(
            api_app,
            f"/ws/orders/{order_id}",
            f"token={maya_tok}",
            [{"type": "websocket.connect"}],
        )
        assert maya_events[0]["type"] == "websocket.accept"
        snapshot = json.loads(maya_events[1]["text"])
        assert snapshot["event"] == "snapshot"
        assert snapshot["data"]["order"]["id"] == order_id

    asyncio.run(_run())


def test_seed_catalogue_generates_30_restaurants_and_highlights(api_app, fake_db):
    from scripts.seed_catalogue import seed_catalogue

    async def _run():
        db = fake_db["db"]
        users_before = len(db.users.docs)
        counts = await seed_catalogue(db)
        assert counts["restaurants"] == 30
        assert 600 <= counts["dishes"] <= 1200
        assert counts["offers"] == 8
        assert counts["collections"] == 12
        # Never touches real users or real restaurants
        assert len(db.users.docs) == users_before
        assert await db.restaurants.count_documents({}) >= 30

        await rebuild_runtime_state(db)
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            tok = await _login(client, "maya@test.in")

            paged = (await client.get("/api/restaurants?page=1&limit=12&sort=rating", headers=_auth(tok))).json()
            assert len(paged["restaurants"]) == 12
            assert paged["has_more"] is True
            assert paged["total"] >= 30

            filtered = (await client.get("/api/restaurants?veg_only=true&min_rating=4.5", headers=_auth(tok))).json()
            assert len(filtered["restaurants"]) > 0
            assert all(r["veg_only"] is True and r["rating"] >= 4.5 for r in filtered["restaurants"])

            hl = (await client.get("/api/catalogue/highlights", headers=_auth(tok))).json()
            assert len(hl["offers"]) == 8
            assert len(hl["collections"]) == 12
            assert len(hl["cuisines"]) >= 12
            assert len(hl["trending_dishes"]) > 0

            search = (await client.get("/api/search/autocomplete?q=bir", headers=_auth(tok))).json()
            assert "grouped" in search
            assert len(search["grouped"]["dishes"]) > 0 or len(search["grouped"]["cuisines"]) > 0

    asyncio.run(_run())


def test_address_book_crud_validation_ownership_and_snapshot_privacy(api_app, fake_db):
    async def _run():
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            maya_tok = await _login(client, "maya@test.in")
            rohan_tok = await _login(client, "rohan@test.in")
            chef_tok = await _login(client, "chef1@test.in")
            driver_tok = await _login(client, "driver1@test.in")
            admin_tok = await _login(client, "admin@test.in")

            # 1. Invalid phone / pincode / out-of-zone lat-lng rejected
            bad_phone = await client.post(
                "/api/addresses",
                headers=_auth(maya_tok),
                json={
                    "label": "Home",
                    "receiver_name": "Maya Nair",
                    "receiver_phone": "12345",
                    "flat_house_no": "402",
                    "street_building": "100 Feet Road",
                    "area": "Indiranagar",
                    "pincode": "560038",
                    "lat": 12.9784,
                    "lng": 77.6408,
                },
            )
            assert bad_phone.status_code == 422

            bad_pin = await client.post(
                "/api/addresses",
                headers=_auth(maya_tok),
                json={
                    "label": "Home",
                    "receiver_name": "Maya Nair",
                    "receiver_phone": "9845011223",
                    "flat_house_no": "402",
                    "street_building": "100 Feet Road",
                    "area": "Indiranagar",
                    "pincode": "000123",
                    "lat": 12.9784,
                    "lng": 77.6408,
                },
            )
            assert bad_pin.status_code == 422

            out_zone = await client.post(
                "/api/addresses",
                headers=_auth(maya_tok),
                json={
                    "label": "Home",
                    "receiver_name": "Maya Nair",
                    "receiver_phone": "9845011223",
                    "flat_house_no": "402",
                    "street_building": "Electronic City Phase 1",
                    "area": "Electronic City",
                    "pincode": "560100",
                    "lat": 12.8452,
                    "lng": 77.6602,
                },
            )
            assert out_zone.status_code == 400
            assert "don't deliver here yet" in out_zone.json()["detail"].lower()

            # 2. Add two valid addresses (first automatically becomes default)
            a1 = await client.post(
                "/api/addresses",
                headers=_auth(maya_tok),
                json={
                    "label": "Home",
                    "receiver_name": "Maya Nair",
                    "receiver_phone": "+91 98450 11223",
                    "flat_house_no": "Flat 402",
                    "street_building": "Palm Grove Residency, 12th Main",
                    "area": "Indiranagar",
                    "landmark": "Near Metro Pillar 54",
                    "city": "Bengaluru",
                    "pincode": "560038",
                    "instructions": "Ring bell once",
                    "lat": 12.9756,
                    "lng": 77.6382,
                },
            )
            assert a1.status_code == 201
            addr1 = a1.json()["address"]
            assert addr1["is_default"] is True
            assert addr1["receiver_phone"] == "9845011223"
            assert addr1["snapped_node_id"]

            a2 = await client.post(
                "/api/addresses",
                headers=_auth(maya_tok),
                json={
                    "label": "Work",
                    "receiver_name": "Maya Desk",
                    "receiver_phone": "9845099887",
                    "flat_house_no": "Level 3",
                    "street_building": "Koramangala 4th Block",
                    "area": "Koramangala",
                    "city": "Bengaluru",
                    "pincode": "560034",
                    "lat": 12.9362,
                    "lng": 77.6248,
                    "is_default": False,
                },
            )
            assert a2.status_code == 201
            addr2 = a2.json()["address"]
            assert addr2["is_default"] is False

            # Deleting default without replacement fails until a replacement is provided
            del_fail = await client.delete(f"/api/addresses/{addr1['id']}", headers=_auth(maya_tok))
            assert del_fail.status_code == 400

            # Set addr2 as default, edit addr1, then delete addr1 (addr2 remains default)
            set_def = await client.post(f"/api/addresses/{addr2['id']}/default", headers=_auth(maya_tok))
            assert set_def.status_code == 200
            assert set_def.json()["address"]["is_default"] is True

            # Ownership check: Rohan cannot read, edit, delete, or use Maya's address
            assert (await client.patch(
                f"/api/addresses/{addr1['id']}",
                headers=_auth(rohan_tok),
                json={"area": "Hacked"},
            )).status_code == 403
            assert (await client.delete(f"/api/addresses/{addr1['id']}", headers=_auth(rohan_tok))).status_code == 403
            assert (await client.post(
                "/api/orders",
                headers=_auth(rohan_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "address_id": addr1["id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                },
            )).status_code == 403

            # Distance & delivery fee quote check
            quote = await client.get(
                f"/api/addresses/quote?restaurant_id={fake_db['rest1_id']}&address_id={addr2['id']}",
                headers=_auth(maya_tok),
            )
            assert quote.status_code == 200
            q_data = quote.json()
            assert q_data["distance_km"] > 2.0
            assert q_data["delivery_fee"] >= 25.0

            # 3. Place order using addr1 snapshot
            order_res = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "address_id": addr1["id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "allergy_note": "No peanuts",
                    "leave_at_door": True,
                },
            )
            assert order_res.status_code == 201
            order = order_res.json()["order"]
            order_id = order["id"]
            assert order["delivery_address"]["flat_house_no"] == "Flat 402"
            assert order["delivery_address"]["receiver_phone"] == "9845011223"

            # Edit addr1 and delete it -> past order snapshot MUST stay intact
            edit_res = await client.patch(
                f"/api/addresses/{addr1['id']}",
                headers=_auth(maya_tok),
                json={"flat_house_no": "999 Changed", "receiver_phone": "9999988888"},
            )
            assert edit_res.status_code == 200
            del_a1 = await client.delete(f"/api/addresses/{addr1['id']}", headers=_auth(maya_tok))
            assert del_a1.status_code == 200
            fetched = (await client.get(f"/api/orders/{order_id}", headers=_auth(maya_tok))).json()["order"]
            assert fetched["delivery_address"]["flat_house_no"] == "Flat 402"
            assert fetched["delivery_address"]["receiver_phone"] == "9845011223"

            # Privacy checks:
            # Restaurant sees area only (no street / receiver_phone)
            chef_order = (await client.get(f"/api/orders/{order_id}", headers=_auth(chef_tok))).json()["order"]
            assert chef_order["delivery_address"]["area"] == "Indiranagar"
            assert chef_order["delivery_address"].get("privacy_masked") is True
            assert chef_order["delivery_address"].get("flat_house_no", "") == ""

            # Unassigned driver on available-orders sees masked address
            await client.patch(f"/api/orders/{order_id}/status", headers=_auth(chef_tok), json={"status": "Accepted"})
            avail = (await client.get("/api/driver/available-orders", headers=_auth(driver_tok))).json()["orders"]
            avail_match = next(o for o in avail if o["id"] == order_id)
            assert avail_match["delivery_address"].get("privacy_masked") is True

            # Assigned active driver sees full address + phone + landmark
            await client.post(f"/api/driver/orders/{order_id}/accept", headers=_auth(driver_tok))
            active_driver_view = (await client.get(f"/api/orders/{order_id}", headers=_auth(driver_tok))).json()["order"]
            assert active_driver_view["delivery_address"].get("privacy_masked") is not True
            assert active_driver_view["delivery_address"]["receiver_phone"] == "9845011223"
            assert active_driver_view["delivery_address"]["landmark"] == "Near Metro Pillar 54"

            # Deliver order -> driver's post-delivery view is masked again
            await client.patch(f"/api/orders/{order_id}/status", headers=_auth(chef_tok), json={"status": "Preparing"})
            await client.patch(f"/api/orders/{order_id}/status", headers=_auth(driver_tok), json={"status": "Picked Up"})
            await client.patch(f"/api/orders/{order_id}/status", headers=_auth(driver_tok), json={"status": "Out for Delivery"})
            await client.patch(f"/api/orders/{order_id}/status", headers=_auth(driver_tok), json={"status": "Delivered"})
            post_driver_view = (await client.get(f"/api/orders/{order_id}", headers=_auth(driver_tok))).json()["order"]
            assert post_driver_view["delivery_address"].get("privacy_masked") is True
            assert post_driver_view["delivery_address"].get("receiver_phone", "") == ""

            # Admin sees masked by default, and dispute reveal writes audit log
            admin_default = (await client.get(f"/api/orders/{order_id}", headers=_auth(admin_tok))).json()["order"]
            assert admin_default["delivery_address"].get("privacy_masked") is True
            dispute = await client.post(
                f"/api/admin/orders/{order_id}/dispute-address",
                headers=_auth(admin_tok),
                json={"reason": "Customer requested delivery confirmation refund audit"},
            )
            assert dispute.status_code == 200
            assert dispute.json()["delivery_address"]["receiver_phone"] == "9845011223"
            audit_count = await fake_db["db"].admin_audit_logs.count_documents({"action": "admin_address_dispute_view"})
            assert audit_count == 1

            # 4. Enforce 10-address cap per user (currently Maya has 1 left: addr2)
            for idx in range(9):
                ok = await client.post(
                    "/api/addresses",
                    headers=_auth(maya_tok),
                    json={
                        "label": "Other",
                        "receiver_name": f"Maya {idx}",
                        "receiver_phone": "9845011223",
                        "flat_house_no": f"H-{idx}",
                        "street_building": "12th Main",
                        "area": "Indiranagar",
                        "pincode": "560038",
                        "lat": 12.9756,
                        "lng": 77.6382,
                    },
                )
                assert ok.status_code == 201
            over_cap = await client.post(
                "/api/addresses",
                headers=_auth(maya_tok),
                json={
                    "label": "Other",
                    "receiver_name": "Maya 11th",
                    "receiver_phone": "9845011223",
                    "flat_house_no": "H-11",
                    "street_building": "12th Main",
                    "area": "Indiranagar",
                    "pincode": "560038",
                    "lat": 12.9756,
                    "lng": 77.6382,
                },
            )
            assert over_cap.status_code == 400
            assert "10" in over_cap.json()["detail"]

    asyncio.run(_run())


def test_basket_price_sync_coupons_atomic_claim_cancel_restore_and_admin_crud(api_app, fake_db):
    async def _run():
        db = fake_db["db"]
        now = datetime.now(timezone.utc)
        rest_oid = ObjectId(fake_db["rest1_id"])
        item_oid = ObjectId(fake_db["item1_id"])

        # Add size and add-on options on menu item so multi-variant lines can be verified
        await db.menu_items.update_one(
            {"_id": item_oid},
            {
                "$set": {
                    "sizes": [{"label": "Large", "price_delta": 80.0}],
                    "addons": [{"name": "Extra Cheese", "price": 45.0}],
                }
            },
        )
        sold_out_id = ObjectId()
        await db.menu_items.insert_one({
            "_id": sold_out_id,
            "restaurant_id": rest_oid,
            "name": "Seasonal Truffle Fries",
            "price": 199.0,
            "currency": "INR",
            "is_available": False,
            "is_veg": True,
        })

        # Seed targeted coupons for rule verification
        await db.coupons.insert_many([
            {
                "code": "WELCOME50", "description": "50% off first order", "type": "percent",
                "value": 50.0, "max_discount": 100.0, "min_order": 149.0,
                "start_date": now - timedelta(days=1), "end_date": now + timedelta(days=30),
                "usage_limit": 500, "used_count": 0, "per_user_limit": 1,
                "first_order_only": True, "cuisine": "", "restaurant_id": None, "active": True,
            },
            {
                "code": "FLAT75", "description": "₹75 off above ₹399", "type": "flat",
                "value": 75.0, "max_discount": 75.0, "min_order": 399.0,
                "start_date": now - timedelta(days=1), "end_date": now + timedelta(days=30),
                "usage_limit": 500, "used_count": 0, "per_user_limit": 5,
                "first_order_only": False, "cuisine": "", "restaurant_id": None, "active": True,
            },
            {
                "code": "EXPIRED10", "description": "Expired promo", "type": "flat",
                "value": 50.0, "max_discount": 50.0, "min_order": 100.0,
                "start_date": now - timedelta(days=10), "end_date": now - timedelta(days=1),
                "usage_limit": 50, "used_count": 0, "per_user_limit": 1,
                "first_order_only": False, "cuisine": "", "restaurant_id": None, "active": True,
            },
            {
                "code": "LIMITED1", "description": "Only 1 slot left", "type": "flat",
                "value": 60.0, "max_discount": 60.0, "min_order": 100.0,
                "start_date": now - timedelta(days=1), "end_date": now + timedelta(days=30),
                "usage_limit": 1, "used_count": 0, "per_user_limit": 2,
                "first_order_only": False, "cuisine": "", "restaurant_id": None, "active": True,
            },
            {
                "code": "CURRYONLY", "description": "Curry kitchens only", "type": "flat",
                "value": 50.0, "max_discount": 50.0, "min_order": 100.0,
                "start_date": now - timedelta(days=1), "end_date": now + timedelta(days=30),
                "usage_limit": 50, "used_count": 0, "per_user_limit": 1,
                "first_order_only": False, "cuisine": "Spice & Curry", "restaurant_id": None, "active": True,
            },
            {
                "code": "ONCEONLY", "description": "Once per user", "type": "flat",
                "value": 40.0, "max_discount": 40.0, "min_order": 100.0,
                "start_date": now - timedelta(days=1), "end_date": now + timedelta(days=30),
                "usage_limit": 50, "used_count": 0, "per_user_limit": 1,
                "first_order_only": False, "cuisine": "", "restaurant_id": None, "active": True,
            },
        ])

        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            maya_tok = await _login(client, "maya@test.in")
            rohan_tok = await _login(client, "rohan@test.in")
            admin_tok = await _login(client, "admin@test.in")

            # 1. Basket refresh detects changed DB price + add-ons + unavailable item notice
            refresh = await client.post(
                "/api/basket/refresh",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [
                        {
                            "menu_item_id": fake_db["item1_id"],
                            "qty": 1,
                            "size_label": "Large",
                            "addons": ["Extra Cheese"],
                            "client_price": 120.0,
                        },
                        {
                            "menu_item_id": str(sold_out_id),
                            "qty": 1,
                            "client_price": 199.0,
                        },
                    ],
                },
            )
            assert refresh.status_code == 200
            r_data = refresh.json()
            assert r_data["items"][0]["price"] == 349.0 + 80.0 + 45.0
            assert any("price" in n.lower() for n in r_data["notices"])
            assert any("no longer available" in n.lower() for n in r_data["notices"])

            # Limits: >20 units per dish or >50 items rejected cleanly
            assert (await client.post(
                "/api/coupons/validate",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "code": "WELCOME50",
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 21}],
                },
            )).status_code == 422

            # 2. Coupon rules validation
            expired = (await client.post(
                "/api/coupons/validate",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "code": "EXPIRED10",
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                },
            )).json()
            assert expired["valid"] is False
            assert "expired" in expired["message"].lower()

            below_min = (await client.post(
                "/api/coupons/validate",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "code": "FLAT75",
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                },
            )).json()
            assert below_min["valid"] is False
            assert "more to unlock" in below_min["message"].lower()

            wrong_cuisine = (await client.post(
                "/api/coupons/validate",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "code": "CURRYONLY",
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                },
            )).json()
            assert wrong_cuisine["valid"] is False
            assert "spice & curry" in wrong_cuisine["message"].lower()

            # 3. Atomic last-use claim on LIMITED1 + cancel restores usage + first_order rule
            o1_res = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "coupon_code": "LIMITED1",
                    "client_total": 1.0,  # Tampered browser price ignored!
                    "delivery_address": {
                        "text": "12th Main Indiranagar, Bengaluru",
                        "lat": 12.9756,
                        "lng": 77.6382,
                    },
                },
            )
            assert o1_res.status_code == 201
            o1 = o1_res.json()["order"]
            assert o1["subtotal"] == 349.0
            assert o1["discount"] == 60.0
            assert o1["coupon_code"] == "LIMITED1"
            assert o1["total"] > 300.0  # Tampered ₹1 total was ignored

            # Second customer tries LIMITED1 while 1/1 is used -> rejected!
            o2_fail = await client.post(
                "/api/orders",
                headers=_auth(rohan_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "coupon_code": "LIMITED1",
                    "delivery_address": {
                        "text": "12th Main Indiranagar, Bengaluru",
                        "lat": 12.9756,
                        "lng": 77.6382,
                    },
                },
            )
            assert o2_fail.status_code == 400
            assert "limit" in o2_fail.json()["detail"].lower()

            # Maya still placed an order, so WELCOME50 (first_order_only) is rejected for Maya
            first_order_fail = (await client.post(
                "/api/coupons/validate",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "code": "WELCOME50",
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                },
            )).json()
            assert first_order_fail["valid"] is False
            assert "first order" in first_order_fail["message"].lower()

            # Cancel Maya's order before Preparing -> LIMITED1 use is restored, so Rohan can now claim it
            cancel_res = await client.post(
                f"/api/orders/{o1['id']}/cancel",
                headers=_auth(maya_tok),
                json={"reason": "Changed mind"},
            )
            assert cancel_res.status_code == 200
            restored_coupon = await db.coupons.find_one({"code": "LIMITED1"})
            assert restored_coupon["used_count"] == 0

            o2_ok = await client.post(
                "/api/orders",
                headers=_auth(rohan_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "coupon_code": "LIMITED1",
                    "delivery_address": {
                        "text": "12th Main Indiranagar, Bengaluru",
                        "lat": 12.9756,
                        "lng": 77.6382,
                    },
                },
            )
            assert o2_ok.status_code == 201

            # Per-user limit check on ONCEONLY (per_user_limit=1)
            once_ok = await client.post(
                "/api/orders",
                headers=_auth(rohan_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "coupon_code": "ONCEONLY",
                    "delivery_address": {
                        "text": "12th Main Indiranagar, Bengaluru",
                        "lat": 12.9756,
                        "lng": 77.6382,
                    },
                },
            )
            assert once_ok.status_code == 201
            once_second = (await client.post(
                "/api/coupons/validate",
                headers=_auth(rohan_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "code": "ONCEONLY",
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                },
            )).json()
            assert once_second["valid"] is False
            assert "your account" in once_second["message"].lower()

            # 4. Admin-only Coupon CRUD
            assert (await client.get("/api/admin/coupons", headers=_auth(maya_tok))).status_code == 403
            created_c = await client.post(
                "/api/admin/coupons",
                headers=_auth(admin_tok),
                json={
                    "code": "SAVE99",
                    "description": "₹99 flat admin test coupon",
                    "type": "flat",
                    "value": 99.0,
                    "max_discount": 99.0,
                    "min_order": 299.0,
                    "usage_limit": 100,
                    "per_user_limit": 1,
                    "active": True,
                },
            )
            assert created_c.status_code == 201
            cid = created_c.json()["coupon"]["id"]
            assert (await client.patch(
                f"/api/admin/coupons/{cid}",
                headers=_auth(admin_tok),
                json={"active": False},
            )).json()["coupon"]["active"] is False
            assert (await client.delete(f"/api/admin/coupons/{cid}", headers=_auth(admin_tok))).status_code == 200

    asyncio.run(_run())


def test_app_mode_live_hides_sample_data_and_disables_simulators(api_app, fake_db, monkeypatch):
    from scripts.seed_catalogue import seed_catalogue

    async def _run():
        db = fake_db["db"]
        await seed_catalogue(db)

        # Flip APP_MODE to "live" and rebuild search trie
        monkeypatch.setenv("APP_MODE", "live")
        get_settings.cache_clear()
        await rebuild_runtime_state(db)

        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. /api/health advertises live mode cleanly
            health = await client.get("/api/health")
            assert health.status_code == 200
            assert health.json()["app_mode"] == "live"
            assert health.json()["is_live"] is True
            assert health.json()["is_demo"] is False

            maya_tok = await _login(client, "maya@test.in")
            driver_tok = await _login(client, "driver1@test.in")

            # 2. Sample restaurants & coupons hidden in live mode; real non-sample ones stay visible
            rests = (await client.get("/api/restaurants", headers=_auth(maya_tok))).json()
            assert all(not r.get("is_seeded_catalogue") for r in rests["restaurants"])
            assert rests["total"] == 2  # Only the 2 real non-sample fixture kitchens

            # Accessing a sample restaurant slug in live mode returns 404
            sample_rest = await db.restaurants.find_one({"is_seeded_catalogue": True})
            assert sample_rest is not None
            assert (
                await client.get(f"/api/restaurants/{sample_rest['slug']}", headers=_auth(maya_tok))
            ).status_code == 404

            # Stats reflect only non-sample live docs
            stats = (await client.get("/api/stats", headers=_auth(maya_tok))).json()
            assert stats["app_mode"] == "live"
            assert stats["open_kitchens"] == 2

            # Highlights and coupons exclude sample data
            hl = (await client.get("/api/catalogue/highlights", headers=_auth(maya_tok))).json()
            assert hl["offers"] == []
            assert hl["collections"] == []
            coupons_avail = (await client.get("/api/coupons/available", headers=_auth(maya_tok))).json()
            assert coupons_avail["coupons"] == []

            # 3. Simulated checkout rejected with 503 Coming soon in live mode
            co_res = await client.post(
                "/api/orders",
                headers=_auth(maya_tok),
                json={
                    "restaurant_id": fake_db["rest1_id"],
                    "items": [{"menu_item_id": fake_db["item1_id"], "qty": 1}],
                    "delivery_address": {
                        "text": "12th Main Indiranagar, Bengaluru",
                        "lat": 12.9756,
                        "lng": 77.6382,
                    },
                },
            )
            assert co_res.status_code == 503
            assert "coming soon" in co_res.json()["detail"].lower()

            # 4. Simulated rider GPS blocked (403), while real rider GPS telemetry remains allowed
            sim_gps = await client.post(
                "/api/driver/location",
                headers=_auth(driver_tok),
                json={"lat": 12.9756, "lng": 77.6382, "is_simulated": True},
            )
            assert sim_gps.status_code == 403

            real_gps = await client.post(
                "/api/driver/location",
                headers=_auth(driver_tok),
                json={"lat": 12.9756, "lng": 77.6382, "is_simulated": False},
            )
            assert real_gps.status_code == 200

    asyncio.run(_run())


def test_frontend_esm_modules_and_preview_routes():
    """Every frontend ES module parses cleanly and core + preview routes serve HTTP 200."""
    import shutil
    import subprocess

    node_bin = shutil.which("node")
    if node_bin:
        repo_root = Path(__file__).resolve().parents[2]
        js_dir = repo_root / "frontend" / "js"
        script = (
            "const fs=require('fs'),path=require('path'),vm=require('vm');"
            f"const root={json.dumps(str(js_dir))};"
            "function walk(d){let r=[];for(const e of fs.readdirSync(d,{withFileTypes:true})){"
            "const p=path.join(d,e.name);if(e.isDirectory())r=r.concat(walk(p));"
            "else if(p.endsWith('.js'))r.push(p);}return r;}"
            "for(const f of walk(root)){new vm.SourceTextModule(fs.readFileSync(f,'utf8'));}"
        )
        proc = subprocess.run(
            [node_bin, "--experimental-vm-modules", "-e", script],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, f"ESM syntax error: {proc.stderr or proc.stdout}"

    async def _run():
        api_app = create_app()
        transport = httpx.ASGITransport(app=api_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            for route in (
                "/",
                "/style-guide",
                "/js/app.js",
                "/js/pages/styleGuide.js",
                "/css/theme.css",
                "/css/styles.css",
            ):
                res = await client.get(route)
                assert res.status_code == 200, f"{route} returned {res.status_code}"

            html_res = await client.get("/")
            assert 'data-theme="dark"' in html_res.text
            assert 'content="#2A1220"' in html_res.text
            assert 'localStorage.removeItem("trailbite_theme")' in html_res.text
            assert "themeToggleBtn" not in html_res.text
            assert "prefers-color-scheme: light" not in html_res.text
            assert "/assets/brand/" not in html_res.text
            assert "favicon" not in html_res.text
            assert "og:image" not in html_res.text

            manifest_res = await client.get("/assets/manifest.webmanifest")
            assert manifest_res.status_code == 200
            manifest = manifest_res.json()
            assert manifest["background_color"].upper() == "#2A1220"
            assert manifest["theme_color"].upper() == "#2A1220"
            assert manifest["icons"] == []

            theme_res = await client.get("/css/theme.css")
            assert "color-scheme: dark;" in theme_res.text
            assert '[data-theme="light"]' not in theme_res.text
            assert '[data-contrast="high"]' in theme_res.text
            assert '[data-font-scale="large"]' in theme_res.text

            sg_res = await client.get("/js/pages/styleGuide.js")
            assert "sgPrefLight" not in sg_res.text
            assert "sgPrefSystem" not in sg_res.text
            assert "sgHighContrast" in sg_res.text
            assert "sgLargeFont" in sg_res.text
            assert "/assets/brand/" not in sg_res.text

            app_res = await client.get("/js/app.js")
            assert "/brand-preview" not in app_res.text

    asyncio.run(_run())


def test_production_env_hides_dev_preview_routes(monkeypatch):
    """When APP_ENV=production, /api/health sets is_dev=False and preview routes return 404."""
    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()
    try:
        async def _run():
            api_app = create_app()
            transport = httpx.ASGITransport(app=api_app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                health = await client.get("/api/health")
                assert health.status_code == 200
                assert health.json()["is_dev"] is False

                for dev_route in ("/style-guide", "/brand-preview", "/design-preview"):
                    res = await client.get(dev_route)
                    assert res.status_code == 404, f"{dev_route} should be hidden in production"

        asyncio.run(_run())
    finally:
        get_settings.cache_clear()


def test_smtp_port_2525_uses_starttls(monkeypatch):
    """SMTP delivery on port 2525 connects via smtplib.SMTP and enables STARTTLS."""
    from app.services import email_service

    events = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=10):
            events.append(("connect", host, port))

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def starttls(self):
            events.append(("starttls",))

        def login(self, username, password):
            events.append(("login", username, bool(password)))

        def send_message(self, msg):
            events.append(("send", msg["To"], msg["From"]))

    monkeypatch.setenv("SMTP_HOST", "smtp-relay.example.com")
    monkeypatch.setenv("SMTP_PORT", "2525")
    monkeypatch.setenv("SMTP_USERNAME", "relay-user")
    monkeypatch.setenv("SMTP_PASSWORD", "relay-secret-placeholder")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "no-reply@trailbite.in")
    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)
    get_settings.cache_clear()
    try:
        asyncio.run(
            email_service.send_verification_otp_email(
                "maya@test.in", "Maya", "123456"
            )
        )
    finally:
        get_settings.cache_clear()

    assert events[0] == ("connect", "smtp-relay.example.com", 2525)
    assert ("starttls",) in events
    assert ("login", "relay-user", True) in events
    assert ("send", "maya@test.in", "no-reply@trailbite.in") in events

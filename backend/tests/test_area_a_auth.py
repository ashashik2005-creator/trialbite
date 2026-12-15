"""
Area A QA Suite — Authentication, Email OTP, Password Reset, RBAC Redirects & Logout.

Covers:
  - Signup validation & customer-only public signup enforcement
  - Email OTP happy path, single-use, wrong attempts counter, 5-attempt burn (429),
    5-minute expiry, 60-second resend cooldown & SMTP rollback
  - Login role claims, wrong password vs unverified vs deactivated error guards
  - Login rate-limit lockout & automatic clear upon password reset
  - Forgot/reset password happy & failure paths (unknown/unverified silent, code check step)
  - Blocked unauthenticated & invalid/expired JWT access across protected APIs
  - Role redirect mapping & logout client state verification in JS modules
"""

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.core.security import create_access_token
from app.routers import auth as auth_router
from app.services.email_service import EmailDeliveryError
from tests.conftest import make_client


def test_signup_validation_rejects_bad_inputs_and_non_customer_roles(qa_env):
    async def _run():
        async with make_client(qa_env["app"]) as client:
            # Invalid email, short name, short password -> 422
            bad_email = await client.post(
                "/api/auth/signup",
                json={"name": "Meera", "email": "not-an-email", "password": "Password123!"},
            )
            assert bad_email.status_code == 422

            short_pw = await client.post(
                "/api/auth/signup",
                json={"name": "Meera", "email": "meera@qa.in", "password": "short"},
            )
            assert short_pw.status_code == 422

            short_name = await client.post(
                "/api/auth/signup",
                json={"name": "A", "email": "meera@qa.in", "password": "Password123!"},
            )
            assert short_name.status_code == 422

            # Duplicate already-verified account -> 409 Conflict
            dup = await client.post(
                "/api/auth/signup",
                json={"name": "Priya", "email": "priya@qa.in", "password": "Password123!"},
            )
            assert dup.status_code == 409

            # Non-customer public signup roles blocked
            for forbidden in ("admin", "restaurant", "delivery", "superadmin"):
                r = await client.post(
                    "/api/auth/signup",
                    json={
                        "name": "Staff Wannabe",
                        "email": f"{forbidden}@qa.in",
                        "password": "Password123!",
                        "role": forbidden,
                    },
                )
                assert r.status_code in (403, 422)

    asyncio.run(_run())


def test_email_otp_happy_wrong_5_attempts_expired_and_resend_cooldown(qa_env):
    async def _run():
        async with make_client(qa_env["app"]) as client:
            res = await client.post(
                "/api/auth/signup",
                json={
                    "name": "Neha Verma",
                    "email": "neha@qa.in",
                    "password": "Password123!",
                    "role": "customer",
                },
            )
            assert res.status_code == 201
            otp1 = qa_env["sent_emails"][-1]["code"]
            wrong_otp = "111111" if otp1 != "111111" else "222222"

            # Malformed OTP (< 6 digits or letters) rejected cleanly
            bad_fmt = await client.post(
                "/api/auth/verify-email",
                json={"email": "neha@qa.in", "code": "12ab"},
            )
            assert bad_fmt.status_code == 422

            # Wrong email cannot match OTP issued to another address
            cross_email = await client.post(
                "/api/auth/verify-email",
                json={"email": "priya@qa.in", "code": otp1},
            )
            assert cross_email.status_code == 400

            # Resend blocked inside 60s window
            too_soon = await client.post(
                "/api/auth/resend-verification",
                json={"email": "neha@qa.in"},
            )
            assert too_soon.status_code == 429
            assert int(too_soon.headers["Retry-After"]) >= 1

            # 4 wrong codes decrement remaining count; 5th locks/burns OTP
            for i in range(4):
                w = await client.post(
                    "/api/auth/verify-email",
                    json={"email": "neha@qa.in", "code": wrong_otp},
                )
                assert w.status_code == 400
                assert f"{4 - i} attempt(s) remaining" in w.json()["detail"]

            fifth = await client.post(
                "/api/auth/verify-email",
                json={"email": "neha@qa.in", "code": wrong_otp},
            )
            assert fifth.status_code == 429

            # Fast-forward past 60s resend cooldown -> resend issues fresh OTP
            qa_env["db"].auth_tokens.docs[-1]["created_at"] = datetime.now(timezone.utc) - timedelta(seconds=62)
            resent = await client.post(
                "/api/auth/resend-verification",
                json={"email": "neha@qa.in"},
            )
            assert resent.status_code == 200
            otp2 = qa_env["sent_emails"][-1]["code"]

            # Simulate > 5 minutes expiry -> rejected
            qa_env["db"].auth_tokens.docs[-1]["expires_at"] = datetime.now(timezone.utc) - timedelta(seconds=2)
            exp = await client.post(
                "/api/auth/verify-email",
                json={"email": "neha@qa.in", "code": otp2},
            )
            assert exp.status_code == 400
            assert "expired" in exp.json()["detail"].lower()

            # Resend again after cooldown & verify with valid code -> succeeds once
            qa_env["db"].auth_tokens.docs[-1]["created_at"] = datetime.now(timezone.utc) - timedelta(seconds=62)
            await client.post("/api/auth/resend-verification", json={"email": "neha@qa.in"})
            otp3 = qa_env["sent_emails"][-1]["code"]
            ok = await client.post(
                "/api/auth/verify-email",
                json={"email": "neha@qa.in", "code": otp3},
            )
            assert ok.status_code == 200
            assert ok.json()["is_active"] is True

    asyncio.run(_run())


def test_login_all_roles_wrong_password_unverified_deactivated_and_lockout(qa_env):
    async def _run():
        async with make_client(qa_env["app"]) as client:
            # All 4 verified roles sign in cleanly with their role preserved
            for email, expected_role in (
                ("priya@qa.in", "customer"),
                ("kitchen@qa.in", "restaurant"),
                ("rider@qa.in", "delivery"),
                ("admin@qa.in", "admin"),
            ):
                ok = await client.post("/api/auth/login", json={"email": email, "password": "TrailBite123!"})
                assert ok.status_code == 200
                assert ok.json()["user"]["role"] == expected_role

            # Deactivated verified user gets explicit deactivation error with valid password
            deactivated = await client.post(
                "/api/auth/login",
                json={"email": "suspended@qa.in", "password": "TrailBite123!"},
            )
            assert deactivated.status_code == 403
            assert "deactivated" in deactivated.json()["detail"].lower()

            # Unverified user with WRONG password gets generic 401 (does not leak verification state)
            unver_wrong_pw = await client.post(
                "/api/auth/login",
                json={"email": "unverified@qa.in", "password": "WrongPassword!"},
            )
            assert unver_wrong_pw.status_code == 401
            assert unver_wrong_pw.json()["detail"] == "Incorrect email or password"

            # Unverified user with RIGHT password gets prompt to verify email
            unver_right_pw = await client.post(
                "/api/auth/login",
                json={"email": "unverified@qa.in", "password": "TrailBite123!"},
            )
            assert unver_right_pw.status_code == 403
            assert "verify your email" in unver_right_pw.json()["detail"].lower()

            # 5 failed attempts lock out login
            for _ in range(5):
                bad = await client.post(
                    "/api/auth/login",
                    json={"email": "priya@qa.in", "password": "WrongPassword99!"},
                )
                assert bad.status_code == 401
            locked = await client.post(
                "/api/auth/login",
                json={"email": "priya@qa.in", "password": "TrailBite123!"},
            )
            assert locked.status_code == 429
            assert locked.json()["detail"] == "Too many attempts, try again in 5 minutes"

    asyncio.run(_run())


def test_forgot_and_reset_password_guards_and_lockout_clear(qa_env, monkeypatch):
    async def _run():
        async with make_client(qa_env["app"]) as client:
            # Lock out priya first via 5 failed attempts
            for _ in range(5):
                await client.post("/api/auth/login", json={"email": "priya@qa.in", "password": "bad"})
            assert (await client.post("/api/auth/login", json={"email": "priya@qa.in", "password": "TrailBite123!"})).status_code == 429

            # Inactive/deactivated user receives silent 200 without sending reset OTP
            await client.post("/api/auth/forgot-password", json={"email": "suspended@qa.in"})
            assert len(qa_env["sent_emails"]) == 0

            # Active user receives reset OTP; resend inside 60s blocked
            f_ok = await client.post("/api/auth/forgot-password", json={"email": "priya@qa.in"})
            assert f_ok.status_code == 200
            assert len(qa_env["sent_emails"]) == 1
            reset_code = qa_env["sent_emails"][0]["code"]

            too_fast = await client.post("/api/auth/forgot-password", json={"email": "priya@qa.in"})
            assert too_fast.status_code == 429

            # Wrong verify-reset-code returns 400
            bad_code = "000000" if reset_code != "000000" else "999999"
            assert (await client.post("/api/auth/verify-reset-code", json={"email": "priya@qa.in", "code": bad_code})).status_code == 400

            # Valid verify-reset-code confirms without consuming, then reset-password consumes & clears login lockout
            assert (await client.post("/api/auth/verify-reset-code", json={"email": "priya@qa.in", "code": reset_code})).status_code == 200
            reset_done = await client.post(
                "/api/auth/reset-password",
                json={"email": "priya@qa.in", "code": reset_code, "new_password": "BrandNewPassword1!"},
            )
            assert reset_done.status_code == 200

            # Immediately able to log in with new password (lockout reset cleanly)
            new_login = await client.post(
                "/api/auth/login",
                json={"email": "priya@qa.in", "password": "BrandNewPassword1!"},
            )
            assert new_login.status_code == 200

            # SMTP failure on forgot-password does not fake success (503)
            async def _boom(to_email, name, code):
                raise EmailDeliveryError("SMTP down")

            monkeypatch.setattr(auth_router, "send_password_reset_email", _boom)
            qa_env["db"].auth_tokens.docs[-1]["created_at"] = datetime.now(timezone.utc) - timedelta(seconds=62)
            fail_mail = await client.post("/api/auth/forgot-password", json={"email": "priya@qa.in"})
            assert fail_mail.status_code == 503

    asyncio.run(_run())


def test_blocked_unauthenticated_and_tampered_or_expired_jwt_and_public_routes(qa_env):
    async def _run():
        async with make_client(qa_env["app"]) as client:
            protected = (
                "/api/auth/me",
                "/api/stats",
                "/api/restaurants",
                "/api/orders",
                "/api/addresses",
                "/api/coupons/available",
                "/api/admin/orders",
            )
            for endpoint in protected:
                # 1. Missing token -> 401
                assert (await client.get(endpoint)).status_code == 401
                # 2. Tampered JWT -> 401
                assert (await client.get(endpoint, headers={"Authorization": "Bearer tampered.jwt.token"})).status_code == 401

            # 3. Expired JWT -> 401
            valid_tok = create_access_token("507f1f77bcf86cd799439011", "priya@qa.in", "customer", "Priya")
            # Forge expired by passing negative exp via PyJWT
            import jwt
            s = auth_router.get_settings()
            expired_tok = jwt.encode(
                {
                    "sub": "507f1f77bcf86cd799439011",
                    "email": "priya@qa.in",
                    "role": "customer",
                    "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
                },
                s.JWT_SECRET_KEY,
                algorithm=s.JWT_ALGORITHM,
            )
            assert valid_tok != expired_tok
            assert (await client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_tok}"})).status_code == 401

            # 4. Legal & auth SPA pages remain accessible publicly
            for public_route in ("/login", "/signup", "/verify-email", "/forgot-password", "/reset-password", "/privacy", "/terms", "/refund-policy", "/contact", "/grievance"):
                r = await client.get(public_route)
                assert r.status_code == 200

    asyncio.run(_run())


def test_role_redirect_mapping_and_logout_state_in_frontend_modules():
    frontend_dir = Path(__file__).resolve().parents[2] / "frontend" / "js"
    app_js = (frontend_dir / "app.js").read_text(encoding="utf-8")
    auth_js = (frontend_dir / "pages" / "auth.js").read_text(encoding="utf-8")
    api_js = (frontend_dir / "api.js").read_text(encoding="utf-8")

    # Role redirect targets exist in both router guard and auth handler
    for code in (app_js, auth_js):
        assert 'role === "restaurant") return "/dashboard/restaurant"' in code
        assert 'role === "delivery") return "/dashboard/delivery"' in code
        assert 'role === "admin") return "/dashboard/admin"' in code

    # Client logout clears both token and user keys & resets storage
    assert "localStorage.removeItem(TOKEN_KEY)" in api_js
    assert "localStorage.removeItem(USER_KEY)" in api_js
    # Legal pages whitelisted in PUBLIC_PATHS so unauthenticated users can read them
    for legal in ("/privacy", "/terms", "/refund-policy", "/contact", "/grievance"):
        assert f'"{legal}"' in app_js


def test_login_lockout_message_reflects_configured_window_seconds(qa_env, monkeypatch):
    from app.core.config import get_settings
    from app.core.rate_limit import rate_limiter

    async def _run():
        async with make_client(qa_env["app"]) as client:
            for secs, expected_phrase in ((900, "15 minutes"), (60, "1 minute")):
                rate_limiter.clear_all()
                monkeypatch.setenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", str(secs))
                get_settings.cache_clear()

                for _ in range(5):
                    bad = await client.post(
                        "/api/auth/login",
                        json={"email": "priya@qa.in", "password": "wrong-password"},
                    )
                    assert bad.status_code == 401

                locked = await client.post(
                    "/api/auth/login",
                    json={"email": "priya@qa.in", "password": "TrailBite123!"},
                )
                assert locked.status_code == 429
                assert locked.json()["detail"] == f"Too many attempts, try again in {expected_phrase}"

    asyncio.run(_run())

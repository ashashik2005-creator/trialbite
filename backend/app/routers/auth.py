"""
Authentication endpoints:
- Public signup creates customer accounts only (never admin/staff)
- Unverified re-signup re-issues a fresh 6-digit OTP and sends to /verify-email
- 6-digit hashed OTPs (5-min expiry, 5 attempts, 60s resend) for both email verify & password reset
- Rate-limited login with plain-word error messages
"""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.core.config import get_settings
from app.core.rate_limit import get_client_ip, rate_limiter
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.db.mongodb import get_db
from app.models.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    SignupRequest,
    SignupResponse,
    TokenResponse,
    UserPublic,
    VerifyEmailRequest,
    VerifyResetCodeRequest,
)
from app.services.email_service import (
    EmailDeliveryError,
    send_password_reset_email,
    send_verification_otp_email,
)
from app.services.ownership import parse_object_id


router = APIRouter(prefix="/api/auth", tags=["Auth"])

OTP_TTL_MINUTES = 5
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 60


def _hash_otp(purpose: str, email: str, code: str) -> str:
    """Hash a 6-digit OTP bound to purpose + normalized email address."""
    return hashlib.sha256(f"{purpose}:{email}:{code}".encode("utf-8")).hexdigest()


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def _issue_otp(db, user_id, email: str, purpose: str) -> str:
    now = datetime.now(timezone.utc)
    raw_otp = f"{secrets.randbelow(1_000_000):06d}"
    await db.auth_tokens.update_many(
        {"user_id": user_id, "purpose": purpose, "used": False},
        {"$set": {"used": True}},
    )
    await db.auth_tokens.insert_one(
        {
            "user_id": user_id,
            "email": email,
            "purpose": purpose,
            "token_hash": _hash_otp(purpose, email, raw_otp),
            "attempts": 0,
            "max_attempts": OTP_MAX_ATTEMPTS,
            "used": False,
            "expires_at": now + timedelta(minutes=OTP_TTL_MINUTES),
            "created_at": now,
        }
    )
    return raw_otp


async def _validate_otp(db, email: str, code: str, purpose: str, consume: bool) -> dict:
    """Validate a 6-digit OTP, tracking wrong attempts (max 5) and 5-minute expiry."""
    token_doc = await db.auth_tokens.find_one(
        {
            "email": email,
            "purpose": purpose,
            "used": False,
        }
    )
    now = datetime.now(timezone.utc)
    if not token_doc or _as_utc(token_doc["expires_at"]) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This code has expired or is invalid. Please request a new code.",
        )

    attempts = int(token_doc.get("attempts", 0))
    max_attempts = int(token_doc.get("max_attempts", OTP_MAX_ATTEMPTS))
    if attempts >= max_attempts:
        await db.auth_tokens.update_one({"_id": token_doc["_id"]}, {"$set": {"used": True}})
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many wrong codes. Please request a new code.",
        )

    expected_hash = token_doc["token_hash"]
    provided_hash = _hash_otp(purpose, email, code.strip())
    if not hmac.compare_digest(expected_hash, provided_hash):
        new_attempts = attempts + 1
        remaining = max(0, max_attempts - new_attempts)
        updates = {"attempts": new_attempts}
        if remaining == 0:
            updates["used"] = True
        await db.auth_tokens.update_one({"_id": token_doc["_id"]}, {"$set": updates})

        if remaining == 0:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many wrong codes (0 attempts left). Please request a new code.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Incorrect code. {remaining} attempt(s) remaining.",
        )

    if consume:
        await db.auth_tokens.update_one({"_id": token_doc["_id"]}, {"$set": {"used": True}})
    return token_doc


@router.post("/signup", response_model=SignupResponse, status_code=status.HTTP_201_CREATED)
async def signup(body: SignupRequest, request: Request, db=Depends(get_db)):
    if body.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public signup creates customer accounts only.",
        )

    client_ip = get_client_ip(request)
    rate_limiter.record(f"signup:{client_ip}", max_attempts=15, window_seconds=900)

    email = body.email.strip().lower()
    now = datetime.now(timezone.utc)
    existing = await db.users.find_one({"email": email})

    if existing and existing.get("is_email_verified", False):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    if existing and not existing.get("is_email_verified", False):
        # Update unverified account details and redirect smoothly to OTP verification
        user_id = existing["_id"]
        updated_fields = {
            "name": body.name.strip(),
            "phone": body.phone.strip(),
            "password_hash": hash_password(body.password),
            "role": "customer",
            "is_active": False,
        }
        await db.users.update_one({"_id": user_id}, {"$set": updated_fields})

        # Respect 60s cooldown if an OTP was just sent; otherwise send a fresh code
        recent_docs = await db.auth_tokens.find(
            {"email": email, "purpose": "verify_email"}
        ).sort("created_at", -1).to_list(length=1)
        should_send = True
        if recent_docs:
            elapsed = (now - _as_utc(recent_docs[0]["created_at"])).total_seconds()
            if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
                should_send = False

        if should_send:
            raw_otp = await _issue_otp(db, user_id, email, "verify_email")
            try:
                await send_verification_otp_email(email, updated_fields["name"], raw_otp)
            except EmailDeliveryError as exc:
                await db.auth_tokens.update_many(
                    {"user_id": user_id, "purpose": "verify_email", "used": False},
                    {"$set": {"used": True}},
                )
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Could not send the code",
                ) from exc

        return SignupResponse(
            message="Enter the 6-digit verification code sent to your email.",
            requires_email_verification=True,
            user=UserPublic(
                id=str(user_id),
                name=updated_fields["name"],
                email=email,
                role="customer",
                phone=updated_fields["phone"],
                is_active=False,
                is_email_verified=False,
            ),
        )

    user_doc = {
        "name": body.name.strip(),
        "email": email,
        "role": "customer",
        "phone": body.phone.strip(),
        "password_hash": hash_password(body.password),
        "is_active": False,
        "is_email_verified": False,
        "created_at": now,
    }
    result = await db.users.insert_one(user_doc)
    user_id = result.inserted_id
    raw_otp = await _issue_otp(db, user_id, email, "verify_email")

    try:
        await send_verification_otp_email(email, user_doc["name"], raw_otp)
    except EmailDeliveryError as exc:
        # Never leave a stuck half-created account if sending the OTP fails
        await db.auth_tokens.delete_many({"user_id": user_id})
        await db.users.delete_one({"_id": user_id})
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not send the code",
        ) from exc

    return SignupResponse(
        message="Enter the 6-digit verification code sent to your email.",
        requires_email_verification=True,
        user=UserPublic(
            id=str(user_id),
            name=user_doc["name"],
            email=email,
            role="customer",
            phone=user_doc["phone"],
            is_active=False,
            is_email_verified=False,
        ),
    )


@router.post("/verify-email")
async def verify_email(body: VerifyEmailRequest, db=Depends(get_db)):
    email = body.email.strip().lower()
    token_doc = await _validate_otp(db, email, body.code, "verify_email", consume=True)

    await db.users.update_one(
        {"_id": token_doc["user_id"]},
        {"$set": {"is_email_verified": True, "is_active": True}},
    )
    return {
        "message": "Email verified! Your account is active.",
        "is_email_verified": True,
        "is_active": True,
    }


@router.post("/resend-verification")
async def resend_verification(body: ResendVerificationRequest, request: Request, db=Depends(get_db)):
    email = body.email.strip().lower()
    now = datetime.now(timezone.utc)

    recent_docs = await db.auth_tokens.find(
        {"email": email, "purpose": "verify_email"}
    ).sort("created_at", -1).to_list(length=1)
    if recent_docs:
        elapsed = (now - _as_utc(recent_docs[0]["created_at"])).total_seconds()
        if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
            wait_secs = max(1, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait_secs} seconds before requesting a new code.",
                headers={"Retry-After": str(wait_secs)},
            )

    client_ip = get_client_ip(request)
    rate_limiter.record(f"resend_ip:{client_ip}", max_attempts=10, window_seconds=900)

    user_doc = await db.users.find_one({"email": email})
    if user_doc and not user_doc.get("is_email_verified", False):
        raw_otp = await _issue_otp(db, user_doc["_id"], email, "verify_email")
        try:
            await send_verification_otp_email(email, user_doc["name"], raw_otp)
        except EmailDeliveryError as exc:
            await db.auth_tokens.update_many(
                {"user_id": user_doc["_id"], "purpose": "verify_email", "used": False},
                {"$set": {"used": True}},
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Could not send the code",
            ) from exc

    return {"message": "A new 6-digit code has been sent."}


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, request: Request, db=Depends(get_db)):
    settings = get_settings()
    email = body.email.strip().lower()
    client_ip = get_client_ip(request)
    lockout_mins = max(1, (int(settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS) + 59) // 60)
    unit = "minute" if lockout_mins == 1 else "minutes"
    lockout_msg = f"Too many attempts, try again in {lockout_mins} {unit}"

    rate_limiter.record(f"login_ip:{client_ip}", max_attempts=25, window_seconds=60, detail=lockout_msg)
    account_key = f"login_fail:{client_ip}:{email}"
    rate_limiter.check(
        account_key,
        max_attempts=settings.LOGIN_RATE_LIMIT_MAX,
        window_seconds=settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
        detail=lockout_msg,
    )

    user_doc = await db.users.find_one({"email": email})
    if not user_doc or not verify_password(body.password, user_doc["password_hash"]):
        rate_limiter.record(
            account_key,
            max_attempts=settings.LOGIN_RATE_LIMIT_MAX,
            window_seconds=settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
            detail=lockout_msg,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    if not user_doc.get("is_email_verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email first",
        )

    if not user_doc.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact support.",
        )

    rate_limiter.reset(account_key)

    user_id = str(user_doc["_id"])
    token = create_access_token(
        user_id=user_id,
        email=user_doc["email"],
        role=user_doc["role"],
        name=user_doc["name"],
    )
    return TokenResponse(
        access_token=token,
        user=UserPublic(
            id=user_id,
            name=user_doc["name"],
            email=user_doc["email"],
            role=user_doc["role"],
            phone=user_doc.get("phone", ""),
            is_active=True,
            is_email_verified=True,
        ),
    )


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordRequest, request: Request, db=Depends(get_db)):
    email = body.email.strip().lower()
    now = datetime.now(timezone.utc)

    recent_docs = await db.auth_tokens.find(
        {"email": email, "purpose": "reset_password"}
    ).sort("created_at", -1).to_list(length=1)
    if recent_docs:
        elapsed = (now - _as_utc(recent_docs[0]["created_at"])).total_seconds()
        if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
            wait_secs = max(1, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait_secs} seconds before requesting a new code.",
                headers={"Retry-After": str(wait_secs)},
            )

    client_ip = get_client_ip(request)
    rate_limiter.record(f"forgot:{client_ip}:{email}", max_attempts=5, window_seconds=900)

    user_doc = await db.users.find_one({"email": email})
    if user_doc and user_doc.get("is_active", True):
        raw_otp = await _issue_otp(db, user_doc["_id"], email, "reset_password")
        try:
            await send_password_reset_email(email, user_doc["name"], raw_otp)
        except EmailDeliveryError as exc:
            await db.auth_tokens.update_many(
                {"user_id": user_doc["_id"], "purpose": "reset_password", "used": False},
                {"$set": {"used": True}},
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Could not send the code",
            ) from exc

    return {"message": "If an account with that email exists, we sent a 6-digit code."}


@router.post("/verify-reset-code")
async def verify_reset_code(body: VerifyResetCodeRequest, db=Depends(get_db)):
    """Verify the 6-digit reset code before showing the new password screen."""
    email = body.email.strip().lower()
    await _validate_otp(db, email, body.code, "reset_password", consume=False)
    return {"valid": True, "message": "Code confirmed. Choose your new password."}


@router.post("/reset-password")
async def reset_password(body: ResetPasswordRequest, request: Request, db=Depends(get_db)):
    email = body.email.strip().lower()
    token_doc = await _validate_otp(db, email, body.code, "reset_password", consume=True)

    await db.users.update_one(
        {"_id": token_doc["user_id"]},
        {"$set": {"password_hash": hash_password(body.new_password)}},
    )
    client_ip = get_client_ip(request)
    rate_limiter.reset(f"login_fail:{client_ip}:{email}")

    return {"message": "Password updated successfully. You can now sign in."}


@router.get("/me", response_model=UserPublic)
async def get_me(current_user: dict = Depends(get_current_user), db=Depends(get_db)):
    oid = parse_object_id(current_user["id"], "user_id")
    user_doc = await db.users.find_one({"_id": oid}, {"password_hash": 0})
    if not user_doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return UserPublic(
        id=str(user_doc["_id"]),
        name=user_doc["name"],
        email=user_doc["email"],
        role=user_doc["role"],
        phone=user_doc.get("phone", ""),
        is_active=user_doc.get("is_active", True),
        is_email_verified=user_doc.get("is_email_verified", False),
    )

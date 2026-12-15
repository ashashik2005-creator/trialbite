"""Pydantic v2 request and response schemas for input validation."""

from datetime import datetime
import re
from typing import Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator


RoleType = Literal["customer", "restaurant", "delivery", "admin"]
OrderStatusType = Literal[
    "Placed",
    "Accepted",
    "Preparing",
    "Picked Up",
    "Out for Delivery",
    "Delivered",
    "Cancelled",
]


class SignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str = Field(default="", max_length=24)
    role: Literal["customer"] = "customer"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class VerifyEmailRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class VerifyResetCodeRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=128)


class UserPublic(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: str
    phone: str = ""
    is_active: bool = True
    is_email_verified: bool = False


class SignupResponse(BaseModel):
    message: str
    requires_email_verification: bool = True
    user: UserPublic


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class MenuItemCreate(BaseModel):
    restaurant_id: str
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=300)
    price: float = Field(gt=0, le=50000)
    category: str = Field(default="Mains", max_length=50)
    image_url: str = Field(default="", max_length=500)
    is_veg: bool = True
    is_available: bool = True
    allergens: list[str] = Field(default_factory=list)


class MenuItemUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    description: Optional[str] = Field(default=None, max_length=300)
    price: Optional[float] = Field(default=None, gt=0, le=50000)
    is_available: Optional[bool] = None


class CartItemInput(BaseModel):
    menu_item_id: str
    qty: int = Field(ge=1, le=20)
    notes: str = Field(default="", max_length=200)
    size_label: str = Field(default="", max_length=60)
    addons: list[str] = Field(default_factory=list, max_length=15)
    client_price: Optional[float] = Field(default=None, ge=0)


class DeliveryAddressInput(BaseModel):
    text: str = Field(min_length=5, max_length=250)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)


def _normalize_indian_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", str(raw or ""))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise ValueError("Enter a valid 10-digit Indian mobile number")
    return digits


def _validate_indian_pincode(raw: str) -> str:
    clean = str(raw or "").strip()
    if not re.fullmatch(r"[1-9]\d{5}", clean):
        raise ValueError("Enter a valid 6-digit Indian pincode")
    return clean


class AddressCreateRequest(BaseModel):
    label: Literal["Home", "Work", "Other"] = "Home"
    receiver_name: str = Field(min_length=2, max_length=80)
    receiver_phone: str = Field(min_length=10, max_length=16)
    flat_house_no: str = Field(min_length=1, max_length=80)
    street_building: str = Field(min_length=2, max_length=120)
    area: str = Field(min_length=2, max_length=100)
    landmark: str = Field(default="", max_length=100)
    city: str = Field(default="Bengaluru", min_length=2, max_length=60)
    pincode: str = Field(min_length=6, max_length=6)
    instructions: str = Field(default="", max_length=200)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    is_default: bool = False

    @field_validator("receiver_phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return _normalize_indian_phone(v)

    @field_validator("pincode")
    @classmethod
    def check_pin(cls, v: str) -> str:
        return _validate_indian_pincode(v)


class AddressUpdateRequest(BaseModel):
    label: Optional[Literal["Home", "Work", "Other"]] = None
    receiver_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    receiver_phone: Optional[str] = Field(default=None, min_length=10, max_length=16)
    flat_house_no: Optional[str] = Field(default=None, min_length=1, max_length=80)
    street_building: Optional[str] = Field(default=None, min_length=2, max_length=120)
    area: Optional[str] = Field(default=None, min_length=2, max_length=100)
    landmark: Optional[str] = Field(default=None, max_length=100)
    city: Optional[str] = Field(default=None, min_length=2, max_length=60)
    pincode: Optional[str] = Field(default=None, min_length=6, max_length=6)
    instructions: Optional[str] = Field(default=None, max_length=200)
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    is_default: Optional[bool] = None

    @field_validator("receiver_phone")
    @classmethod
    def check_phone(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_indian_phone(v) if v is not None else None

    @field_validator("pincode")
    @classmethod
    def check_pin(cls, v: Optional[str]) -> Optional[str]:
        return _validate_indian_pincode(v) if v is not None else None


class CreateOrderRequest(BaseModel):
    restaurant_id: str
    items: list[CartItemInput] = Field(min_length=1, max_length=50)
    address_id: Optional[str] = None
    delivery_address: Optional[DeliveryAddressInput] = None
    coupon_code: Optional[str] = Field(default=None, max_length=40)
    allergy_note: str = Field(default="", max_length=250)
    leave_at_door: bool = False
    scheduled_for: Optional[str] = Field(default=None, max_length=60)
    payment_method: Literal["upi_sim", "card_sim", "cod_sim"] = "upi_sim"
    is_express: bool = False


class BasketRefreshRequest(BaseModel):
    restaurant_id: str
    items: list[CartItemInput] = Field(min_length=1, max_length=50)


class CouponValidateRequest(BaseModel):
    restaurant_id: str
    items: list[CartItemInput] = Field(min_length=1, max_length=50)
    code: str = Field(min_length=2, max_length=40)
    address_id: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None


class CouponCreateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    description: str = Field(min_length=3, max_length=200)
    type: Literal["percent", "flat", "delivery"] = "percent"
    value: float = Field(gt=0, le=10000)
    max_discount: float = Field(ge=0, le=10000)
    min_order: float = Field(ge=0, le=50000)
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    usage_limit: int = Field(default=500, ge=1, le=1000000)
    per_user_limit: int = Field(default=1, ge=1, le=100)
    first_order_only: bool = False
    restaurant_id: Optional[str] = None
    cuisine: Optional[str] = Field(default=None, max_length=80)
    active: bool = True


class CouponUpdateRequest(BaseModel):
    description: Optional[str] = Field(default=None, min_length=3, max_length=200)
    type: Optional[Literal["percent", "flat", "delivery"]] = None
    value: Optional[float] = Field(default=None, gt=0, le=10000)
    max_discount: Optional[float] = Field(default=None, ge=0, le=10000)
    min_order: Optional[float] = Field(default=None, ge=0, le=50000)
    end_date: Optional[datetime] = None
    usage_limit: Optional[int] = Field(default=None, ge=1, le=1000000)
    per_user_limit: Optional[int] = Field(default=None, ge=1, le=100)
    first_order_only: Optional[bool] = None
    active: Optional[bool] = None


class AdminDisputeAddressRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=300)


class OrderStatusUpdateRequest(BaseModel):
    status: OrderStatusType
    note: str = Field(default="", max_length=200)


class OrderCancelRequest(BaseModel):
    reason: str = Field(default="Cancelled by user", max_length=200)


class AdminOverrideRequest(BaseModel):
    new_status: OrderStatusType
    reason: str = Field(min_length=3, max_length=300)


class DriverLocationUpdateRequest(BaseModel):
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    speed_kmh: float = Field(default=24.0, ge=0.0, le=120.0)
    heading: float = Field(default=0.0, ge=0.0, le=360.0)
    order_id: Optional[str] = None
    is_simulated: bool = False


class DriverAvailabilityRequest(BaseModel):
    is_available: bool

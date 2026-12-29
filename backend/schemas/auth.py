# ==============================================================================
# Authentication Pydantic Schemas
# ==============================================================================
# Passwords are NEVER stripped (spaces and Unicode are allowed!) and NEVER
# truncated. Length is strictly validated between 15 and 128 characters.

import re

from pydantic import BaseModel, ConfigDict, Field, field_validator

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_email(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) > 254 or not EMAIL_PATTERN.match(cleaned):
        raise ValueError("Enter a valid email address.")
    return cleaned


class UserRegister(BaseModel):
    """Registration payload for creating a new SENTINEL user account."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "name": "Demo User",
                "email": "user@example.com",
                "password": "a fictional test passphrase",
            }
        },
    )

    name: str = Field(..., min_length=2, max_length=60, description="Display name (2–60 chars).")
    email: str = Field(..., min_length=5, max_length=254, description="Unique email address.")
    password: str = Field(
        ...,
        min_length=15,
        max_length=128,
        description="Passphrase between 15 and 128 characters (spaces & Unicode allowed).",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Display name must be at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)


class UserLogin(BaseModel):
    """Login credentials payload."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "email": "user@example.com",
                "password": "a fictional test passphrase",
            }
        },
    )

    email: str = Field(..., min_length=1, max_length=254)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def trim_email(cls, value: str) -> str:
        return value.strip()


class UserResponse(BaseModel):
    """Safe user profile — NEVER includes password_hash or session tokens."""

    id: int
    name: str
    email: str
    is_active: bool
    created_at: str
    updated_at: str


class AuthMessageResponse(BaseModel):
    """Generic confirmation response (e.g., logout)."""

    message: str

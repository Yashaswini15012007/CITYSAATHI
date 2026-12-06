from pydantic import BaseModel, Field, field_validator

from app.schemas.auth import (
    StudentProfileData,
    UserResponse,
    validate_and_normalize_phone,
)


class StudentProfileUpdateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    phone_number: str | None = Field(default=None, max_length=20)
    college: str = Field(..., min_length=2, max_length=180)
    home_state: str = Field(..., min_length=2, max_length=100)
    preferred_language: str = Field(..., min_length=2, max_length=60)
    target_city: str = Field(default="Chennai", min_length=2, max_length=80)

    @field_validator("full_name", "college", "home_state", "preferred_language", "target_city")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 2:
            raise ValueError("Must be at least 2 characters.")
        return trimmed

    @field_validator("phone_number")
    @classmethod
    def validate_optional_phone(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return validate_and_normalize_phone(value)


class StudentProfileDetailResponse(BaseModel):
    user: UserResponse
    profile: StudentProfileData

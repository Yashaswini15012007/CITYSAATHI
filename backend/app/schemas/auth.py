import re

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
INDIAN_TEN_DIGIT_REGEX = re.compile(r"^[6-9]\d{9}$")
E164_REGEX = re.compile(r"^\+[1-9]\d{9,14}$")


def validate_and_normalize_email(value: str) -> str:
    normalized = value.strip().lower()
    if not EMAIL_REGEX.match(normalized):
        raise ValueError("Enter a valid email address.")
    return normalized


def validate_and_normalize_phone(value: str) -> str:
    cleaned = re.sub(r"[\s\-()]+", "", value.strip())
    if cleaned.startswith("0") and len(cleaned) == 11 and INDIAN_TEN_DIGIT_REGEX.match(cleaned[1:]):
        return f"+91{cleaned[1:]}"
    if INDIAN_TEN_DIGIT_REGEX.match(cleaned):
        return f"+91{cleaned}"
    if cleaned.startswith("91") and len(cleaned) == 12 and INDIAN_TEN_DIGIT_REGEX.match(cleaned[2:]):
        return f"+{cleaned}"
    if cleaned.startswith("+91") and len(cleaned) == 13 and INDIAN_TEN_DIGIT_REGEX.match(cleaned[3:]):
        return cleaned
    if not cleaned.startswith("+91") and E164_REGEX.match(cleaned):
        return cleaned
    raise ValueError("Enter a valid 10-digit mobile number (e.g., 9876543210 or +919876543210).")


def validate_password_strength(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 bytes.")
    if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
        raise ValueError("Password must include at least one letter and one number.")
    return value


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., max_length=255)
    phone_number: str = Field(..., max_length=20)
    password: str = Field(..., min_length=8, max_length=72)
    confirm_password: str = Field(..., min_length=8, max_length=72)
    college: str = Field(..., min_length=2, max_length=180)
    home_state: str = Field(..., min_length=2, max_length=100)
    preferred_language: str = Field(..., min_length=2, max_length=60)

    @field_validator("full_name", "college", "home_state", "preferred_language")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 2:
            raise ValueError("Must be at least 2 characters.")
        return trimmed

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return validate_and_normalize_email(value)

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return validate_and_normalize_phone(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def passwords_match(self) -> "RegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match.")
        return self


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=72)

    @field_validator("identifier")
    @classmethod
    def strip_identifier(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Email or phone number is required.")
        return trimmed


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(..., min_length=3, max_length=255)

    @field_validator("identifier")
    @classmethod
    def strip_identifier(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Email or phone number is required.")
        return trimmed


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=10, max_length=255)
    new_password: str = Field(..., min_length=8, max_length=72)
    confirm_password: str = Field(..., min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def passwords_match(self) -> "ResetPasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match.")
        return self


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    phone_number: str
    is_active: bool


class StudentProfileData(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    full_name: str
    college: str
    home_state: str
    preferred_language: str
    target_city: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
    profile: StudentProfileData


class CurrentUserResponse(BaseModel):
    user: UserResponse
    profile: StudentProfileData


class MessageResponse(BaseModel):
    message: str

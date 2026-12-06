from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator


class StartParentShareRequest(BaseModel):
    journey_id: int | None = None
    student_display_name: str = Field(..., min_length=1, max_length=80)
    starting_point: str = Field(..., min_length=2, max_length=180)
    destination: str = Field(..., min_length=2, max_length=180)
    origin_lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    origin_lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    dest_lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    dest_lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    expires_in_minutes: int = Field(default=120, ge=5, le=480)
    opt_in_confirmed: bool = Field(default=False)

    @field_validator("student_display_name", "starting_point", "destination")
    @classmethod
    def strip_text(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Field cannot be blank.")
        return trimmed


class UpdateSharedLocationRequest(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    location_label: str | None = Field(default=None, max_length=180)

    @field_validator("location_label")
    @classmethod
    def strip_label(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None


class ParentShareSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    journey_id: int | None = None
    student_display_name: str
    starting_point: str
    destination: str
    origin_lat: float | None = None
    origin_lng: float | None = None
    dest_lat: float | None = None
    dest_lng: float | None = None
    journey_status: str
    share_token: str | None = None
    share_path: str | None = None
    is_active: bool
    expires_at: datetime
    latest_lat: float | None = None
    latest_lng: float | None = None
    latest_location_label: str | None = None
    last_updated_at: datetime | None = None
    stopped_at: datetime | None = None
    completed_at: datetime | None = None


class ParentTrackingStatusView(BaseModel):
    active_session: ParentShareSessionResponse | None = None


class PublicParentTrackingResponse(BaseModel):
    """Privacy-preserving read-only payload for parents (no email, phone, or user ID)."""

    student_display_name: str
    starting_point: str
    destination: str
    origin_lat: float | None = None
    origin_lng: float | None = None
    dest_lat: float | None = None
    dest_lng: float | None = None
    latest_lat: float | None = None
    latest_lng: float | None = None
    latest_location_label: str | None = None
    journey_status: str
    is_active: bool
    last_updated_at: datetime | None = None
    expires_at: datetime

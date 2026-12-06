from datetime import date, datetime
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ModerationStatus = Literal["unverified", "reviewed", "rejected"]

# Patterns to avoid publicly identifying drivers (vehicle plates) or leaking phone numbers
VEHICLE_PLATE_REGEX = re.compile(r"\b[A-Z]{2}\s?\d{1,2}\s?[A-Z]{1,3}\s?\d{3,4}\b", re.IGNORECASE)
PHONE_LIKE_REGEX = re.compile(r"(?:\+91[\s-]?)?[6-9]\d{9}\b")


def reject_personal_identifiers(text: str, field_label: str) -> str:
    if VEHICLE_PLATE_REGEX.search(text):
        raise ValueError(
            f"{field_label} must not include driver vehicle registration numbers."
        )
    if PHONE_LIKE_REGEX.search(text):
        raise ValueError(
            f"{field_label} must not include personal phone numbers."
        )
    return text


class OverchargeReportCreateRequest(BaseModel):
    location_name: str = Field(..., min_length=2, max_length=140)
    area: str = Field(..., min_length=2, max_length=80)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    distance_km: float = Field(..., gt=0, le=500)
    estimated_fare: float = Field(..., gt=0, le=50000)
    driver_quoted_fare: float = Field(..., gt=0, le=50000)
    description: str = Field(..., min_length=5, max_length=600)
    evidence_note: str | None = Field(default=None, max_length=255)
    incident_date: date | None = None

    @field_validator("location_name", "area")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 2:
            raise ValueError("Must be at least 2 characters.")
        return trimmed

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 5:
            raise ValueError("Description must be at least 5 characters.")
        return reject_personal_identifiers(trimmed, "Description")

    @field_validator("evidence_note")
    @classmethod
    def validate_evidence(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        if not trimmed:
            return None
        return reject_personal_identifiers(trimmed, "Supporting evidence")

    @model_validator(mode="after")
    def validate_overcharge_quote(self) -> "OverchargeReportCreateRequest":
        if self.driver_quoted_fare <= self.estimated_fare:
            raise ValueError(
                "Driver quoted fare must exceed estimated fare to report an overcharge."
            )
        return self


class OverchargeReportModerationRequest(BaseModel):
    moderation_status: ModerationStatus


class AnonymizedReportItem(BaseModel):
    """Publicly safe report entry without student identity or driver identifiers."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    location_name: str
    area: str
    latitude: float
    longitude: float
    distance_km: float
    estimated_fare: float
    driver_quoted_fare: float
    difference_amount: float
    description: str
    evidence_note: str | None = None
    moderation_status: str
    is_verified: bool
    incident_badge: str
    incident_date: date
    created_at: datetime


class HeatmapHotspot(BaseModel):
    area: str
    latitude: float
    longitude: float
    report_count: int
    unverified_count: int
    reviewed_count: int
    avg_estimated_fare: float
    avg_quoted_fare: float
    avg_excess_amount: float
    max_excess_amount: float
    intensity: float
    is_confirmed_pattern: bool
    status_label: str


class HeatmapOverviewResponse(BaseModel):
    total_reports: int
    unverified_reports: int
    reviewed_reports: int
    avg_excess_amount: float
    available_areas: list[str]
    disclaimer: str
    hotspots: list[HeatmapHotspot]
    reports: list[AnonymizedReportItem]

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

LOCATION_CATEGORIES = (
    "College",
    "Hostel",
    "Railway station",
    "Mess",
    "Hospital",
    "ATM",
    "Stationery shop",
)

LocationCategory = Literal[
    "College",
    "Hostel",
    "Railway station",
    "Mess",
    "Hospital",
    "ATM",
    "Stationery shop",
]

TransportMode = Literal[
    "Metro",
    "MTC Bus",
    "Suburban Rail",
    "Auto",
    "Multimodal",
    "Walk",
]

JourneyStatus = Literal["Planned", "In Progress", "Completed", "Cancelled"]


class SavedLocationBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    category: LocationCategory
    address: str = Field(..., min_length=2, max_length=255)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    notes: str | None = Field(default=None, max_length=255)

    @field_validator("name", "address")
    @classmethod
    def strip_text(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 2:
            raise ValueError("Must be at least 2 characters.")
        return trimmed

    @field_validator("notes")
    @classmethod
    def strip_optional_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None


class SavedLocationCreate(SavedLocationBase):
    pass


class SavedLocationUpdate(SavedLocationBase):
    pass


class SavedLocationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    name: str
    category: str
    address: str
    latitude: float | None
    longitude: float | None
    notes: str | None
    created_at: datetime
    updated_at: datetime


class TripCreateRequest(BaseModel):
    journey_date: datetime | None = None
    starting_point: str = Field(..., min_length=2, max_length=180)
    destination: str = Field(..., min_length=2, max_length=180)
    transport_mode: TransportMode
    journey_status: JourneyStatus = "Planned"
    notes: str | None = Field(default=None, max_length=255)

    @field_validator("starting_point", "destination")
    @classmethod
    def strip_endpoints(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 2:
            raise ValueError("Must be at least 2 characters.")
        return trimmed


class TripStatusUpdateRequest(BaseModel):
    journey_status: JourneyStatus


class TripResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    journey_date: datetime
    starting_point: str
    destination: str
    transport_mode: str
    journey_status: str
    notes: str | None
    created_at: datetime


class FirstWeekTaskItem(BaseModel):
    day_key: str
    day_label: str
    task_key: str
    title: str
    description: str
    recommended_route: str
    recommended_category: str | None = None
    completed: bool
    completed_at: datetime | None = None


class FirstWeekToggleRequest(BaseModel):
    completed: bool


class FirstWeekSummaryResponse(BaseModel):
    total_tasks: int
    completed_tasks: int
    completion_percent: int
    tasks: list[FirstWeekTaskItem]


class ParentSharingSummary(BaseModel):
    is_active: bool
    guardian_name: str | None = None
    last_checkpoint: str | None = None
    share_token: str | None = None
    destination: str | None = None


class TravelStatisticsSummary(BaseModel):
    total_trips: int
    completed_trips: int
    active_journeys: int
    total_distance_km: float
    talk_translations_count: int
    overcharge_reports_count: int
    community_reports_count: int


class DashboardStudentSummary(BaseModel):
    full_name: str
    email: str
    phone_number: str
    college: str
    home_state: str
    preferred_language: str
    target_city: str


class DashboardResponse(BaseModel):
    student: DashboardStudentSummary
    welcome_message: str
    saved_locations_count: int
    saved_locations: list[SavedLocationResponse]
    recent_journeys: list[TripResponse]
    first_week: FirstWeekSummaryResponse
    parent_sharing: ParentSharingSummary
    travel_stats: TravelStatisticsSummary

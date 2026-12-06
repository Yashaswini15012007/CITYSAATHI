from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ArrivalMode = Literal["auto", "bus", "metro", "train", "walking", "cycling"]
JourneyActionStatus = Literal["Planned", "In Progress", "Completed", "Cancelled"]


class PlaceCandidate(BaseModel):
    label: str
    lat: float
    lng: float
    source: str
    category: str | None = None


class LocationPointInput(BaseModel):
    label: str = Field(..., min_length=2, max_length=180)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)

    @field_validator("label")
    @classmethod
    def strip_label(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 2:
            raise ValueError("Location name must be at least 2 characters.")
        return trimmed


class JourneyPlanRequest(BaseModel):
    origin: LocationPointInput
    destination: LocationPointInput


class ResolvedLocationPoint(BaseModel):
    label: str
    lat: float
    lng: float
    source: str


class IntermediateStopPoint(BaseModel):
    label: str
    lat: float
    lng: float
    kind: str = "stop"


class RouteStepInstruction(BaseModel):
    instruction: str
    road_name: str | None = None
    distance_km: float = 0.0
    duration_minutes: float = 0.0


class TransportAlternative(BaseModel):
    option_id: str | None = None
    mode: ArrivalMode
    label: str
    information_type: Literal["estimated", "station_verified", "partial_confirmed"]
    badge_label: str
    data_freshness: str | None = None
    distance_km: float | None = None
    duration_minutes: float | None = None
    confirmed_details: str | None = None
    notes: str
    polyline: list[list[float]] = Field(default_factory=list)
    intermediate_stops: list[IntermediateStopPoint] = Field(default_factory=list)
    steps: list[RouteStepInstruction] = Field(default_factory=list)


class JourneyPlanResponse(BaseModel):
    origin: ResolvedLocationPoint
    destination: ResolvedLocationPoint
    distance_km: float
    duration_minutes: float
    route_source: str
    polyline: list[list[float]]
    alternatives: list[TransportAlternative]


class JourneyCreateRequest(BaseModel):
    origin_label: str = Field(..., min_length=2, max_length=180)
    origin_lat: float = Field(..., ge=-90.0, le=90.0)
    origin_lng: float = Field(..., ge=-180.0, le=180.0)
    destination_label: str = Field(..., min_length=2, max_length=180)
    destination_lat: float = Field(..., ge=-90.0, le=90.0)
    destination_lng: float = Field(..., ge=-180.0, le=180.0)
    selected_mode: str = Field(..., min_length=2, max_length=40)
    journey_status: Literal["Planned", "In Progress"] = "Planned"
    distance_km: float | None = Field(default=None, ge=0.0)
    duration_minutes: float | None = Field(default=None, ge=0.0)
    route_source: str | None = Field(default=None, max_length=80)
    polyline: list[list[float]] = Field(default_factory=list)


class JourneyStatusPatchRequest(BaseModel):
    journey_status: JourneyActionStatus


class JourneyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    origin_label: str
    origin_lat: float
    origin_lng: float
    destination_label: str
    destination_lat: float
    destination_lng: float
    selected_mode: str
    journey_status: str
    distance_km: float | None
    duration_minutes: float | None
    route_source: str | None
    polyline: list[list[float]] = Field(default_factory=list)
    is_shared: bool
    share_token: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime


class JourneyShareResponse(BaseModel):
    journey: JourneyResponse
    share_path: str
    message: str


class SharedJourneyPublicResponse(BaseModel):
    origin_label: str
    origin_lat: float
    origin_lng: float
    destination_label: str
    destination_lat: float
    destination_lng: float
    selected_mode: str
    journey_status: str
    distance_km: float | None
    duration_minutes: float | None
    polyline: list[list[float]] = Field(default_factory=list)
    started_at: datetime | None = None
    completed_at: datetime | None = None

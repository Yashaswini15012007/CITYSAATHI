from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class BusStopResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    area: str
    latitude: float
    longitude: float
    is_major_hub: bool


class RouteStopDetail(BaseModel):
    stop_id: int
    code: str
    name: str
    area: str
    latitude: float
    longitude: float
    stop_sequence: int
    approx_minutes_from_start: int | None = None


class RouteMatchSummary(BaseModel):
    route_id: int
    bus_number: str
    route_name: str
    service_type: str
    boarding_stop: RouteStopDetail
    destination_stop: RouteStopDetail
    intermediate_stops: list[RouteStopDetail]
    operating_hours: str
    frequency_info: str
    data_source: str
    is_live_data: bool
    last_updated: str
    polyline: list[list[float]]


class TransferRouteAlternative(BaseModel):
    transfer_stop: BusStopResponse
    first_leg: RouteMatchSummary
    second_leg: RouteMatchSummary
    summary: str


class TransportSearchResponse(BaseModel):
    data_source: str
    is_live_data: bool
    last_updated: str
    disclaimer: str
    origin_stop: BusStopResponse
    destination_stop: BusStopResponse
    direct_routes: list[RouteMatchSummary]
    alternative_routes: list[TransferRouteAlternative]


class TransportRouteDetailResponse(BaseModel):
    route_id: int
    bus_number: str
    route_name: str
    service_type: str
    origin_name: str
    destination_name: str
    operating_hours: str
    frequency_info: str
    data_source: str
    is_live_data: bool
    last_updated: str
    stops: list[RouteStopDetail]
    polyline: list[list[float]]


class SaveBusRouteRequest(BaseModel):
    route_id: int
    boarding_stop_name: str | None = Field(default=None, max_length=140)
    destination_stop_name: str | None = Field(default=None, max_length=140)


class SavedBusRouteResponse(BaseModel):
    id: int
    route_id: int
    bus_number: str
    route_name: str
    service_type: str
    boarding_stop_name: str | None
    destination_stop_name: str | None
    data_source: str
    is_live_data: bool
    last_updated: str
    created_at: datetime


LiveFeedStatus = Literal["LIVE", "DELAYED", "UNAVAILABLE"]


class LiveStopPrediction(BaseModel):
    stop_id: str
    stop_name: str
    latitude: float | None = None
    longitude: float | None = None
    stop_sequence: int
    predicted_arrival_at: datetime | None = None
    delay_seconds: int | None = None


class ScheduledStopTimeItem(BaseModel):
    stop_id: str
    stop_name: str
    stop_sequence: int
    scheduled_arrival: str
    scheduled_departure: str


class LiveBusVehicle(BaseModel):
    vehicle_id: str
    vehicle_label: str
    latitude: float
    longitude: float
    bearing: float | None = None
    position_timestamp: datetime | None = None
    is_matched_to_trip: bool
    trip_id: str | None = None
    route_number: str | None = None
    route_name: str | None = None
    direction_id: int | None = None
    direction_label: str | None = None
    service_tier: str | None = None
    prediction_status: Literal[
        "live_trip_update",
        "scheduled_static_only",
        "no_prediction",
        "unmatched_vehicle",
    ]
    next_stops: list[LiveStopPrediction]
    scheduled_stops: list[ScheduledStopTimeItem]


class LiveRouteSummary(BaseModel):
    route_number: str
    route_name: str
    live_vehicle_count: int
    with_trip_update_count: int


class GtfsStopResponse(BaseModel):
    stop_id: str
    stop_name: str
    stop_lat: float
    stop_lon: float
    stop_sequence: int | None = None
    scheduled_arrival: str | None = None
    scheduled_departure: str | None = None


class GtfsRouteSearchItem(BaseModel):
    route_id: str
    route_short_name: str
    route_long_name: str
    direction_id: int
    trip_headsign: str | None = None
    boarding_stop_name: str
    destination_stop_name: str
    scheduled_departure: str
    scheduled_arrival: str
    is_live_data: bool = False
    schedule_label: str = "Scheduled static GTFS timetable (not live)"


class LiveBusOverviewResponse(BaseModel):
    feed_status: LiveFeedStatus
    status_reason: str
    attribution: str
    official_mtc_url: str
    is_unofficial_third_party: bool = True
    gtfs_feed_version: str | None = None
    feed_timestamp: datetime | None = None
    latest_vehicle_timestamp: datetime | None = None
    last_successful_refresh_at: datetime | None = None
    poll_interval_seconds: int
    total_vehicles_received: int
    matched_vehicles_count: int
    unmatched_vehicles_count: int
    trip_updates_count: int
    active_routes: list[LiveRouteSummary]
    vehicles: list[LiveBusVehicle]
    nearby_stops: list[GtfsStopResponse]


class LiveRouteDetailResponse(BaseModel):
    route_id: str
    route_number: str
    route_name: str
    direction_id: int | None = None
    trip_headsign: str | None = None
    service_tier: str | None = None
    feed_status: LiveFeedStatus
    status_reason: str
    attribution: str
    official_mtc_url: str
    gtfs_feed_version: str | None = None
    latest_vehicle_timestamp: datetime | None = None
    vehicles: list[LiveBusVehicle]
    stops: list[GtfsStopResponse]
    polyline: list[list[float]]

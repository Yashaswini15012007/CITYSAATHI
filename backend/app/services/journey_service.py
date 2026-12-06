import json
import secrets

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.journey import Journey
from app.repositories.journey_repository import JourneyRepository
from app.schemas.journey import (
    IntermediateStopPoint,
    JourneyCreateRequest,
    JourneyPlanRequest,
    JourneyPlanResponse,
    JourneyResponse,
    JourneyShareResponse,
    LocationPointInput,
    PlaceCandidate,
    ResolvedLocationPoint,
    RouteStepInstruction,
    SharedJourneyPublicResponse,
    TransportAlternative,
)
from app.services.chennai_transit_catalog import (
    METRO_STATIONS,
    SUBURBAN_RAIL_STATIONS,
    find_matching_bus_corridor,
    find_nearest_station,
    haversine_km,
)
from app.services.mtc_realtime_service import get_mtc_gtfs_store
from app.services.routing_provider import (
    InvalidCoordinateError,
    NoRouteFoundError,
    PlaceNotFoundError,
    RoutingProviderUnavailableError,
    fetch_osrm_driving_route,
    fetch_osrm_profile_route,
    resolve_place_coordinates,
    search_places_with_nominatim,
    validate_coordinates,
)

MODE_DISPLAY_MAP = {
    "auto": "Auto",
    "bus": "MTC Bus",
    "metro": "Metro",
    "train": "Suburban Rail",
    "walking": "Walk",
    "cycling": "Cycling",
}


class JourneyService:
    """Orchestrates ARRIVE route planning, OSRM road/walk/cycle profiles, GTFS transit matches, and lifecycle."""

    def __init__(self, db: Session) -> None:
        self.repo = JourneyRepository(db)

    def search_places(self, query: str) -> list[PlaceCandidate]:
        return search_places_with_nominatim(query, limit=6)

    def _resolve_point(
        self, point: LocationPointInput, role: str
    ) -> ResolvedLocationPoint:
        if point.lat is not None and point.lng is not None:
            try:
                lat, lng = validate_coordinates(point.lat, point.lng, role)
            except InvalidCoordinateError as exc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=str(exc),
                ) from exc
            return ResolvedLocationPoint(
                label=point.label,
                lat=lat,
                lng=lng,
                source="Selected coordinates",
            )
        try:
            resolved = resolve_place_coordinates(point.label)
        except PlaceNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid {role}: {exc}",
            ) from exc
        return ResolvedLocationPoint(
            label=resolved.label if len(point.label) < 4 else point.label,
            lat=resolved.lat,
            lng=resolved.lng,
            source=resolved.source,
        )

    def plan_journey(self, payload: JourneyPlanRequest) -> JourneyPlanResponse:
        origin = self._resolve_point(payload.origin, "origin")
        destination = self._resolve_point(payload.destination, "destination")

        if haversine_km(origin.lat, origin.lng, destination.lat, destination.lng) < 0.05:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Origin and destination are too close (< 50 m) to compute a route.",
            )

        try:
            route = fetch_osrm_driving_route(
                origin.lat, origin.lng, destination.lat, destination.lng
            )
        except InvalidCoordinateError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
        except RoutingProviderUnavailableError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        except NoRouteFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

        alternatives: list[TransportAlternative] = []

        # 1) Road alternatives returned genuinely by OSRM (never duplicated)
        road_options = route.alternatives or []
        for idx, opt in enumerate(road_options):
            label = (
                "Auto Rickshaw / Drive"
                if len(road_options) == 1
                else f"Auto / Road — {opt.label}"
            )
            alternatives.append(
                TransportAlternative(
                    option_id=f"auto-{idx}",
                    mode="auto",
                    label=label,
                    information_type="estimated",
                    badge_label=f"{opt.label} (OSRM)",
                    data_freshness="estimated_road_geometry",
                    distance_km=opt.distance_km,
                    duration_minutes=opt.duration_minutes,
                    confirmed_details=None,
                    notes=(
                        "Road distance and duration estimated by OSRM OpenStreetMap. "
                        "Verify Tamil Nadu auto tariffs in Fare Checker before boarding."
                    ),
                    polyline=opt.polyline,
                    intermediate_stops=[],
                    steps=[
                        RouteStepInstruction(
                            instruction=st.instruction,
                            road_name=st.road_name,
                            distance_km=st.distance_km,
                            duration_minutes=st.duration_minutes,
                        )
                        for st in opt.steps
                    ],
                )
            )

        # 2) MTC Bus using actual static GTFS stops + shapes (distinct from driving polyline)
        gtfs_bus_matches: list[dict] = []
        try:
            store = get_mtc_gtfs_store()
            if store.is_ready():
                gtfs_bus_matches = store.search_routes_between_coordinates(
                    origin.lat, origin.lng, destination.lat, destination.lng, radius_km=1.8, limit=3
                )
        except Exception:  # noqa: BLE001
            gtfs_bus_matches = []

        if gtfs_bus_matches:
            best_bus = gtfs_bus_matches[0]
            route_nums = ", ".join(m["route_short_name"] for m in gtfs_bus_matches)
            bus_stops = [
                IntermediateStopPoint(
                    label=st["label"],
                    lat=st["lat"],
                    lng=st["lng"],
                    kind="bus_stop",
                )
                for st in best_bus["stops"]
            ]
            # Approximate stop-to-stop bus distance using actual GTFS coordinates
            stop_pts = best_bus["polyline"]
            bus_dist_km = 0.0
            for i in range(1, len(stop_pts)):
                bus_dist_km += haversine_km(
                    stop_pts[i - 1][0], stop_pts[i - 1][1], stop_pts[i][0], stop_pts[i][1]
                )
            bus_dist_rounded = round(bus_dist_km, 2) if bus_dist_km > 0.1 else None
            alternatives.append(
                TransportAlternative(
                    option_id="bus-gtfs",
                    mode="bus",
                    label=f"MTC Bus ({route_nums})",
                    information_type="partial_confirmed",
                    badge_label="Static GTFS Schedule · Live Track in RIDE",
                    data_freshness="scheduled_static_only",
                    distance_km=bus_dist_rounded,
                    duration_minutes=None,
                    confirmed_details=(
                        f"Route {best_bus['route_short_name']}: Board at {best_bus['boarding_stop_name']} "
                        f"({best_bus['scheduled_departure'] or 'Scheduled'}) → Alight at "
                        f"{best_bus['destination_stop_name']} ({best_bus['scheduled_arrival'] or 'Scheduled'}) "
                        f"· {len(bus_stops)} stops shown on map"
                    ),
                    notes=(
                        "Boarding, alighting, intermediate stops, and shape come from static MTC GTFS "
                        "timetable data (not live ETA). Open RIDE to view real-time GPS bus positions."
                    ),
                    polyline=best_bus["polyline"],
                    intermediate_stops=bus_stops,
                    steps=[],
                )
            )
        else:
            corridor = find_matching_bus_corridor(
                origin.lat, origin.lng, destination.lat, destination.lng
            )
            if corridor is not None:
                alternatives.append(
                    TransportAlternative(
                        option_id="bus-corridor",
                        mode="bus",
                        label="MTC Bus Corridor",
                        information_type="partial_confirmed",
                        badge_label="Corridor Verified · Static Info Only",
                        data_freshness="scheduled_static_only",
                        distance_km=None,
                        duration_minutes=None,
                        confirmed_details=(
                            f"Trunk corridor routes {', '.join(corridor.routes)} "
                            f"({corridor.zone_a} ↔ {corridor.zone_b})"
                        ),
                        notes=(
                            "Static trunk bus corridor reference only (no fabricated road path or live timing). "
                            "Check RIDE for direct or 1-transfer GTFS bus connections."
                        ),
                        polyline=[],
                        intermediate_stops=[],
                        steps=[],
                    )
                )

        # 3) Chennai Metro verified nearest station pair (with station markers, never car polyline)
        metro_orig = find_nearest_station(origin.lat, origin.lng, METRO_STATIONS)
        metro_dest = find_nearest_station(destination.lat, destination.lng, METRO_STATIONS)
        if (
            metro_orig is not None
            and metro_dest is not None
            and metro_orig[0].name != metro_dest[0].name
        ):
            alternatives.append(
                TransportAlternative(
                    option_id="metro-stations",
                    mode="metro",
                    label="Chennai Metro",
                    information_type="station_verified",
                    badge_label="Stations Verified · CMRL Timing Unconfirmed",
                    data_freshness="static_station_pair",
                    distance_km=None,
                    duration_minutes=None,
                    confirmed_details=(
                        f"{metro_orig[0].name} ({metro_orig[1]} km walk/auto) → "
                        f"{metro_dest[0].name} ({metro_dest[1]} km from destination) "
                        f"[{metro_orig[0].line} / {metro_dest[0].line}]"
                    ),
                    notes=(
                        "Nearest Metro boarding and alighting stations verified on map. "
                        "Live CMRL train arrival times require a live CMRL feed."
                    ),
                    polyline=[],
                    intermediate_stops=[
                        IntermediateStopPoint(
                            label=f"Board Metro: {metro_orig[0].name}",
                            lat=metro_orig[0].lat,
                            lng=metro_orig[0].lng,
                            kind="metro_station",
                        ),
                        IntermediateStopPoint(
                            label=f"Alight Metro: {metro_dest[0].name}",
                            lat=metro_dest[0].lat,
                            lng=metro_dest[0].lng,
                            kind="metro_station",
                        ),
                    ],
                    steps=[],
                )
            )

        # 4) Suburban Rail / MRTS verified nearest station pair
        rail_orig = find_nearest_station(origin.lat, origin.lng, SUBURBAN_RAIL_STATIONS)
        rail_dest = find_nearest_station(destination.lat, destination.lng, SUBURBAN_RAIL_STATIONS)
        if (
            rail_orig is not None
            and rail_dest is not None
            and rail_orig[0].name != rail_dest[0].name
        ):
            alternatives.append(
                TransportAlternative(
                    option_id="rail-stations",
                    mode="train",
                    label="Suburban Rail / MRTS",
                    information_type="station_verified",
                    badge_label="Stations Verified · Timetable Unconfirmed",
                    data_freshness="static_station_pair",
                    distance_km=None,
                    duration_minutes=None,
                    confirmed_details=(
                        f"{rail_orig[0].name} ({rail_orig[1]} km) → "
                        f"{rail_dest[0].name} ({rail_dest[1]} km) [{rail_orig[0].line}]"
                    ),
                    notes=(
                        "Nearest Suburban / MRTS stations marked on map. "
                        "Live train schedules are not fetched by this endpoint."
                    ),
                    polyline=[],
                    intermediate_stops=[
                        IntermediateStopPoint(
                            label=f"Board Rail: {rail_orig[0].name}",
                            lat=rail_orig[0].lat,
                            lng=rail_orig[0].lng,
                            kind="rail_station",
                        ),
                        IntermediateStopPoint(
                            label=f"Alight Rail: {rail_dest[0].name}",
                            lat=rail_dest[0].lat,
                            lng=rail_dest[0].lng,
                            kind="rail_station",
                        ),
                    ],
                    steps=[],
                )
            )

        # 5) Real Cycling route (dedicated OSRM bike profile, never car clone)
        if route.distance_km <= 15.0:
            bike_route = fetch_osrm_profile_route(
                "bike", origin.lat, origin.lng, destination.lat, destination.lng
            )
            if bike_route is not None:
                alternatives.append(
                    TransportAlternative(
                        option_id="cycling-osrm",
                        mode="cycling",
                        label="Cycling (Bike Path)",
                        information_type="estimated",
                        badge_label="OSRM Bicycle Route",
                        data_freshness="estimated_cycling_geometry",
                        distance_km=bike_route.distance_km,
                        duration_minutes=bike_route.duration_minutes,
                        confirmed_details=None,
                        notes="Dedicated bicycle path distance & duration from OSRM bicycle routing.",
                        polyline=bike_route.polyline,
                        intermediate_stops=[],
                        steps=[
                            RouteStepInstruction(
                                instruction=st.instruction,
                                road_name=st.road_name,
                                distance_km=st.distance_km,
                                duration_minutes=st.duration_minutes,
                            )
                            for st in bike_route.steps
                        ],
                    )
                )

        # 6) Real Walking route for walkable trips <= 4.0 km (dedicated OSRM foot profile)
        if route.distance_km <= 4.0:
            foot_route = fetch_osrm_profile_route(
                "foot", origin.lat, origin.lng, destination.lat, destination.lng
            )
            if foot_route is not None:
                alternatives.append(
                    TransportAlternative(
                        option_id="walking-osrm",
                        mode="walking",
                        label="Walking (Footpath)",
                        information_type="estimated",
                        badge_label="OSRM Footpath Route",
                        data_freshness="estimated_walking_geometry",
                        distance_km=foot_route.distance_km,
                        duration_minutes=foot_route.duration_minutes,
                        confirmed_details=None,
                        notes="Dedicated pedestrian footpath route and walk duration from OSRM Foot.",
                        polyline=foot_route.polyline,
                        intermediate_stops=[],
                        steps=[
                            RouteStepInstruction(
                                instruction=st.instruction,
                                road_name=st.road_name,
                                distance_km=st.distance_km,
                                duration_minutes=st.duration_minutes,
                            )
                            for st in foot_route.steps
                        ],
                    )
                )

        return JourneyPlanResponse(
            origin=origin,
            destination=destination,
            distance_km=route.distance_km,
            duration_minutes=route.duration_minutes,
            route_source=route.source,
            polyline=route.polyline,
            alternatives=alternatives,
        )

    def _serialize_journey(self, journey: Journey) -> JourneyResponse:
        polyline: list[list[float]] = []
        if journey.polyline_json:
            try:
                polyline = json.loads(journey.polyline_json)
            except ValueError:
                polyline = []
        return JourneyResponse(
            id=journey.id,
            user_id=journey.user_id,
            origin_label=journey.origin_label,
            origin_lat=journey.origin_lat,
            origin_lng=journey.origin_lng,
            destination_label=journey.destination_label,
            destination_lat=journey.destination_lat,
            destination_lng=journey.destination_lng,
            selected_mode=journey.selected_mode,
            journey_status=journey.journey_status,
            distance_km=journey.distance_km,
            duration_minutes=journey.duration_minutes,
            route_source=journey.route_source,
            polyline=polyline,
            is_shared=journey.is_shared,
            share_token=journey.share_token,
            started_at=journey.started_at,
            completed_at=journey.completed_at,
            created_at=journey.created_at,
        )

    def list_journeys(self, user_id: int) -> list[JourneyResponse]:
        items = self.repo.list_journeys(user_id)
        return [self._serialize_journey(item) for item in items]

    def create_journey(
        self, user_id: int, payload: JourneyCreateRequest
    ) -> JourneyResponse:
        normalized_mode = MODE_DISPLAY_MAP.get(
            payload.selected_mode.lower(), payload.selected_mode
        )
        journey = self.repo.create_journey_with_trip(
            user_id=user_id,
            origin_label=payload.origin_label,
            origin_lat=payload.origin_lat,
            origin_lng=payload.origin_lng,
            destination_label=payload.destination_label,
            destination_lat=payload.destination_lat,
            destination_lng=payload.destination_lng,
            selected_mode=normalized_mode,
            journey_status=payload.journey_status,
            distance_km=payload.distance_km,
            duration_minutes=payload.duration_minutes,
            route_source=payload.route_source,
            polyline_json=json.dumps(payload.polyline) if payload.polyline else None,
        )
        return self._serialize_journey(journey)

    def update_status(
        self, user_id: int, journey_id: int, new_status: str
    ) -> JourneyResponse:
        journey = self.repo.get_journey(journey_id, user_id)
        if journey is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Journey not found.",
            )
        if journey.journey_status in {"Completed", "Cancelled"} and new_status != journey.journey_status:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Journey is already {journey.journey_status} and cannot transition to {new_status}.",
            )
        updated = self.repo.update_status(journey, new_status)
        return self._serialize_journey(updated)

    def share_journey(self, user_id: int, journey_id: int) -> JourneyShareResponse:
        journey = self.repo.get_journey(journey_id, user_id)
        if journey is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Journey not found.",
            )
        token = journey.share_token or secrets.token_urlsafe(24)
        updated = self.repo.mark_shared(journey, token)
        return JourneyShareResponse(
            journey=self._serialize_journey(updated),
            share_path=f"/api/journeys/shared/{token}",
            message="Journey sharing enabled and Parent Arrival Buddy status updated.",
        )

    def get_shared_journey(self, share_token: str) -> SharedJourneyPublicResponse:
        journey = self.repo.get_by_share_token(share_token)
        if journey is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shared journey link not found or expired.",
            )
        if journey.journey_status in {"Completed", "Cancelled"}:
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Shared journey link has expired after trip completion.",
            )
        polyline: list[list[float]] = []
        if journey.polyline_json:
            try:
                polyline = json.loads(journey.polyline_json)
            except ValueError:
                polyline = []
        return SharedJourneyPublicResponse(
            origin_label=journey.origin_label,
            origin_lat=journey.origin_lat,
            origin_lng=journey.origin_lng,
            destination_label=journey.destination_label,
            destination_lat=journey.destination_lat,
            destination_lng=journey.destination_lng,
            selected_mode=journey.selected_mode,
            journey_status=journey.journey_status,
            distance_km=journey.distance_km,
            duration_minutes=journey.duration_minutes,
            polyline=polyline,
            started_at=journey.started_at,
            completed_at=journey.completed_at,
        )

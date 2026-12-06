from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.transport import (
    BusStopResponse,
    GtfsRouteSearchItem,
    GtfsStopResponse,
    LiveBusOverviewResponse,
    LiveRouteDetailResponse,
    SaveBusRouteRequest,
    SavedBusRouteResponse,
    TransportRouteDetailResponse,
    TransportSearchResponse,
)
from app.services.mtc_realtime_service import get_mtc_realtime_service
from app.services.transport_adapter import DatabaseDemonstrationTransportAdapter

router = APIRouter(prefix="/transport", tags=["RIDE Bus Finder"])


@router.get(
    "/stops",
    response_model=list[BusStopResponse],
    summary="Search Chennai bus stops and suggestions",
)
def search_stops(
    q: str = Query(default="", max_length=120),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BusStopResponse]:
    return DatabaseDemonstrationTransportAdapter(db).search_stops(q)


@router.get(
    "/routes/search",
    response_model=TransportSearchResponse,
    summary="Find Chennai MTC bus routes and transfer alternatives between stops",
)
def search_routes(
    origin: str = Query(..., min_length=2, max_length=140),
    destination: str = Query(..., min_length=2, max_length=140),
    service_type: str | None = Query(default=None, max_length=40),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransportSearchResponse:
    return DatabaseDemonstrationTransportAdapter(db).search_routes(
        origin, destination, service_type=service_type
    )


@router.get(
    "/routes/{route_id}",
    response_model=TransportRouteDetailResponse,
    summary="Get full stop list and details for an MTC bus route",
)
def get_route_details(
    route_id: int,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransportRouteDetailResponse:
    return DatabaseDemonstrationTransportAdapter(db).get_route_details(route_id)


@router.get(
    "/saved-routes",
    response_model=list[SavedBusRouteResponse],
    summary="List saved MTC bus routes for the authenticated student",
)
def list_saved_routes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SavedBusRouteResponse]:
    return DatabaseDemonstrationTransportAdapter(db).list_saved_routes(current_user.id)


@router.post(
    "/saved-routes",
    response_model=SavedBusRouteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Bookmark a bus route for quick access",
)
def save_route(
    payload: SaveBusRouteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedBusRouteResponse:
    return DatabaseDemonstrationTransportAdapter(db).save_route(current_user.id, payload)


@router.delete(
    "/saved-routes/{route_id}",
    response_model=MessageResponse,
    summary="Remove a bookmarked bus route",
)
def delete_saved_route(
    route_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    DatabaseDemonstrationTransportAdapter(db).delete_saved_route(
        current_user.id, route_id
    )
    return MessageResponse(message="Saved route removed.")


@router.get(
    "/live/overview",
    response_model=LiveBusOverviewResponse,
    summary="Get cached real-time Chennai MTC buses matched with static GTFS routes",
)
def get_live_bus_overview(
    route_number: str | None = Query(default=None, max_length=40),
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_km: float = Query(default=4.0, ge=0.5, le=30.0),
    include_unmatched: bool = Query(default=False),
    limit: int = Query(default=120, ge=1, le=300),
    force_refresh: bool = Query(default=False),
    _current_user: User = Depends(get_current_user),
) -> LiveBusOverviewResponse:
    return get_mtc_realtime_service().get_live_overview(
        route_number=route_number,
        lat=lat,
        lng=lng,
        radius_km=radius_km,
        include_unmatched=include_unmatched,
        limit=limit,
        force_refresh=force_refresh,
    )


@router.get(
    "/live/routes/{route_code}",
    response_model=LiveRouteDetailResponse,
    summary="Get static GTFS route shape/stops alongside live matching MTC vehicles",
)
def get_live_route_details(
    route_code: str,
    direction_id: int | None = Query(default=None, ge=0, le=1),
    _current_user: User = Depends(get_current_user),
) -> LiveRouteDetailResponse:
    detail = get_mtc_realtime_service().get_live_route_detail(
        route_code, direction_id=direction_id
    )
    if detail is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No GTFS or live data found for MTC route '{route_code}'.",
        )
    return detail


@router.get(
    "/gtfs/stops",
    response_model=list[GtfsStopResponse],
    summary="Search static MTC GTFS bus stops",
)
def search_gtfs_stops(
    q: str = Query(default="", max_length=120),
    limit: int = Query(default=12, ge=1, le=50),
    _current_user: User = Depends(get_current_user),
) -> list[GtfsStopResponse]:
    return get_mtc_realtime_service().search_gtfs_stops(q, limit=limit)


@router.get(
    "/gtfs/routes/search",
    response_model=list[GtfsRouteSearchItem],
    summary="Search static MTC GTFS scheduled routes between stops (fallback when RT unavailable)",
)
def search_gtfs_routes(
    origin: str = Query(..., min_length=2, max_length=140),
    destination: str = Query(..., min_length=2, max_length=140),
    limit: int = Query(default=10, ge=1, le=30),
    _current_user: User = Depends(get_current_user),
) -> list[GtfsRouteSearchItem]:
    return get_mtc_realtime_service().search_gtfs_routes(
        origin, destination, limit=limit
    )

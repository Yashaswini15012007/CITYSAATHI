from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.journey import (
    JourneyCreateRequest,
    JourneyPlanRequest,
    JourneyPlanResponse,
    JourneyResponse,
    JourneyShareResponse,
    JourneyStatusPatchRequest,
    PlaceCandidate,
    SharedJourneyPublicResponse,
)
from app.services.journey_service import JourneyService
from app.tracking.rate_limiter import public_tracking_rate_limiter

router = APIRouter(prefix="/journeys", tags=["ARRIVE Journeys"])


@router.get(
    "/places",
    response_model=list[PlaceCandidate],
    summary="Search Chennai transit hubs and OpenStreetMap places",
)
def search_places(
    q: str = Query(default="", max_length=150),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PlaceCandidate]:
    return JourneyService(db).search_places(q)


@router.post(
    "/plan",
    response_model=JourneyPlanResponse,
    summary="Compute arrival route and verified transport alternatives",
)
def plan_journey(
    payload: JourneyPlanRequest,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> JourneyPlanResponse:
    return JourneyService(db).plan_journey(payload)


@router.get(
    "",
    response_model=list[JourneyResponse],
    summary="List previous ARRIVE journeys for the authenticated student",
)
def list_journeys(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[JourneyResponse]:
    return JourneyService(db).list_journeys(current_user.id)


@router.post(
    "",
    response_model=JourneyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save or start an arrival journey",
)
def create_journey(
    payload: JourneyCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> JourneyResponse:
    return JourneyService(db).create_journey(current_user.id, payload)


@router.patch(
    "/{journey_id}/status",
    response_model=JourneyResponse,
    summary="Start, complete, or cancel an existing journey",
)
def update_journey_status(
    journey_id: int,
    payload: JourneyStatusPatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> JourneyResponse:
    return JourneyService(db).update_status(
        current_user.id, journey_id, payload.journey_status
    )


@router.post(
    "/{journey_id}/share",
    response_model=JourneyShareResponse,
    summary="Share a journey and activate Parent Arrival Buddy status",
)
def share_journey(
    journey_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> JourneyShareResponse:
    return JourneyService(db).share_journey(current_user.id, journey_id)


@router.get(
    "/shared/{share_token}",
    response_model=SharedJourneyPublicResponse,
    summary="Fetch a shared arrival journey summary by token",
)
def get_shared_journey(
    share_token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> SharedJourneyPublicResponse:
    client_ip = request.client.host if request.client else "unknown"
    if not public_tracking_rate_limiter.allow(f"public-journey:{client_ip}"):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many shared journey lookups. Please wait a moment.",
        )
    return JourneyService(db).get_shared_journey(share_token)

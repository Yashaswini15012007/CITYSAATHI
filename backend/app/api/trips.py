from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.companion import (
    TripCreateRequest,
    TripResponse,
    TripStatusUpdateRequest,
)
from app.services.companion_service import CompanionService

router = APIRouter(prefix="/trips", tags=["Trip History"])


@router.get(
    "",
    response_model=list[TripResponse],
    summary="List journey history for the authenticated student",
)
def list_trips(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TripResponse]:
    return CompanionService(db).list_trips(
        current_user.id, status_filter=status_filter, search=search
    )


@router.post(
    "",
    response_model=TripResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record a planned or completed journey",
)
def create_trip(
    payload: TripCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TripResponse:
    return CompanionService(db).create_trip(current_user.id, payload)


@router.patch(
    "/{trip_id}",
    response_model=TripResponse,
    summary="Update a journey's status",
)
def update_trip_status(
    trip_id: int,
    payload: TripStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TripResponse:
    return CompanionService(db).update_trip_status(
        current_user.id, trip_id, payload.journey_status
    )

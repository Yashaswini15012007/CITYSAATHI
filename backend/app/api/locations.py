from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.companion import (
    SavedLocationCreate,
    SavedLocationResponse,
    SavedLocationUpdate,
)
from app.services.companion_service import CompanionService

router = APIRouter(prefix="/locations", tags=["Saved Locations"])


@router.get(
    "",
    response_model=list[SavedLocationResponse],
    summary="List saved locations for the authenticated student",
)
def list_locations(
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SavedLocationResponse]:
    return CompanionService(db).list_locations(
        current_user.id, category=category, search=search
    )


@router.post(
    "",
    response_model=SavedLocationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a new saved location",
)
def create_location(
    payload: SavedLocationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedLocationResponse:
    return CompanionService(db).create_location(current_user.id, payload)


@router.put(
    "/{location_id}",
    response_model=SavedLocationResponse,
    summary="Update a saved location",
)
def update_location(
    location_id: int,
    payload: SavedLocationUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedLocationResponse:
    return CompanionService(db).update_location(current_user.id, location_id, payload)


@router.delete(
    "/{location_id}",
    response_model=MessageResponse,
    summary="Delete a saved location",
)
def delete_location(
    location_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    CompanionService(db).delete_location(current_user.id, location_id)
    return MessageResponse(message="Saved location deleted.")

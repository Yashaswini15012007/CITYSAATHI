from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.tracking import (
    ParentShareSessionResponse,
    ParentTrackingStatusView,
    PublicParentTrackingResponse,
    StartParentShareRequest,
    UpdateSharedLocationRequest,
)
from app.tracking.service import TrackingService

router = APIRouter(prefix="/tracking", tags=["Parent Arrival Buddy"])


@router.get(
    "/status",
    response_model=ParentTrackingStatusView,
    summary="Get student's current Parent Arrival Buddy sharing session",
)
def get_tracking_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParentTrackingStatusView:
    return TrackingService(db).get_status(current_user.id)


@router.post(
    "/share/start",
    response_model=ParentShareSessionResponse,
    summary="Opt-in to start journey location sharing and create a unique parent link",
)
def start_parent_sharing(
    payload: StartParentShareRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParentShareSessionResponse:
    return TrackingService(db).start_sharing(current_user.id, payload)


@router.post(
    "/share/location",
    response_model=ParentShareSessionResponse,
    summary="Update latest shared location while journey sharing is active",
)
def update_shared_location(
    payload: UpdateSharedLocationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParentShareSessionResponse:
    return TrackingService(db).update_location(current_user.id, payload)


@router.post(
    "/share/stop",
    response_model=ParentShareSessionResponse,
    summary="Stop sharing location and revoke parent tracking link",
)
def stop_parent_sharing(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParentShareSessionResponse:
    return TrackingService(db).stop_sharing(current_user.id)


@router.post(
    "/share/complete",
    response_model=ParentShareSessionResponse,
    summary="Complete the journey and stop location sharing",
)
def complete_shared_journey(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParentShareSessionResponse:
    return TrackingService(db).complete_journey(current_user.id)


@router.get(
    "/public/{share_token}",
    response_model=PublicParentTrackingResponse,
    summary="Public read-only tracking view for parents (rate-limited, no account required)",
)
def get_public_tracking_view(
    share_token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> PublicParentTrackingResponse:
    client_ip = request.client.host if request.client else "unknown"
    return TrackingService(db).get_public_view(share_token, client_ip=client_ip)

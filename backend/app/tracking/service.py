from datetime import datetime, timedelta, timezone
import secrets

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.tracking import ParentShareSession
from app.repositories.tracking_repository import TrackingRepository, ensure_utc
from app.schemas.tracking import (
    ParentShareSessionResponse,
    ParentTrackingStatusView,
    PublicParentTrackingResponse,
    StartParentShareRequest,
    UpdateSharedLocationRequest,
)
from app.tracking.rate_limiter import public_tracking_rate_limiter


class TrackingService:
    """Manages opt-in Parent Arrival Buddy sharing, expiry, privacy, and completion."""

    def __init__(self, db: Session) -> None:
        self.repo = TrackingRepository(db)

    def _serialize_session(
        self, session: ParentShareSession
    ) -> ParentShareSessionResponse:
        share_path = f"/track/{session.share_token}" if session.share_token else None
        return ParentShareSessionResponse(
            id=session.id,
            journey_id=session.journey_id,
            student_display_name=session.student_display_name,
            starting_point=session.starting_point,
            destination=session.destination,
            origin_lat=session.origin_lat,
            origin_lng=session.origin_lng,
            dest_lat=session.dest_lat,
            dest_lng=session.dest_lng,
            journey_status=session.journey_status,
            share_token=session.share_token,
            share_path=share_path,
            is_active=session.is_active,
            expires_at=session.expires_at,
            latest_lat=session.latest_lat,
            latest_lng=session.latest_lng,
            latest_location_label=session.latest_location_label,
            last_updated_at=session.last_updated_at,
            stopped_at=session.stopped_at,
            completed_at=session.completed_at,
        )

    def get_status(self, user_id: int) -> ParentTrackingStatusView:
        session = self.repo.get_latest_session_for_user(user_id)
        if session is None:
            return ParentTrackingStatusView(active_session=None)

        if session.is_active and ensure_utc(session.expires_at) <= datetime.now(timezone.utc):
            session = self.repo.stop_session(session, mark_completed=False)

        return ParentTrackingStatusView(
            active_session=self._serialize_session(session)
        )

    def start_sharing(
        self, user_id: int, payload: StartParentShareRequest
    ) -> ParentShareSessionResponse:
        if not payload.opt_in_confirmed:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Explicit opt-in confirmation is required before sharing location.",
            )

        origin_lat = payload.origin_lat
        origin_lng = payload.origin_lng
        dest_lat = payload.dest_lat
        dest_lng = payload.dest_lng
        starting_point = payload.starting_point
        destination = payload.destination

        if payload.journey_id is not None:
            journey = self.repo.get_journey(payload.journey_id, user_id)
            if journey is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Associated journey not found.",
                )
            if journey.journey_status in {"Completed", "Cancelled"}:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Cannot share a {journey.journey_status.lower()} journey.",
                )
            origin_lat = origin_lat if origin_lat is not None else journey.origin_lat
            origin_lng = origin_lng if origin_lng is not None else journey.origin_lng
            dest_lat = dest_lat if dest_lat is not None else journey.destination_lat
            dest_lng = dest_lng if dest_lng is not None else journey.destination_lng
            starting_point = journey.origin_label
            destination = journey.destination_label

        token = secrets.token_urlsafe(32)
        expires_at = datetime.now(timezone.utc) + timedelta(
            minutes=payload.expires_in_minutes
        )

        session = self.repo.create_share_session(
            user_id=user_id,
            journey_id=payload.journey_id,
            student_display_name=payload.student_display_name,
            starting_point=starting_point,
            destination=destination,
            origin_lat=origin_lat,
            origin_lng=origin_lng,
            dest_lat=dest_lat,
            dest_lng=dest_lng,
            share_token=token,
            expires_at=expires_at,
        )
        return self._serialize_session(session)

    def update_location(
        self, user_id: int, payload: UpdateSharedLocationRequest
    ) -> ParentShareSessionResponse:
        session = self.repo.get_latest_session_for_user(user_id)
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No sharing session exists. Enable sharing first.",
            )
        if session.journey_status == "Completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Journey is completed; location updates are permanently stopped.",
            )
        if not session.is_active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Location sharing is currently stopped.",
            )
        if ensure_utc(session.expires_at) <= datetime.now(timezone.utc):
            self.repo.stop_session(session, mark_completed=False)
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Sharing link has expired.",
            )

        updated = self.repo.update_location(
            session,
            latitude=payload.latitude,
            longitude=payload.longitude,
            location_label=payload.location_label,
        )
        return self._serialize_session(updated)

    def stop_sharing(self, user_id: int) -> ParentShareSessionResponse:
        session = self.repo.get_active_session_for_user(user_id)
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No active location sharing session found.",
            )
        stopped = self.repo.stop_session(session, mark_completed=False)
        return self._serialize_session(stopped)

    def complete_journey(self, user_id: int) -> ParentShareSessionResponse:
        session = self.repo.get_latest_session_for_user(user_id)
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No sharing session found to complete.",
            )
        completed = self.repo.stop_session(session, mark_completed=True)
        return self._serialize_session(completed)

    def get_public_view(
        self, share_token: str, *, client_ip: str
    ) -> PublicParentTrackingResponse:
        if not public_tracking_rate_limiter.allow(f"public-track:{client_ip}"):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many tracking requests. Please wait a moment.",
            )

        session = self.repo.get_by_token(share_token)
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invalid or revoked parent tracking link.",
            )

        if not session.is_active:
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Location sharing has stopped for this journey.",
            )

        if ensure_utc(session.expires_at) <= datetime.now(timezone.utc):
            self.repo.stop_session(session, mark_completed=False)
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="This parent tracking link has expired.",
            )

        return PublicParentTrackingResponse(
            student_display_name=session.student_display_name,
            starting_point=session.starting_point,
            destination=session.destination,
            origin_lat=session.origin_lat,
            origin_lng=session.origin_lng,
            dest_lat=session.dest_lat,
            dest_lng=session.dest_lng,
            latest_lat=session.latest_lat,
            latest_lng=session.latest_lng,
            latest_location_label=session.latest_location_label,
            journey_status=session.journey_status,
            is_active=session.is_active,
            last_updated_at=session.last_updated_at,
            expires_at=session.expires_at,
        )

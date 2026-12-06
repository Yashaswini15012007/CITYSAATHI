from datetime import datetime, timezone

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.companion import ParentTrackingStatus, TripHistory
from app.models.journey import Journey
from app.models.tracking import ParentShareSession


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class TrackingRepository:
    """Data-access layer for Parent Arrival Buddy sharing sessions."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_latest_session_for_user(self, user_id: int) -> ParentShareSession | None:
        stmt = (
            select(ParentShareSession)
            .where(ParentShareSession.user_id == user_id)
            .order_by(desc(ParentShareSession.created_at), desc(ParentShareSession.id))
        )
        return self.db.scalar(stmt)

    def get_active_session_for_user(self, user_id: int) -> ParentShareSession | None:
        stmt = (
            select(ParentShareSession)
            .where(
                ParentShareSession.user_id == user_id,
                ParentShareSession.is_active.is_(True),
            )
            .order_by(desc(ParentShareSession.created_at), desc(ParentShareSession.id))
        )
        return self.db.scalar(stmt)

    def get_by_token(self, share_token: str) -> ParentShareSession | None:
        stmt = select(ParentShareSession).where(
            ParentShareSession.share_token == share_token
        )
        return self.db.scalar(stmt)

    def get_journey(self, journey_id: int, user_id: int) -> Journey | None:
        stmt = select(Journey).where(
            Journey.id == journey_id,
            Journey.user_id == user_id,
        )
        return self.db.scalar(stmt)

    def _sync_parent_status(
        self,
        *,
        user_id: int,
        is_active: bool,
        checkpoint: str | None,
    ) -> None:
        status_row = self.db.scalar(
            select(ParentTrackingStatus).where(ParentTrackingStatus.user_id == user_id)
        )
        if status_row is None:
            status_row = ParentTrackingStatus(
                user_id=user_id,
                is_active=is_active,
                last_checkpoint=checkpoint[:180] if checkpoint else None,
            )
        else:
            status_row.is_active = is_active
            if checkpoint is not None:
                status_row.last_checkpoint = checkpoint[:180]
        self.db.add(status_row)

    def deactivate_active_sessions(self, user_id: int) -> None:
        now = datetime.now(timezone.utc)
        rows = list(
            self.db.scalars(
                select(ParentShareSession).where(
                    ParentShareSession.user_id == user_id,
                    ParentShareSession.is_active.is_(True),
                )
            ).all()
        )
        for row in rows:
            row.is_active = False
            row.stopped_at = now
            row.share_token = None
            row.latest_lat = None
            row.latest_lng = None
            row.latest_location_label = None
            self.db.add(row)
        self.db.flush()

    def create_share_session(
        self,
        *,
        user_id: int,
        journey_id: int | None,
        student_display_name: str,
        starting_point: str,
        destination: str,
        origin_lat: float | None,
        origin_lng: float | None,
        dest_lat: float | None,
        dest_lng: float | None,
        share_token: str,
        expires_at: datetime,
    ) -> ParentShareSession:
        now = datetime.now(timezone.utc)
        self.deactivate_active_sessions(user_id)

        session = ParentShareSession(
            user_id=user_id,
            journey_id=journey_id,
            student_display_name=student_display_name,
            starting_point=starting_point,
            destination=destination,
            origin_lat=origin_lat,
            origin_lng=origin_lng,
            dest_lat=dest_lat,
            dest_lng=dest_lng,
            journey_status="In Progress",
            share_token=share_token,
            is_active=True,
            expires_at=expires_at,
            latest_lat=origin_lat,
            latest_lng=origin_lng,
            latest_location_label=starting_point if origin_lat is not None else None,
            last_updated_at=now,
        )
        self.db.add(session)

        if journey_id is not None:
            journey = self.get_journey(journey_id, user_id)
            if journey is not None:
                journey.journey_status = "In Progress"
                journey.is_shared = True
                if journey.started_at is None:
                    journey.started_at = now
                self.db.add(journey)
                if journey.trip_history_id is not None:
                    trip = self.db.get(TripHistory, journey.trip_history_id)
                    if trip is not None:
                        trip.journey_status = "In Progress"
                        self.db.add(trip)

        self._sync_parent_status(
            user_id=user_id,
            is_active=True,
            checkpoint=f"Sharing active: {starting_point} -> {destination}",
        )
        self.db.commit()
        self.db.refresh(session)
        return session

    def update_location(
        self,
        session: ParentShareSession,
        *,
        latitude: float,
        longitude: float,
        location_label: str | None,
    ) -> ParentShareSession:
        now = datetime.now(timezone.utc)
        session.latest_lat = latitude
        session.latest_lng = longitude
        session.latest_location_label = location_label
        session.last_updated_at = now
        self.db.add(session)

        self._sync_parent_status(
            user_id=session.user_id,
            is_active=True,
            checkpoint=location_label or f"Location ping ({latitude:.4f}, {longitude:.4f})",
        )
        self.db.commit()
        self.db.refresh(session)
        return session

    def stop_session(
        self, session: ParentShareSession, *, mark_completed: bool = False
    ) -> ParentShareSession:
        now = datetime.now(timezone.utc)
        session.is_active = False
        session.stopped_at = now
        # Invalidate token & purge retained live location coordinates on stop/completion
        session.share_token = None
        session.latest_lat = None
        session.latest_lng = None
        session.latest_location_label = None

        if mark_completed:
            session.journey_status = "Completed"
            session.completed_at = now
            if session.journey_id is not None:
                journey = self.get_journey(session.journey_id, session.user_id)
                if journey is not None:
                    journey.journey_status = "Completed"
                    journey.completed_at = now
                    journey.is_shared = False
                    self.db.add(journey)
                    if journey.trip_history_id is not None:
                        trip = self.db.get(TripHistory, journey.trip_history_id)
                        if trip is not None:
                            trip.journey_status = "Completed"
                            self.db.add(trip)
            else:
                trip = TripHistory(
                    user_id=session.user_id,
                    journey_date=session.created_at or now,
                    starting_point=session.starting_point,
                    destination=session.destination,
                    transport_mode="Tracked Arrival",
                    journey_status="Completed",
                    notes="Completed via Parent Arrival Buddy tracking",
                )
                self.db.add(trip)

        self._sync_parent_status(
            user_id=session.user_id,
            is_active=False,
            checkpoint=(
                f"Arrived at {session.destination}"
                if mark_completed
                else "Sharing stopped by student"
            ),
        )
        self.db.add(session)
        self.db.commit()
        self.db.refresh(session)
        return session

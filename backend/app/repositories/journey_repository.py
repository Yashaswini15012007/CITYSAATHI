from datetime import datetime, timezone

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.companion import ParentTrackingStatus, TripHistory
from app.models.journey import Journey


class JourneyRepository:
    """Data-access layer for persisted ARRIVE journeys and synced trip records."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_journeys(self, user_id: int, limit: int = 20) -> list[Journey]:
        stmt = (
            select(Journey)
            .where(Journey.user_id == user_id)
            .order_by(desc(Journey.created_at), desc(Journey.id))
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def get_journey(self, journey_id: int, user_id: int) -> Journey | None:
        stmt = select(Journey).where(
            Journey.id == journey_id,
            Journey.user_id == user_id,
        )
        return self.db.scalar(stmt)

    def get_by_share_token(self, share_token: str) -> Journey | None:
        stmt = select(Journey).where(
            Journey.share_token == share_token,
            Journey.is_shared.is_(True),
        )
        return self.db.scalar(stmt)

    def create_journey_with_trip(
        self,
        *,
        user_id: int,
        origin_label: str,
        origin_lat: float,
        origin_lng: float,
        destination_label: str,
        destination_lat: float,
        destination_lng: float,
        selected_mode: str,
        journey_status: str,
        distance_km: float | None,
        duration_minutes: float | None,
        route_source: str | None,
        polyline_json: str | None,
    ) -> Journey:
        now = datetime.now(timezone.utc)
        trip = TripHistory(
            user_id=user_id,
            journey_date=now,
            starting_point=origin_label,
            destination=destination_label,
            transport_mode=selected_mode,
            journey_status=journey_status,
            notes=route_source,
        )
        self.db.add(trip)
        self.db.flush()

        journey = Journey(
            user_id=user_id,
            trip_history_id=trip.id,
            origin_label=origin_label,
            origin_lat=origin_lat,
            origin_lng=origin_lng,
            destination_label=destination_label,
            destination_lat=destination_lat,
            destination_lng=destination_lng,
            selected_mode=selected_mode,
            journey_status=journey_status,
            distance_km=distance_km,
            duration_minutes=duration_minutes,
            route_source=route_source,
            polyline_json=polyline_json,
            started_at=now if journey_status == "In Progress" else None,
        )
        self.db.add(journey)
        self.db.commit()
        self.db.refresh(journey)
        return journey

    def update_status(self, journey: Journey, new_status: str) -> Journey:
        from app.models.tracking import ParentShareSession

        now = datetime.now(timezone.utc)
        journey.journey_status = new_status
        if new_status == "In Progress" and journey.started_at is None:
            journey.started_at = now
        if new_status == "Completed":
            if journey.started_at is None:
                journey.started_at = now
            journey.completed_at = now

        if journey.trip_history_id is not None:
            trip = self.db.get(TripHistory, journey.trip_history_id)
            if trip is not None:
                trip.journey_status = new_status
                self.db.add(trip)

        if new_status in {"Completed", "Cancelled"}:
            active_sessions = list(
                self.db.scalars(
                    select(ParentShareSession).where(
                        ParentShareSession.journey_id == journey.id,
                        ParentShareSession.user_id == journey.user_id,
                        ParentShareSession.is_active.is_(True),
                    )
                ).all()
            )
            for share_sess in active_sessions:
                share_sess.is_active = False
                share_sess.stopped_at = now
                share_sess.share_token = None
                share_sess.latest_lat = None
                share_sess.latest_lng = None
                share_sess.latest_location_label = None
                if new_status == "Completed":
                    share_sess.journey_status = "Completed"
                    share_sess.completed_at = now
                self.db.add(share_sess)
            if active_sessions:
                tracking = self.db.scalar(
                    select(ParentTrackingStatus).where(
                        ParentTrackingStatus.user_id == journey.user_id
                    )
                )
                if tracking is not None:
                    tracking.is_active = False
                    tracking.last_checkpoint = (
                        f"Arrived at {journey.destination_label}"
                        if new_status == "Completed"
                        else "Journey cancelled by student"
                    )[:180]
                    self.db.add(tracking)

        self.db.add(journey)
        self.db.commit()
        self.db.refresh(journey)
        return journey

    def mark_shared(self, journey: Journey, share_token: str) -> Journey:
        journey.is_shared = True
        journey.share_token = share_token
        self.db.add(journey)

        tracking = self.db.scalar(
            select(ParentTrackingStatus).where(
                ParentTrackingStatus.user_id == journey.user_id
            )
        )
        checkpoint = (
            f"ARRIVE ({journey.journey_status}): "
            f"{journey.origin_label} -> {journey.destination_label}"
        )[:180]
        if tracking is None:
            tracking = ParentTrackingStatus(
                user_id=journey.user_id,
                is_active=True,
                last_checkpoint=checkpoint,
            )
        else:
            tracking.is_active = True
            tracking.last_checkpoint = checkpoint
        self.db.add(tracking)

        self.db.commit()
        self.db.refresh(journey)
        return journey

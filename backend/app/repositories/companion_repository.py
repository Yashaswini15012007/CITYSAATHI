from datetime import datetime, timezone

from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session

from app.models.companion import (
    FirstWeekProgress,
    ParentTrackingStatus,
    SavedLocation,
    TripHistory,
)


class CompanionRepository:
    """Data-access layer for SavedLocation, TripHistory, FirstWeekProgress, and ParentTrackingStatus."""

    def __init__(self, db: Session) -> None:
        self.db = db

    # --- Saved Locations ---
    def list_locations(
        self,
        user_id: int,
        *,
        category: str | None = None,
        search: str | None = None,
    ) -> list[SavedLocation]:
        stmt = select(SavedLocation).where(SavedLocation.user_id == user_id)
        if category and category != "All":
            stmt = stmt.where(SavedLocation.category == category)
        if search and search.strip():
            term = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    SavedLocation.name.ilike(term),
                    SavedLocation.address.ilike(term),
                    SavedLocation.category.ilike(term),
                )
            )
        stmt = stmt.order_by(desc(SavedLocation.updated_at))
        return list(self.db.scalars(stmt).all())

    def get_location(self, location_id: int, user_id: int) -> SavedLocation | None:
        stmt = select(SavedLocation).where(
            SavedLocation.id == location_id,
            SavedLocation.user_id == user_id,
        )
        return self.db.scalar(stmt)

    def create_location(
        self,
        *,
        user_id: int,
        name: str,
        category: str,
        address: str,
        latitude: float | None,
        longitude: float | None,
        notes: str | None,
    ) -> SavedLocation:
        item = SavedLocation(
            user_id=user_id,
            name=name,
            category=category,
            address=address,
            latitude=latitude,
            longitude=longitude,
            notes=notes,
        )
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)
        return item

    def update_location(
        self,
        item: SavedLocation,
        *,
        name: str,
        category: str,
        address: str,
        latitude: float | None,
        longitude: float | None,
        notes: str | None,
    ) -> SavedLocation:
        item.name = name
        item.category = category
        item.address = address
        item.latitude = latitude
        item.longitude = longitude
        item.notes = notes
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)
        return item

    def delete_location(self, item: SavedLocation) -> None:
        self.db.delete(item)
        self.db.commit()

    # --- Trip History ---
    def list_trips(
        self,
        user_id: int,
        *,
        status: str | None = None,
        search: str | None = None,
        limit: int | None = None,
    ) -> list[TripHistory]:
        stmt = select(TripHistory).where(TripHistory.user_id == user_id)
        if status and status != "All":
            stmt = stmt.where(TripHistory.journey_status == status)
        if search and search.strip():
            term = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    TripHistory.starting_point.ilike(term),
                    TripHistory.destination.ilike(term),
                    TripHistory.transport_mode.ilike(term),
                )
            )
        stmt = stmt.order_by(desc(TripHistory.journey_date), desc(TripHistory.id))
        if limit is not None:
            stmt = stmt.limit(limit)
        return list(self.db.scalars(stmt).all())

    def get_trip(self, trip_id: int, user_id: int) -> TripHistory | None:
        stmt = select(TripHistory).where(
            TripHistory.id == trip_id,
            TripHistory.user_id == user_id,
        )
        return self.db.scalar(stmt)

    def create_trip(
        self,
        *,
        user_id: int,
        journey_date: datetime,
        starting_point: str,
        destination: str,
        transport_mode: str,
        journey_status: str,
        notes: str | None,
    ) -> TripHistory:
        trip = TripHistory(
            user_id=user_id,
            journey_date=journey_date,
            starting_point=starting_point,
            destination=destination,
            transport_mode=transport_mode,
            journey_status=journey_status,
            notes=notes,
        )
        self.db.add(trip)
        self.db.commit()
        self.db.refresh(trip)
        return trip

    def update_trip_status(self, trip: TripHistory, journey_status: str) -> TripHistory:
        from app.models.journey import Journey

        trip.journey_status = journey_status
        self.db.add(trip)

        linked_journeys = list(
            self.db.scalars(
                select(Journey).where(
                    Journey.trip_history_id == trip.id,
                    Journey.user_id == trip.user_id,
                )
            ).all()
        )
        now = datetime.now(timezone.utc)
        for linked in linked_journeys:
            linked.journey_status = journey_status
            if journey_status == "In Progress" and linked.started_at is None:
                linked.started_at = now
            if journey_status == "Completed" and linked.completed_at is None:
                linked.completed_at = now
            self.db.add(linked)

        self.db.commit()
        self.db.refresh(trip)
        return trip

    # --- First-Week Progress ---
    def list_first_week_progress(self, user_id: int) -> list[FirstWeekProgress]:
        stmt = select(FirstWeekProgress).where(FirstWeekProgress.user_id == user_id)
        return list(self.db.scalars(stmt).all())

    def upsert_first_week_task(
        self,
        *,
        user_id: int,
        day_key: str,
        task_key: str,
        completed: bool,
    ) -> FirstWeekProgress:
        stmt = select(FirstWeekProgress).where(
            FirstWeekProgress.user_id == user_id,
            FirstWeekProgress.task_key == task_key,
        )
        record = self.db.scalar(stmt)
        now = datetime.now(timezone.utc) if completed else None
        if record is None:
            record = FirstWeekProgress(
                user_id=user_id,
                day_key=day_key,
                task_key=task_key,
                completed=completed,
                completed_at=now,
            )
        else:
            record.completed = completed
            record.completed_at = now
        self.db.add(record)
        self.db.commit()
        self.db.refresh(record)
        return record

    # --- Parent Tracking Status & Real Aggregated Travel Statistics ---
    def get_parent_tracking_status(self, user_id: int) -> ParentTrackingStatus | None:
        stmt = select(ParentTrackingStatus).where(
            ParentTrackingStatus.user_id == user_id
        )
        return self.db.scalar(stmt)

    def get_travel_statistics(self, user_id: int) -> dict[str, int | float]:
        from sqlalchemy import func
        from app.models.heatmap import OverchargeReport
        from app.models.journey import Journey
        from app.models.talk import TalkMessage

        total_trips = int(
            self.db.scalar(
                select(func.count(TripHistory.id)).where(TripHistory.user_id == user_id)
            )
            or 0
        )
        completed_trips = int(
            self.db.scalar(
                select(func.count(TripHistory.id)).where(
                    TripHistory.user_id == user_id,
                    TripHistory.journey_status == "Completed",
                )
            )
            or 0
        )
        active_journeys = int(
            self.db.scalar(
                select(func.count(Journey.id)).where(
                    Journey.user_id == user_id,
                    Journey.journey_status.in_(["Planned", "In Progress"]),
                )
            )
            or 0
        )
        total_distance_km = float(
            self.db.scalar(
                select(func.coalesce(func.sum(Journey.distance_km), 0.0)).where(
                    Journey.user_id == user_id,
                    Journey.journey_status != "Cancelled",
                )
            )
            or 0.0
        )
        talk_translations_count = int(
            self.db.scalar(
                select(func.count(TalkMessage.id)).where(TalkMessage.user_id == user_id)
            )
            or 0
        )
        overcharge_reports_count = int(
            self.db.scalar(
                select(func.count(OverchargeReport.id)).where(
                    OverchargeReport.user_id == user_id
                )
            )
            or 0
        )
        community_reports_count = int(
            self.db.scalar(select(func.count(OverchargeReport.id))) or 0
        )
        return {
            "total_trips": total_trips,
            "completed_trips": completed_trips,
            "active_journeys": active_journeys,
            "total_distance_km": round(total_distance_km, 2),
            "talk_translations_count": talk_translations_count,
            "overcharge_reports_count": overcharge_reports_count,
            "community_reports_count": community_reports_count,
        }

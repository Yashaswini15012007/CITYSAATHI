from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ParentShareSession(Base):
    """Opt-in, expiring journey-sharing session for Parent Arrival Buddy."""

    __tablename__ = "parent_share_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    journey_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("journeys.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    student_display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    starting_point: Mapped[str] = mapped_column(String(180), nullable=False)
    destination: Mapped[str] = mapped_column(String(180), nullable=False)
    origin_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    origin_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    dest_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    dest_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    journey_status: Mapped[str] = mapped_column(
        String(30), default="In Progress", nullable=False
    )
    share_token: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True, index=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    # Only the latest shared location is kept, and cleared when sharing stops
    latest_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    latest_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    latest_location_label: Mapped[str | None] = mapped_column(
        String(180), nullable=True
    )
    last_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    stopped_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

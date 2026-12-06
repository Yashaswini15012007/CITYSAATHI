from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class OverchargeReport(Base):
    """Student-submitted auto overcharge report with moderation and spam fingerprint."""

    __tablename__ = "overcharge_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    # Kept strictly internal for ownership and duplicate prevention; never exposed publicly
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    location_name: Mapped[str] = mapped_column(String(140), nullable=False)
    area: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    distance_km: Mapped[float] = mapped_column(Float, nullable=False)
    estimated_fare: Mapped[float] = mapped_column(Float, nullable=False)
    driver_quoted_fare: Mapped[float] = mapped_column(Float, nullable=False)
    difference_amount: Mapped[float] = mapped_column(Float, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    moderation_status: Mapped[str] = mapped_column(
        String(30), default="unverified", nullable=False, index=True
    )
    dedup_fingerprint: Mapped[str] = mapped_column(
        String(128), nullable=False, index=True
    )
    incident_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False, index=True
    )

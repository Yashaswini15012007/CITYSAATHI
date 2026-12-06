from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class TalkMessage(Base):
    """Persisted TALK student-driver translation exchange."""

    __tablename__ = "talk_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    direction: Mapped[str] = mapped_column(String(30), nullable=False)
    source_language: Mapped[str] = mapped_column(String(30), nullable=False)
    target_language: Mapped[str] = mapped_column(String(30), nullable=False)
    original_text: Mapped[str] = mapped_column(Text, nullable=False)
    translated_text: Mapped[str] = mapped_column(Text, nullable=False)
    phonetic_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    translation_mode: Mapped[str] = mapped_column(String(30), nullable=False)
    detected_fare_amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False, index=True
    )


class TalkDailyUsage(Base):
    """Persisted daily count of successful Gemini AI translations per student in local timezone."""

    __tablename__ = "talk_daily_usage"
    __table_args__ = (UniqueConstraint("user_id", "usage_date", name="uq_talk_usage_user_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    usage_date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)
    ai_requests_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

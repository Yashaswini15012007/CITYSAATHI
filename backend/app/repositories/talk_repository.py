from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.talk import TalkDailyUsage, TalkMessage

IST_FALLBACK = timezone(timedelta(hours=5, minutes=30))


def resolve_usage_date_str(timezone_name: str = "Asia/Kolkata", now_utc: datetime | None = None) -> str:
    """Return current YYYY-MM-DD date string in the configured Chennai/local timezone."""
    current = now_utc or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    try:
        tz = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError:
        tz = IST_FALLBACK
    return current.astimezone(tz).date().isoformat()


class TalkRepository:
    """Data-access layer for persisted TALK translations and real daily AI usage counts."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def count_today_ai_usage(self, user_id: int, timezone_name: str = "Asia/Kolkata") -> int:
        usage_date = resolve_usage_date_str(timezone_name)
        stmt = select(TalkDailyUsage.ai_requests_count).where(
            TalkDailyUsage.user_id == user_id,
            TalkDailyUsage.usage_date == usage_date,
        )
        return int(self.db.scalar(stmt) or 0)

    def increment_today_ai_usage(self, user_id: int, timezone_name: str = "Asia/Kolkata") -> int:
        """Increment daily counter strictly for successful Gemini AI translation calls."""
        usage_date = resolve_usage_date_str(timezone_name)
        stmt = select(TalkDailyUsage).where(
            TalkDailyUsage.user_id == user_id,
            TalkDailyUsage.usage_date == usage_date,
        )
        row = self.db.scalar(stmt)
        if row is None:
            row = TalkDailyUsage(
                user_id=user_id,
                usage_date=usage_date,
                ai_requests_count=1,
            )
            self.db.add(row)
        else:
            row.ai_requests_count += 1
        self.db.commit()
        self.db.refresh(row)
        return row.ai_requests_count

    def create_message(
        self,
        *,
        user_id: int,
        direction: str,
        source_language: str,
        target_language: str,
        original_text: str,
        translated_text: str,
        phonetic_text: str | None,
        translation_mode: str,
        detected_fare_amount: float | None,
    ) -> TalkMessage:
        msg = TalkMessage(
            user_id=user_id,
            direction=direction,
            source_language=source_language,
            target_language=target_language,
            original_text=original_text,
            translated_text=translated_text,
            phonetic_text=phonetic_text,
            translation_mode=translation_mode,
            detected_fare_amount=detected_fare_amount,
        )
        self.db.add(msg)
        self.db.commit()
        self.db.refresh(msg)
        return msg

    def get_user_message(self, user_id: int, message_id: int) -> TalkMessage | None:
        stmt = select(TalkMessage).where(
            TalkMessage.id == message_id,
            TalkMessage.user_id == user_id,
        )
        return self.db.scalar(stmt)

    def update_message_translation(
        self,
        user_id: int,
        message_id: int,
        translated_text: str,
    ) -> TalkMessage | None:
        msg = self.get_user_message(user_id, message_id)
        if msg is None:
            return None
        msg.translated_text = translated_text
        self.db.commit()
        self.db.refresh(msg)
        return msg

    def list_messages(self, user_id: int, limit: int = 50) -> list[TalkMessage]:
        stmt = (
            select(TalkMessage)
            .where(TalkMessage.user_id == user_id)
            .order_by(desc(TalkMessage.created_at), desc(TalkMessage.id))
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def clear_messages(self, user_id: int) -> int:
        stmt = select(TalkMessage).where(TalkMessage.user_id == user_id)
        rows = list(self.db.scalars(stmt).all())
        count = len(rows)
        for row in rows:
            self.db.delete(row)
        self.db.commit()
        return count

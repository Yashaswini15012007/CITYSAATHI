from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.ai.fallback_translator import translate_with_demo_fallback
from app.ai.fare_extractor import ensure_numbers_preserved, extract_fare_amounts
from app.ai.gemini_client import (
    GeminiAuthError,
    GeminiModelUnavailableError,
    GeminiNotConfiguredError,
    GeminiProviderError,
    GeminiQuotaError,
    GeminiTimeoutError,
    translate_with_gemini,
    verify_gemini_model,
)
from app.ai.speech_service import SPEECH_LANGUAGE_CONFIGS, sanitize_transcript
from app.api.fare import calculate_fare
from app.core.config import get_settings
from app.repositories.talk_repository import TalkRepository, resolve_usage_date_str
from app.schemas.fare import FareCalculateRequest, FareCalculateResponse
from app.schemas.talk import (
    LanguageOptionSchema,
    TalkMessageResponse,
    TalkStatusResponse,
    TalkTranslateRequest,
    TalkTranslateResponse,
)


class TalkService:
    """Coordinates Gemini model checks, translation, real daily AI usage tracking, and fare checks."""

    def __init__(self, db: Session) -> None:
        self.repo = TalkRepository(db)
        self.settings = get_settings()

    def get_status(self, user_id: int, *, force_verify: bool = False) -> TalkStatusResponse:
        tz_name = self.settings.talk_timezone
        usage_date = resolve_usage_date_str(tz_name)
        used = self.repo.count_today_ai_usage(user_id, tz_name)
        limit = self.settings.talk_daily_limit
        limit_enabled = limit > 0
        remaining = max(0, limit - used) if limit_enabled else None
        local_quota_hit = limit_enabled and used >= limit

        health = verify_gemini_model(self.settings, force_refresh=force_verify)
        ai_status = health.status
        status_label = health.status_label
        error_detail = None if health.available else health.reason

        if local_quota_hit and health.configured:
            ai_status = "temporarily_unavailable"
            status_label = "AI Temporarily Unavailable"
            error_detail = f"Daily AI translation limit ({limit}/{limit}) reached for {usage_date} ({tz_name})."

        quota_exhausted = bool(health.quota_exhausted or local_quota_hit)
        configured_and_active = bool(health.configured and health.available and not local_quota_hit)

        languages = [
            LanguageOptionSchema(
                language=cfg.language,  # type: ignore[arg-type]
                speech_locale=cfg.speech_locale,
                native_label=cfg.native_label,
            )
            for cfg in SPEECH_LANGUAGE_CONFIGS.values()
        ]

        return TalkStatusResponse(
            ai_configured=configured_and_active,
            ai_status=ai_status,
            status_label=status_label,
            model_verified=health.available,
            provider="Google Gemini API",
            model=self.settings.gemini_model,
            driver_target_language="Tamil",
            supported_languages=languages,
            daily_limit=limit if limit_enabled else 0,
            daily_limit_enabled=limit_enabled,
            used_today=used,
            remaining_today=remaining,
            quota_exhausted=quota_exhausted,
            timezone=tz_name,
            usage_date=usage_date,
            error_detail=error_detail,
            notice=error_detail or health.reason,
            tts_available=True,
            tts_provider="Server Neural TTS (edge-tts ta-IN-PallaviNeural + gTTS fallback)",
        )

    def translate(self, user_id: int, payload: TalkTranslateRequest) -> TalkTranslateResponse:
        if payload.direction == "student_to_driver" and payload.target_language != "Tamil":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Student-to-driver translation must target Tamil for Chennai operations.",
            )
        if payload.direction == "driver_to_student" and payload.source_language != "Tamil":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Driver-to-student translation expects Tamil as the source language.",
            )

        tz_name = self.settings.talk_timezone
        limit = self.settings.talk_daily_limit
        limit_enabled = limit > 0
        used = self.repo.count_today_ai_usage(user_id, tz_name)

        clean_text = sanitize_transcript(payload.text)
        manual_override = sanitize_transcript(payload.manual_translation) if payload.manual_translation else ""
        configured = self.settings.gemini_configured
        fallback_notice: str | None = None
        ai_usage_recorded = False

        if manual_override:
            translated_raw = manual_override
            phonetic_text = None
            mode = "manual_mode"
            ai_status = "manual_mode"
            status_label = "Manual Translation Mode"
            fallback_notice = "Saved in Manual Translation Mode (AI quota unchanged)."
        elif payload.source_language == payload.target_language:
            translated_raw = clean_text
            phonetic_text = None
            mode = "same_language"
            health = verify_gemini_model(self.settings)
            ai_status = health.status
            status_label = health.status_label
        elif configured:
            if limit_enabled and used >= limit:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Daily AI translation limit ({limit}) reached for today ({tz_name}). You can continue using Manual Translation Mode.",
                )
            try:
                translated_raw, phonetic_text = translate_with_gemini(
                    self.settings,
                    text=clean_text,
                    source_language=payload.source_language,
                    target_language=payload.target_language,
                    direction=payload.direction,
                )
                mode = "gemini_live"
                ai_status = "connected"
                status_label = "AI Connected"
                used = self.repo.increment_today_ai_usage(user_id, tz_name)
                ai_usage_recorded = True
            except GeminiNotConfiguredError as exc:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=str(exc),
                ) from exc
            except GeminiQuotaError as exc:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=str(exc),
                ) from exc
            except GeminiTimeoutError as exc:
                raise HTTPException(
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                    detail=str(exc),
                ) from exc
            except (GeminiAuthError, GeminiModelUnavailableError, GeminiProviderError) as exc:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=str(exc),
                ) from exc
        else:
            if not payload.allow_demo_fallback:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Gemini AI credentials are not configured.",
                )
            translated_raw, phonetic_text = translate_with_demo_fallback(
                text=clean_text,
                source_language=payload.source_language,
                target_language=payload.target_language,
            )
            mode = "demo_fallback"
            ai_status = "manual_mode"
            status_label = "Manual Translation Mode"
            fallback_notice = (
                "GEMINI_API_KEY is not configured on the backend. "
                "Manual Translation Mode / built-in Chennai phrasebook is active (AI usage not counted)."
            )

        translated_final, preserved_numbers = ensure_numbers_preserved(
            clean_text, translated_raw
        )
        detected_fares = extract_fare_amounts(clean_text)
        quoted_fare = (
            payload.quoted_fare_override
            if payload.quoted_fare_override is not None
            else (detected_fares[0] if detected_fares else None)
        )

        fare_check: FareCalculateResponse | None = None
        if payload.distance_km is not None and quoted_fare is not None:
            now = datetime.now(timezone.utc)
            fare_check = calculate_fare(
                FareCalculateRequest(
                    distance_km=payload.distance_km,
                    journey_date=payload.journey_date or now.date(),
                    journey_time=payload.journey_time or now.time().replace(microsecond=0),
                    driver_quoted_fare=quoted_fare,
                    state=payload.state,
                )
            )

        record = self.repo.create_message(
            user_id=user_id,
            direction=payload.direction,
            source_language=payload.source_language,
            target_language=payload.target_language,
            original_text=clean_text,
            translated_text=translated_final,
            phonetic_text=phonetic_text,
            translation_mode=mode,
            detected_fare_amount=quoted_fare,
        )

        remaining = max(0, limit - used) if limit_enabled else None

        return TalkTranslateResponse(
            message=TalkMessageResponse.model_validate(record),
            ai_configured=bool(mode == "gemini_live" or (configured and ai_status == "connected")),
            ai_status=ai_status,
            status_label=status_label,
            ai_usage_recorded=ai_usage_recorded,
            used_today=used,
            remaining_today=remaining,
            fallback_notice=fallback_notice,
            preserved_numbers=preserved_numbers,
            detected_fare_amounts=detected_fares,
            fare_check=fare_check,
        )

    def edit_translation(self, user_id: int, message_id: int, translated_text: str) -> TalkMessageResponse:
        clean = sanitize_transcript(translated_text)
        row = self.repo.update_message_translation(user_id, message_id, clean)
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Translation message not found.",
            )
        return TalkMessageResponse.model_validate(row)

    def list_history(self, user_id: int) -> list[TalkMessageResponse]:
        rows = self.repo.list_messages(user_id)
        return [TalkMessageResponse.model_validate(row) for row in rows]

    def clear_history(self, user_id: int) -> int:
        return self.repo.clear_messages(user_id)

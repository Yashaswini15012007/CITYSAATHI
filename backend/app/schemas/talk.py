from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.fare import FareCalculateResponse

SupportedLanguage = Literal["English", "Telugu", "Hindi", "Tamil"]
TalkDirection = Literal["student_to_driver", "driver_to_student"]
AiHealthStatus = Literal["connected", "temporarily_unavailable", "manual_mode"]


class LanguageOptionSchema(BaseModel):
    language: SupportedLanguage
    speech_locale: str
    native_label: str


class TalkStatusResponse(BaseModel):
    ai_configured: bool
    ai_status: AiHealthStatus
    status_label: str
    model_verified: bool
    provider: str
    model: str
    driver_target_language: SupportedLanguage
    supported_languages: list[LanguageOptionSchema]
    daily_limit: int
    daily_limit_enabled: bool
    used_today: int
    remaining_today: int | None
    quota_exhausted: bool
    timezone: str
    usage_date: str
    error_detail: str | None = None
    notice: str
    tts_available: bool = True
    tts_provider: str = "Server Neural TTS (edge-tts ta-IN-PallaviNeural + gTTS fallback)"


class TalkTtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    language: SupportedLanguage = "Tamil"

    @field_validator("text")
    @classmethod
    def strip_tts_text(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Speech text cannot be empty.")
        return trimmed


class TalkTranslateRequest(BaseModel):
    direction: TalkDirection
    source_language: SupportedLanguage
    target_language: SupportedLanguage
    text: str = Field(..., min_length=1, max_length=600)
    allow_demo_fallback: bool = True
    manual_translation: str | None = Field(default=None, max_length=600)
    distance_km: float | None = Field(default=None, gt=0, le=500)
    journey_date: date | None = None
    journey_time: time | None = None
    quoted_fare_override: float | None = Field(default=None, ge=0, le=50000)
    state: str = Field(default="Tamil Nadu", min_length=2, max_length=80)

    @field_validator("text")
    @classmethod
    def strip_text(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Message text cannot be empty.")
        return trimmed


class TalkMessageEditRequest(BaseModel):
    translated_text: str = Field(..., min_length=1, max_length=600)

    @field_validator("translated_text")
    @classmethod
    def strip_translated(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Edited translation text cannot be empty.")
        return trimmed


class TalkMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    direction: str
    source_language: str
    target_language: str
    original_text: str
    translated_text: str
    phonetic_text: str | None = None
    translation_mode: str
    detected_fare_amount: float | None = None
    created_at: datetime


class TalkTranslateResponse(BaseModel):
    message: TalkMessageResponse
    ai_configured: bool
    ai_status: AiHealthStatus
    status_label: str
    ai_usage_recorded: bool
    used_today: int
    remaining_today: int | None
    fallback_notice: str | None = None
    preserved_numbers: list[str]
    detected_fare_amounts: list[float]
    fare_check: FareCalculateResponse | None = None

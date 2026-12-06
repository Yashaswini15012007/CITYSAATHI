from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import json
import re
from typing import Literal

import httpx

from app.core.config import Settings

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
HEALTH_CACHE_TTL = timedelta(seconds=60)
ERROR_BACKOFF_TTL = timedelta(seconds=20)

AiHealthStatus = Literal["connected", "temporarily_unavailable", "manual_mode"]


class GeminiNotConfiguredError(Exception):
    """Raised when GEMINI_API_KEY is missing or placeholder."""


class GeminiAuthError(Exception):
    """Raised when Gemini API credentials are invalid or rejected."""


class GeminiModelUnavailableError(Exception):
    """Raised when the configured Gemini model does not exist or cannot generate content."""


class GeminiQuotaError(Exception):
    """Raised when Gemini API quota or rate limit is exhausted."""


class GeminiTimeoutError(Exception):
    """Raised when the Gemini API request times out."""


class GeminiProviderError(Exception):
    """Raised when Gemini returns an HTTP, network, or parse error."""


@dataclass(frozen=True)
class GeminiHealthState:
    configured: bool
    available: bool
    status: AiHealthStatus
    status_label: str
    reason: str
    error_code: str | None = None
    quota_exhausted: bool = False
    checked_at: datetime | None = None


_health_cache: dict[tuple[str, str], GeminiHealthState] = {}


def _cache_key(settings: Settings) -> tuple[str, str]:
    key_hash = hashlib.sha256(settings.gemini_api_key.strip().encode("utf-8")).hexdigest()[:16]
    return (settings.gemini_model.strip(), key_hash)


def clear_gemini_health_cache() -> None:
    """Reset cached Gemini model verification / failure state (used in tests or settings reload)."""
    _health_cache.clear()


def _record_runtime_failure(
    settings: Settings,
    *,
    reason: str,
    error_code: str,
    quota_exhausted: bool = False,
) -> None:
    state = GeminiHealthState(
        configured=True,
        available=False,
        status="temporarily_unavailable",
        status_label="AI Temporarily Unavailable",
        reason=reason,
        error_code=error_code,
        quota_exhausted=quota_exhausted,
        checked_at=datetime.now(timezone.utc),
    )
    _health_cache[_cache_key(settings)] = state


def _extract_error_message(response: httpx.Response) -> str:
    try:
        payload = response.json()
        if isinstance(payload, dict) and isinstance(payload.get("error"), dict):
            msg = payload["error"].get("message")
            if msg:
                return str(msg).strip()
    except ValueError:
        pass
    return f"HTTP {response.status_code}"


def _parse_gemini_json_text(raw_text: str) -> dict[str, object]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("Gemini output JSON is not an object")
    return parsed


def verify_gemini_model(
    settings: Settings,
    *,
    force_refresh: bool = False,
) -> GeminiHealthState:
    """Verify server-side GEMINI_API_KEY and confirm the configured model supports generateContent."""
    if not settings.gemini_configured:
        return GeminiHealthState(
            configured=False,
            available=False,
            status="manual_mode",
            status_label="Manual Translation Mode",
            reason="Gemini AI credentials are not configured on the server. Manual translation mode is active.",
            error_code="not_configured",
            checked_at=datetime.now(timezone.utc),
        )

    key = _cache_key(settings)
    now = datetime.now(timezone.utc)
    cached = _health_cache.get(key)
    if cached is not None and not force_refresh and cached.checked_at is not None:
        ttl = HEALTH_CACHE_TTL if cached.available else ERROR_BACKOFF_TTL
        if (now - cached.checked_at) < ttl:
            return cached

    model_name = settings.gemini_model.strip()
    url = f"{GEMINI_API_BASE}/{model_name}"
    try:
        response = httpx.get(
            url,
            headers={"x-goog-api-key": settings.gemini_api_key.strip()},
            timeout=settings.gemini_timeout_seconds,
        )
    except httpx.TimeoutException:
        state = GeminiHealthState(
            configured=True,
            available=False,
            status="temporarily_unavailable",
            status_label="AI Temporarily Unavailable",
            reason="Timed out while verifying Gemini model availability.",
            error_code="timeout",
            checked_at=now,
        )
        _health_cache[key] = state
        return state
    except httpx.HTTPError:
        state = GeminiHealthState(
            configured=True,
            available=False,
            status="temporarily_unavailable",
            status_label="AI Temporarily Unavailable",
            reason="Network error reaching Google Gemini API.",
            error_code="network_error",
            checked_at=now,
        )
        _health_cache[key] = state
        return state

    if response.status_code in (400, 401, 403):
        detail = _extract_error_message(response)
        state = GeminiHealthState(
            configured=True,
            available=False,
            status="temporarily_unavailable",
            status_label="AI Temporarily Unavailable",
            reason=f"Gemini API credentials were rejected ({detail}).",
            error_code="invalid_api_key",
            checked_at=now,
        )
        _health_cache[key] = state
        return state

    if response.status_code == 404:
        state = GeminiHealthState(
            configured=True,
            available=False,
            status="temporarily_unavailable",
            status_label="AI Temporarily Unavailable",
            reason=f"Configured Gemini model '{model_name}' is not available.",
            error_code="model_unavailable",
            checked_at=now,
        )
        _health_cache[key] = state
        return state

    if response.status_code == 429:
        state = GeminiHealthState(
            configured=True,
            available=False,
            status="temporarily_unavailable",
            status_label="AI Temporarily Unavailable",
            reason="Gemini API quota or rate limit is currently exhausted.",
            error_code="quota_exhausted",
            quota_exhausted=True,
            checked_at=now,
        )
        _health_cache[key] = state
        return state

    if response.status_code >= 400:
        state = GeminiHealthState(
            configured=True,
            available=False,
            status="temporarily_unavailable",
            status_label="AI Temporarily Unavailable",
            reason=f"Gemini model check failed (HTTP {response.status_code}).",
            error_code="provider_error",
            checked_at=now,
        )
        _health_cache[key] = state
        return state

    try:
        payload = response.json()
        methods = payload.get("supportedGenerationMethods")
        if isinstance(methods, list) and "generateContent" not in methods:
            state = GeminiHealthState(
                configured=True,
                available=False,
                status="temporarily_unavailable",
                status_label="AI Temporarily Unavailable",
                reason=f"Model '{model_name}' does not support generateContent.",
                error_code="model_unavailable",
                checked_at=now,
            )
            _health_cache[key] = state
            return state
        if not isinstance(payload, dict) or not payload.get("name"):
            raise ValueError("Missing model metadata")
    except (ValueError, TypeError):
        state = GeminiHealthState(
            configured=True,
            available=False,
            status="temporarily_unavailable",
            status_label="AI Temporarily Unavailable",
            reason="Unexpected response format from Gemini model verification.",
            error_code="invalid_response",
            checked_at=now,
        )
        _health_cache[key] = state
        return state

    state = GeminiHealthState(
        configured=True,
        available=True,
        status="connected",
        status_label="AI Connected",
        reason=f"Gemini AI ({model_name}) verified and connected on the server.",
        error_code=None,
        quota_exhausted=False,
        checked_at=now,
    )
    _health_cache[key] = state
    return state


def translate_with_gemini(
    settings: Settings,
    *,
    text: str,
    source_language: str,
    target_language: str,
    direction: str,
) -> tuple[str, str | None]:
    """Call Google Gemini REST API server-side for polite student-driver translation."""
    if not settings.gemini_configured:
        raise GeminiNotConfiguredError("Gemini API credentials are not configured.")

    health = verify_gemini_model(settings)
    if not health.available:
        if health.error_code == "invalid_api_key":
            raise GeminiAuthError(health.reason)
        if health.error_code == "model_unavailable":
            raise GeminiModelUnavailableError(health.reason)
        if health.error_code == "quota_exhausted":
            raise GeminiQuotaError(health.reason)
        if health.error_code == "timeout":
            raise GeminiTimeoutError(health.reason)
        raise GeminiProviderError(health.reason)

    role_context = (
        "You are assisting a newly arrived student in Chennai speaking politely and respectfully "
        "with a local auto-rickshaw or MTC bus driver."
        if direction == "student_to_driver"
        else "You are translating a Chennai auto-rickshaw or bus driver's Tamil response accurately "
        "and clearly for a student."
    )

    prompt = (
        f"{role_context}\n"
        f"Translate strictly from {source_language} to {target_language}.\n"
        "Strict rules:\n"
        "1. Use natural, polite, everyday spoken Chennai Tamil (using respectful terms like 'அண்ணா' where helpful) when target_language is Tamil, or clear natural phrasing when translating Tamil to English/Telugu/Hindi.\n"
        "2. Preserve ALL proper nouns, person names, college/university names, street addresses, landmarks, bus route numbers, fare/rupee amounts, and phone numbers verbatim or clearly recognizable.\n"
        "3. Never change the intent, invent destinations, alter fares, or add unsupported claims.\n"
        "4. Return ONLY valid JSON matching: "
        '{"translated_text": string, "phonetic_text": string | null}.\n'
        "5. Provide phonetic_text (readable Latin pronunciation guide) ONLY when target_language is Tamil; otherwise set phonetic_text to null.\n"
        f"Original message ({source_language}): {text}"
    )

    url = f"{GEMINI_API_BASE}/{settings.gemini_model.strip()}:generateContent"
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }

    try:
        response = httpx.post(
            url,
            headers={"x-goog-api-key": settings.gemini_api_key.strip()},
            json=body,
            timeout=settings.gemini_timeout_seconds,
        )
    except httpx.TimeoutException as exc:
        msg = "Gemini translation request timed out."
        _record_runtime_failure(settings, reason=msg, error_code="timeout")
        raise GeminiTimeoutError(msg) from exc
    except httpx.HTTPError as exc:
        msg = "Unable to reach Gemini translation service."
        _record_runtime_failure(settings, reason=msg, error_code="network_error")
        raise GeminiProviderError(msg) from exc

    if response.status_code in (400, 401, 403):
        detail = _extract_error_message(response)
        msg = f"Gemini API key was rejected ({detail})."
        _record_runtime_failure(settings, reason=msg, error_code="invalid_api_key")
        raise GeminiAuthError(msg)

    if response.status_code == 404:
        msg = f"Configured Gemini model '{settings.gemini_model}' is unavailable."
        _record_runtime_failure(settings, reason=msg, error_code="model_unavailable")
        raise GeminiModelUnavailableError(msg)

    if response.status_code == 429:
        msg = "Gemini API quota or rate limit exceeded. Please try again shortly or use Manual Mode."
        _record_runtime_failure(
            settings,
            reason=msg,
            error_code="quota_exhausted",
            quota_exhausted=True,
        )
        raise GeminiQuotaError(msg)

    if response.status_code >= 400:
        msg = f"Gemini API returned HTTP {response.status_code}."
        _record_runtime_failure(settings, reason=msg, error_code="provider_error")
        raise GeminiProviderError(msg)

    try:
        payload = response.json()
        parts = payload["candidates"][0]["content"]["parts"]
        raw_text = "".join(str(part.get("text", "")) for part in parts if isinstance(part, dict))
        parsed = _parse_gemini_json_text(raw_text)
        translated = str(parsed["translated_text"]).strip()
        phonetic_raw = parsed.get("phonetic_text")
        phonetic = str(phonetic_raw).strip() if phonetic_raw else None
        if not translated:
            raise ValueError("Empty translated_text")
        return translated, phonetic
    except (KeyError, IndexError, ValueError, TypeError) as exc:
        msg = "Unexpected response format from Gemini API."
        _record_runtime_failure(settings, reason=msg, error_code="invalid_response")
        raise GeminiProviderError(msg) from exc

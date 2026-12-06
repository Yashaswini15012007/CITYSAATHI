from collections import OrderedDict
from dataclasses import dataclass
from io import BytesIO
import re

import edge_tts
from gtts import gTTS

from app.ai.speech_service import get_speech_locale

TTS_CACHE_MAX_ITEMS = 128


@dataclass(frozen=True)
class TtsVoiceConfig:
    locale: str
    edge_voice: str
    gtts_lang: str
    gtts_tld: str = "co.in"


TTS_VOICE_MAP: dict[str, TtsVoiceConfig] = {
    "Tamil": TtsVoiceConfig(locale="ta-IN", edge_voice="ta-IN-PallaviNeural", gtts_lang="ta", gtts_tld="co.in"),
    "Telugu": TtsVoiceConfig(locale="te-IN", edge_voice="te-IN-ShrutiNeural", gtts_lang="te", gtts_tld="co.in"),
    "Hindi": TtsVoiceConfig(locale="hi-IN", edge_voice="hi-IN-SwaraNeural", gtts_lang="hi", gtts_tld="co.in"),
    "English": TtsVoiceConfig(locale="en-IN", edge_voice="en-IN-NeerjaNeural", gtts_lang="en", gtts_tld="co.in"),
}


class TtsSynthesisError(Exception):
    """Raised when both primary and fallback TTS synthesis fail."""


@dataclass(frozen=True)
class TtsAudioResult:
    audio_bytes: bytes
    media_type: str
    provider: str
    locale: str
    clean_text: str


_audio_cache: OrderedDict[tuple[str, str], TtsAudioResult] = OrderedDict()


def clear_tts_cache() -> None:
    _audio_cache.clear()


def clean_tts_text(raw_text: str) -> str:
    """Strip internal fallback tags and normalize whitespace for clean speech."""
    cleaned = re.sub(r"^\[Demo Fallback[^\]]*\]\s*", "", raw_text.strip(), flags=re.IGNORECASE)
    return " ".join(cleaned.split())


async def _synthesize_edge_tts(text: str, voice: str) -> bytes:
    communicator = edge_tts.Communicate(text, voice)
    buffer = bytearray()
    async for chunk in communicator.stream():
        if chunk.get("type") == "audio":
            data = chunk.get("data")
            if data:
                buffer.extend(data)
    return bytes(buffer)


def _synthesize_gtts(text: str, lang: str, tld: str) -> bytes:
    fp = BytesIO()
    tts = gTTS(text=text, lang=lang, tld=tld)
    tts.write_to_fp(fp)
    return fp.getvalue()


async def synthesize_speech_audio(text: str, language: str) -> TtsAudioResult:
    """Generate actual playable MP3 audio for Tamil, Telugu, Hindi, or English."""
    clean = clean_tts_text(text)
    if not clean:
        raise TtsSynthesisError("Cannot synthesize audio for empty text.")

    locale = get_speech_locale(language)
    voice_cfg = TTS_VOICE_MAP.get(language)
    if voice_cfg is None:
        raise TtsSynthesisError(f"Unsupported TTS language '{language}'.")

    cache_key = (language, clean)
    cached = _audio_cache.get(cache_key)
    if cached is not None:
        _audio_cache.move_to_end(cache_key)
        return cached

    errors: list[str] = []

    # 1) Primary: Microsoft Edge Neural TTS (ta-IN-PallaviNeural / te-IN / hi-IN / en-IN)
    try:
        edge_bytes = await _synthesize_edge_tts(clean, voice_cfg.edge_voice)
        if edge_bytes:
            result = TtsAudioResult(
                audio_bytes=edge_bytes,
                media_type="audio/mpeg",
                provider=f"edge-tts ({voice_cfg.edge_voice})",
                locale=locale,
                clean_text=clean,
            )
            _store_cache(cache_key, result)
            return result
        errors.append("edge-tts returned 0 audio bytes")
    except Exception as exc:  # noqa: BLE001
        errors.append(f"edge-tts failed: {exc}")

    # 2) Verified Backup: Google Translate TTS via gTTS (mp3)
    try:
        gtts_bytes = _synthesize_gtts(clean, voice_cfg.gtts_lang, voice_cfg.gtts_tld)
        if gtts_bytes:
            result = TtsAudioResult(
                audio_bytes=gtts_bytes,
                media_type="audio/mpeg",
                provider=f"gTTS ({voice_cfg.gtts_lang})",
                locale=locale,
                clean_text=clean,
            )
            _store_cache(cache_key, result)
            return result
        errors.append("gTTS returned 0 audio bytes")
    except Exception as exc:  # noqa: BLE001
        errors.append(f"gTTS failed: {exc}")

    raise TtsSynthesisError("; ".join(errors))


def _store_cache(key: tuple[str, str], value: TtsAudioResult) -> None:
    _audio_cache[key] = value
    while len(_audio_cache) > TTS_CACHE_MAX_ITEMS:
        _audio_cache.popitem(last=False)

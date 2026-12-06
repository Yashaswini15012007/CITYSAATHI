from dataclasses import dataclass


@dataclass(frozen=True)
class SpeechLanguageConfig:
    language: str
    speech_locale: str
    native_label: str


SPEECH_LANGUAGE_CONFIGS: dict[str, SpeechLanguageConfig] = {
    "English": SpeechLanguageConfig("English", "en-IN", "English"),
    "Telugu": SpeechLanguageConfig("Telugu", "te-IN", "తెలుగు"),
    "Hindi": SpeechLanguageConfig("Hindi", "hi-IN", "हिन्दी"),
    "Tamil": SpeechLanguageConfig("Tamil", "ta-IN", "தமிழ்"),
}


def sanitize_transcript(raw_text: str) -> str:
    """Normalize speech-to-text transcripts before translation."""
    return " ".join(raw_text.strip().split())


def get_speech_locale(language: str) -> str:
    cfg = SPEECH_LANGUAGE_CONFIGS.get(language)
    if cfg is None:
        raise ValueError(f"Unsupported speech language '{language}'.")
    return cfg.speech_locale

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env file."""

    app_name: str = "CitySaathi"
    api_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = True

    database_url: str = "sqlite:///./citysaathi.db"
    cors_origins: str = (
        "http://localhost:8000,http://127.0.0.1:8000,"
        "http://localhost:5173,http://127.0.0.1:5173,"
        "https://citysaathi-travel.netlify.app,https://citysaathi.onrender.com"
    )

    jwt_secret_key: str = "dev-only-insecure-secret-change-in-env"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60
    password_reset_expire_minutes: int = 15

    cookie_secure: bool = False
    cookie_samesite: str = "lax"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_timeout_seconds: float = 10.0
    talk_daily_limit: int = 100
    talk_timezone: str = "Asia/Kolkata"

    moderator_api_key: str = "citysaathi-dev-moderator-key"
    routing_provider_api_key: str = ""

    mtc_rt_vehicle_positions_url: str = "https://maps.reclaim.city/mapsv2/rt/vehicle_positions.json"
    mtc_rt_trip_updates_url: str = "https://maps.reclaim.city/mapsv2/rt/trip_updates.json"
    mtc_rt_status_url: str = "https://maps.reclaim.city/mapsv2/rt/status.json"
    mtc_gtfs_zip_url: str = "https://maps.reclaim.city/gtfs/mtc.zip"
    mtc_rt_cache_ttl_seconds: int = 20
    mtc_rt_live_max_age_seconds: int = 180
    mtc_rt_delayed_max_age_seconds: int = 900
    mtc_rt_timeout_seconds: float = 10.0

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def gemini_configured(self) -> bool:
        key = self.gemini_api_key.strip()
        return bool(key) and key != "your-gemini-api-key-here"


_ENV_FILE_PATH = Path(__file__).resolve().parents[2] / ".env"
_last_env_mtime: float | None = None


@lru_cache
def _cached_settings() -> Settings:
    return Settings()


def get_settings() -> Settings:
    global _last_env_mtime
    try:
        current_mtime = _ENV_FILE_PATH.stat().st_mtime if _ENV_FILE_PATH.exists() else None
    except OSError:
        current_mtime = None

    if _last_env_mtime is not None and current_mtime != _last_env_mtime:
        _cached_settings.cache_clear()
        from app.ai.gemini_client import clear_gemini_health_cache

        clear_gemini_health_cache()

    _last_env_mtime = current_mtime
    return _cached_settings()


get_settings.cache_clear = _cached_settings.cache_clear  # type: ignore[attr-defined]

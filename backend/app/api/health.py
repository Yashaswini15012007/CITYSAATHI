from fastapi import APIRouter

from app.core.config import get_settings
from app.database.session import check_database_connection
from app.schemas.health import HealthResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse, summary="Backend health check")
def health_check() -> HealthResponse:
    settings = get_settings()
    db_ok = check_database_connection()
    return HealthResponse(
        application_name=settings.app_name,
        status="healthy" if db_ok else "degraded",
        api_version=settings.api_version,
        database_status="connected" if db_ok else "disconnected",
        environment=settings.environment,
    )

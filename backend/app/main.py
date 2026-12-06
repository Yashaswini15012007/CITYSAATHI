from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.api.router import api_router
from app.core.config import get_settings
from app.database.session import init_db

logger = logging.getLogger("citysaathi")
FRONTEND_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    if settings.environment.lower() != "development":
        if "change-in-env" in settings.jwt_secret_key or settings.jwt_secret_key.startswith("dev-"):
            logger.warning("SECURITY WARNING: Default JWT secret key is configured outside development.")
        if settings.moderator_api_key == "citysaathi-dev-moderator-key":
            logger.warning("SECURITY WARNING: Default moderator API key is configured outside development.")
        if not settings.cookie_secure:
            logger.warning("SECURITY WARNING: cookie_secure=False outside development.")
    init_db()
    yield


def create_application() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=f"{settings.app_name} API",
        version=settings.api_version,
        description="Backend API for CitySaathi — Student Travel Companion for Chennai.",
        lifespan=lifespan,
    )

    allowed_origins = [origin for origin in settings.cors_origins_list if origin != "*"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Moderator-Key"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(self), geolocation=(self)",
        )
        return response

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal error occurred."},
        )

    app.include_router(api_router, prefix="/api")

    dist_dir = FRONTEND_DIST_DIR.resolve()
    index_file = dist_dir / "index.html"
    if index_file.is_file():

        @app.get("/", include_in_schema=False)
        async def serve_spa_root():
            return FileResponse(index_file)

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa_fallback(full_path: str):
            if full_path == "api" or full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="Not Found")
            if full_path:
                candidate = (dist_dir / full_path).resolve()
                if candidate.is_relative_to(dist_dir) and candidate.is_file():
                    return FileResponse(candidate)
            return FileResponse(index_file)

    return app


app = create_application()

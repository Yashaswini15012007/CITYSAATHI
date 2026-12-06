from fastapi import APIRouter

from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.fare import router as fare_router
from app.api.first_week import router as first_week_router
from app.api.health import router as health_router
from app.api.heatmap import router as heatmap_router
from app.api.journeys import router as journeys_router
from app.api.locations import router as locations_router
from app.api.students import router as students_router
from app.api.talk import router as talk_router
from app.api.tracking import router as tracking_router
from app.api.transport import router as transport_router
from app.api.trips import router as trips_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(students_router)
api_router.include_router(dashboard_router)
api_router.include_router(locations_router)
api_router.include_router(trips_router)
api_router.include_router(first_week_router)
api_router.include_router(journeys_router)
api_router.include_router(transport_router)
api_router.include_router(fare_router)
api_router.include_router(talk_router)
api_router.include_router(tracking_router)
api_router.include_router(heatmap_router)

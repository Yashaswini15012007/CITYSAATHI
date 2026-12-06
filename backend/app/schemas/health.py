from pydantic import BaseModel


class HealthResponse(BaseModel):
    application_name: str
    status: str
    api_version: str
    database_status: str
    environment: str

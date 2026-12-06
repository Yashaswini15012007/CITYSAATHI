from datetime import date, time
from pydantic import BaseModel, Field, field_validator


class FareNightWindowSchema(BaseModel):
    start: str
    end: str
    timezone: str


class FareRoundingPolicySchema(BaseModel):
    mode: str
    precision: int
    status: str
    note: str


class FareRuleResponse(BaseModel):
    state: str
    state_slug: str
    city_scope: str
    currency: str
    base_fare: float
    included_distance_km: float
    additional_fare_per_km: float
    night_multiplier: float
    night_window: FareNightWindowSchema
    waiting_charge_per_minute: float | None = None
    rounding_policy: FareRoundingPolicySchema
    verification_status: str
    provisional_fields: list[str]
    source_reference: str
    effective_date: str
    helpline: str | None = None


class FareCalculateRequest(BaseModel):
    distance_km: float = Field(..., gt=0, le=500)
    journey_date: date
    journey_time: time
    driver_quoted_fare: float | None = Field(default=None, ge=0, le=50000)
    state: str = Field(default="Tamil Nadu", min_length=2, max_length=80)

    @field_validator("state")
    @classmethod
    def strip_state(cls, value: str) -> str:
        return value.strip()


class QuoteComparisonResponse(BaseModel):
    driver_quoted_fare: float
    excess_amount: float
    percentage_difference: float
    verdict: str
    explanation: str
    suggested_response: str


class FareCalculateResponse(BaseModel):
    state: str
    distance_km: float
    included_distance_km: float
    additional_distance_km: float
    base_fare: float
    additional_fare: float
    regular_fare: float
    is_night: bool
    night_multiplier: float
    night_adjustment: float
    raw_total: float
    estimated_fare: float
    rounding_policy_mode: str
    rounding_is_provisional: bool
    verification_status: str
    provisional_fields: list[str]
    source_reference: str
    effective_date: str
    helpline: str | None = None
    breakdown_steps: list[str]
    comparison: QuoteComparisonResponse | None = None

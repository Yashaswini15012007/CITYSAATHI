from dataclasses import dataclass, field
from datetime import time
from decimal import Decimal


@dataclass(frozen=True)
class NightWindow:
    start: time
    end: time
    timezone: str


@dataclass(frozen=True)
class RoundingPolicy:
    mode: str
    precision: int
    status: str
    note: str


@dataclass(frozen=True)
class FareRule:
    state: str
    state_slug: str
    city_scope: str
    currency: str
    base_fare: Decimal
    included_distance_km: Decimal
    additional_fare_per_km: Decimal
    night_multiplier: Decimal
    night_window: NightWindow
    waiting_charge_per_minute: Decimal | None
    rounding_policy: RoundingPolicy
    verification_status: str
    provisional_fields: tuple[str, ...]
    source_reference: str
    effective_date: str
    helpline: str | None = None


@dataclass(frozen=True)
class QuoteComparisonResult:
    driver_quoted_fare: Decimal
    excess_amount: Decimal
    percentage_difference: Decimal
    verdict: str
    explanation: str
    suggested_response: str


@dataclass(frozen=True)
class FareCalculationResult:
    state: str
    distance_km: Decimal
    included_distance_km: Decimal
    additional_distance_km: Decimal
    base_fare: Decimal
    additional_fare: Decimal
    regular_fare: Decimal
    is_night: bool
    night_multiplier: Decimal
    night_adjustment: Decimal
    raw_total: Decimal
    estimated_fare: Decimal
    rounding_policy_mode: str
    rounding_is_provisional: bool
    verification_status: str
    provisional_fields: tuple[str, ...]
    source_reference: str
    effective_date: str
    helpline: str | None
    breakdown_steps: tuple[str, ...] = field(default_factory=tuple)
    comparison: QuoteComparisonResult | None = None

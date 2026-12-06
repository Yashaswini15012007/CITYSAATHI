"""Configurable, deterministic auto fare calculation engine (AI-free)."""

from app.fare_engine.calculator import (
    apply_rounding,
    calculate_auto_fare,
    is_night_time,
)
from app.fare_engine.loader import (
    FareRuleNotFoundError,
    get_fare_rule,
    list_fare_rules,
)
from app.fare_engine.models import FareCalculationResult, FareRule

__all__ = [
    "FareCalculationResult",
    "FareRule",
    "FareRuleNotFoundError",
    "apply_rounding",
    "calculate_auto_fare",
    "get_fare_rule",
    "is_night_time",
    "list_fare_rules",
]

from datetime import datetime

from fastapi import APIRouter, HTTPException, status

from app.fare_engine import (
    FareRule,
    FareRuleNotFoundError,
    calculate_auto_fare,
    get_fare_rule,
    list_fare_rules,
)
from app.schemas.fare import (
    FareCalculateRequest,
    FareCalculateResponse,
    FareNightWindowSchema,
    FareRoundingPolicySchema,
    FareRuleResponse,
    QuoteComparisonResponse,
)

router = APIRouter(prefix="/fare", tags=["Fare Engine"])


def _serialize_rule(rule: FareRule) -> FareRuleResponse:
    return FareRuleResponse(
        state=rule.state,
        state_slug=rule.state_slug,
        city_scope=rule.city_scope,
        currency=rule.currency,
        base_fare=float(rule.base_fare),
        included_distance_km=float(rule.included_distance_km),
        additional_fare_per_km=float(rule.additional_fare_per_km),
        night_multiplier=float(rule.night_multiplier),
        night_window=FareNightWindowSchema(
            start=rule.night_window.start.strftime("%H:%M"),
            end=rule.night_window.end.strftime("%H:%M"),
            timezone=rule.night_window.timezone,
        ),
        waiting_charge_per_minute=(
            float(rule.waiting_charge_per_minute)
            if rule.waiting_charge_per_minute is not None
            else None
        ),
        rounding_policy=FareRoundingPolicySchema(
            mode=rule.rounding_policy.mode,
            precision=rule.rounding_policy.precision,
            status=rule.rounding_policy.status,
            note=rule.rounding_policy.note,
        ),
        verification_status=rule.verification_status,
        provisional_fields=list(rule.provisional_fields),
        source_reference=rule.source_reference,
        effective_date=rule.effective_date,
        helpline=rule.helpline,
    )


@router.get(
    "/rules",
    response_model=list[FareRuleResponse],
    summary="List all configured state auto fare rules",
)
def get_all_fare_rules() -> list[FareRuleResponse]:
    return [_serialize_rule(rule) for rule in list_fare_rules()]


@router.get(
    "/rules/{state}",
    response_model=FareRuleResponse,
    summary="Get auto fare rule configuration for a specific state",
)
def get_state_fare_rule(state: str) -> FareRuleResponse:
    try:
        rule = get_fare_rule(state)
    except FareRuleNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    return _serialize_rule(rule)


@router.post(
    "/calculate",
    response_model=FareCalculateResponse,
    summary="Calculate auto fare and compare against driver quote",
)
def calculate_fare(payload: FareCalculateRequest) -> FareCalculateResponse:
    try:
        rule = get_fare_rule(payload.state)
    except FareRuleNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    journey_dt = datetime.combine(payload.journey_date, payload.journey_time)
    try:
        result = calculate_auto_fare(
            rule,
            distance_km=payload.distance_km,
            journey_datetime=journey_dt,
            driver_quoted_fare=payload.driver_quoted_fare,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    comparison_schema = None
    if result.comparison is not None:
        comparison_schema = QuoteComparisonResponse(
            driver_quoted_fare=float(result.comparison.driver_quoted_fare),
            excess_amount=float(result.comparison.excess_amount),
            percentage_difference=float(result.comparison.percentage_difference),
            verdict=result.comparison.verdict,
            explanation=result.comparison.explanation,
            suggested_response=result.comparison.suggested_response,
        )

    return FareCalculateResponse(
        state=result.state,
        distance_km=float(result.distance_km),
        included_distance_km=float(result.included_distance_km),
        additional_distance_km=float(result.additional_distance_km),
        base_fare=float(result.base_fare),
        additional_fare=float(result.additional_fare),
        regular_fare=float(result.regular_fare),
        is_night=result.is_night,
        night_multiplier=float(result.night_multiplier),
        night_adjustment=float(result.night_adjustment),
        raw_total=float(result.raw_total),
        estimated_fare=float(result.estimated_fare),
        rounding_policy_mode=result.rounding_policy_mode,
        rounding_is_provisional=result.rounding_is_provisional,
        verification_status=result.verification_status,
        provisional_fields=list(result.provisional_fields),
        source_reference=result.source_reference,
        effective_date=result.effective_date,
        helpline=result.helpline,
        breakdown_steps=list(result.breakdown_steps),
        comparison=comparison_schema,
    )

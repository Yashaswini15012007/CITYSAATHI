from datetime import datetime, time
from decimal import Decimal, InvalidOperation, ROUND_CEILING, ROUND_HALF_UP

from app.fare_engine.models import (
    FareCalculationResult,
    FareRule,
    QuoteComparisonResult,
)

MAX_DISTANCE_KM = Decimal("500")
MAX_QUOTED_FARE = Decimal("50000")


def _to_decimal(value: float | int | str | Decimal, label: str) -> Decimal:
    try:
        dec = value if isinstance(value, Decimal) else Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"{label} must be a valid number.") from exc
    if not dec.is_finite():
        raise ValueError(f"{label} must be a finite number.")
    return dec


def is_night_time(local_time: time, window_start: time, window_end: time) -> bool:
    """Return True if local_time falls inside the night surcharge window."""
    if window_start <= window_end:
        return window_start <= local_time < window_end
    # Overnight window (e.g., 22:00 to 05:00)
    return local_time >= window_start or local_time < window_end


def apply_rounding(amount: Decimal, mode: str, precision: int = 0) -> Decimal:
    quant = Decimal("1") if precision <= 0 else Decimal(f"1e-{precision}")
    if mode == "nearest_rupee":
        return amount.quantize(quant, rounding=ROUND_HALF_UP)
    if mode == "ceil_rupee":
        return amount.quantize(quant, rounding=ROUND_CEILING)
    if mode == "exact_paise":
        return amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return amount.quantize(quant, rounding=ROUND_HALF_UP)


def build_quote_comparison(
    estimated_fare: Decimal,
    driver_quoted_fare: Decimal,
    helpline: str | None = None,
) -> QuoteComparisonResult:
    excess = (driver_quoted_fare - estimated_fare).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    pct_diff = (
        ((driver_quoted_fare - estimated_fare) / estimated_fare) * Decimal("100")
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    if excess <= Decimal("0"):
        verdict = "fair"
        explanation = (
            f"The driver's quote (₹{driver_quoted_fare}) is within or below the "
            f"estimated tariff (₹{estimated_fare})."
        )
        suggested_response = (
            "Thank you, this fare matches the standard meter tariff. Let's go."
        )
    elif excess <= Decimal("15") or pct_diff <= Decimal("10"):
        verdict = "slightly_above"
        explanation = (
            f"The driver quoted ₹{driver_quoted_fare}, which is ₹{excess} "
            f"(+{pct_diff}%) above the estimated ₹{estimated_fare} fare."
        )
        suggested_response = (
            f"Anna, meter fare comes to around ₹{estimated_fare}. Could we go by meter "
            f"or settle close to ₹{estimated_fare}?"
        )
    else:
        verdict = "overcharged"
        helpline_note = f" (Transport helpline: {helpline})" if helpline else ""
        explanation = (
            f"The driver quoted ₹{driver_quoted_fare}, which is ₹{excess} "
            f"(+{pct_diff}%) higher than the applicable ₹{estimated_fare} fare."
        )
        suggested_response = (
            f"Anna, per the Tamil Nadu auto fare chart this trip is about "
            f"₹{estimated_fare} (meter/base ₹50 + ₹25/km). I can pay ₹{estimated_fare}, "
            f"otherwise I will take another auto.{helpline_note}"
        )

    return QuoteComparisonResult(
        driver_quoted_fare=driver_quoted_fare.quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        ),
        excess_amount=excess,
        percentage_difference=pct_diff,
        verdict=verdict,
        explanation=explanation,
        suggested_response=suggested_response,
    )


def calculate_auto_fare(
    rule: FareRule,
    *,
    distance_km: float | int | str | Decimal,
    journey_datetime: datetime,
    driver_quoted_fare: float | int | str | Decimal | None = None,
) -> FareCalculationResult:
    """Calculate deterministic auto fare and optional quote comparison without AI."""
    dist = _to_decimal(distance_km, "Distance")
    if dist <= Decimal("0"):
        raise ValueError("Distance must be greater than 0 km.")
    if dist > MAX_DISTANCE_KM:
        raise ValueError(f"Distance cannot exceed {MAX_DISTANCE_KM} km.")

    quoted_dec: Decimal | None = None
    if driver_quoted_fare is not None:
        quoted_dec = _to_decimal(driver_quoted_fare, "Driver quoted fare")
        if quoted_dec < Decimal("0"):
            raise ValueError("Driver quoted fare cannot be negative.")
        if quoted_dec > MAX_QUOTED_FARE:
            raise ValueError(f"Driver quoted fare cannot exceed ₹{MAX_QUOTED_FARE}.")

    additional_distance = max(Decimal("0"), dist - rule.included_distance_km).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    base_fare = rule.base_fare.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    additional_fare = (additional_distance * rule.additional_fare_per_km).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    regular_fare = (base_fare + additional_fare).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )

    night_active = is_night_time(
        journey_datetime.time(),
        rule.night_window.start,
        rule.night_window.end,
    )
    if night_active:
        night_adjustment = (
            regular_fare * (rule.night_multiplier - Decimal("1"))
        ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    else:
        night_adjustment = Decimal("0.00")

    raw_total = (regular_fare + night_adjustment).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    estimated_fare = apply_rounding(
        raw_total, rule.rounding_policy.mode, rule.rounding_policy.precision
    )

    steps: list[str] = [
        f"Minimum fare for first {rule.included_distance_km} km: ₹{base_fare}",
        (
            f"Additional distance: {additional_distance} km × ₹{rule.additional_fare_per_km}/km "
            f"= ₹{additional_fare}"
        ),
        f"Regular fare subtotal: ₹{regular_fare}",
    ]
    if night_active:
        steps.append(
            f"Night window ({rule.night_window.start.strftime('%H:%M')}–"
            f"{rule.night_window.end.strftime('%H:%M')}) {rule.night_multiplier}× adjustment: "
            f"+₹{night_adjustment}"
        )
    else:
        steps.append("Daytime tariff applied (no night surcharge).")

    if raw_total != estimated_fare:
        steps.append(
            f"Provisional rounding ({rule.rounding_policy.mode}): "
            f"₹{raw_total} → ₹{estimated_fare}"
        )

    comparison = (
        build_quote_comparison(estimated_fare, quoted_dec, rule.helpline)
        if quoted_dec is not None
        else None
    )

    return FareCalculationResult(
        state=rule.state,
        distance_km=dist.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        included_distance_km=rule.included_distance_km,
        additional_distance_km=additional_distance,
        base_fare=base_fare,
        additional_fare=additional_fare,
        regular_fare=regular_fare,
        is_night=night_active,
        night_multiplier=rule.night_multiplier,
        night_adjustment=night_adjustment,
        raw_total=raw_total,
        estimated_fare=estimated_fare,
        rounding_policy_mode=rule.rounding_policy.mode,
        rounding_is_provisional=rule.rounding_policy.status == "provisional",
        verification_status=rule.verification_status,
        provisional_fields=rule.provisional_fields,
        source_reference=rule.source_reference,
        effective_date=rule.effective_date,
        helpline=rule.helpline,
        breakdown_steps=tuple(steps),
        comparison=comparison,
    )

from datetime import datetime, time
from decimal import Decimal

from fastapi.testclient import TestClient
import pytest

from app.fare_engine import (
    FareRuleNotFoundError,
    apply_rounding,
    calculate_auto_fare,
    get_fare_rule,
    is_night_time,
    list_fare_rules,
)
from app.main import app


def test_tamil_nadu_rule_loaded_with_provisional_marker() -> None:
    rules = list_fare_rules()
    assert len(rules) >= 1
    tn = get_fare_rule("Tamil Nadu")
    assert tn.base_fare == Decimal("50")
    assert tn.included_distance_km == Decimal("1.8")
    assert tn.additional_fare_per_km == Decimal("25")
    assert tn.night_multiplier == Decimal("1.5")
    assert tn.rounding_policy.status == "provisional"
    assert "rounding_policy" in tn.provisional_fields
    assert "G.O. Ms. No. 366" in tn.source_reference

    with pytest.raises(FareRuleNotFoundError):
        get_fare_rule("Atlantis")


def test_minimum_fare_and_included_distance() -> None:
    tn = get_fare_rule("Tamil Nadu")
    day_dt = datetime(2026, 11, 27, 14, 0)

    short = calculate_auto_fare(tn, distance_km=0.9, journey_datetime=day_dt)
    assert short.additional_distance_km == Decimal("0.00")
    assert short.estimated_fare == Decimal("50")

    boundary = calculate_auto_fare(tn, distance_km=1.8, journey_datetime=day_dt)
    assert boundary.additional_distance_km == Decimal("0.00")
    assert boundary.estimated_fare == Decimal("50")


def test_ppt_example_additional_distance_and_quote_comparison() -> None:
    """Preserves PPT example: 6.0 km total = 1.8 km base + 4.2 km extra -> ₹50 + (₹25 * 4.2) = ₹155; quote ₹250 -> diff ₹95."""
    tn = get_fare_rule("Tamil Nadu")
    day_dt = datetime(2026, 11, 27, 11, 30)

    result = calculate_auto_fare(
        tn,
        distance_km=6.0,
        journey_datetime=day_dt,
        driver_quoted_fare=250,
    )
    assert result.included_distance_km == Decimal("1.8")
    assert result.additional_distance_km == Decimal("4.20")
    assert result.additional_fare == Decimal("105.00")
    assert result.regular_fare == Decimal("155.00")
    assert result.is_night is False
    assert result.estimated_fare == Decimal("155")
    assert result.comparison is not None
    assert result.comparison.excess_amount == Decimal("95.00")
    assert result.comparison.verdict == "overcharged"
    assert "₹155" in result.comparison.suggested_response


def test_night_fare_and_boundary_conditions() -> None:
    tn = get_fare_rule("Tamil Nadu")
    start, end = tn.night_window.start, tn.night_window.end

    assert is_night_time(time(21, 59), start, end) is False
    assert is_night_time(time(22, 0), start, end) is True
    assert is_night_time(time(23, 30), start, end) is True
    assert is_night_time(time(4, 59), start, end) is True
    assert is_night_time(time(5, 0), start, end) is False

    # 6.0 km at 23:00: ₹155 * 1.5 = ₹232.50 -> nearest rupee half-up = ₹233
    night_res = calculate_auto_fare(
        tn,
        distance_km=6.0,
        journey_datetime=datetime(2026, 11, 27, 23, 0),
    )
    assert night_res.is_night is True
    assert night_res.night_adjustment == Decimal("77.50")
    assert night_res.raw_total == Decimal("232.50")
    assert night_res.estimated_fare == Decimal("233")


def test_rounding_modes() -> None:
    assert apply_rounding(Decimal("232.50"), "nearest_rupee", 0) == Decimal("233")
    assert apply_rounding(Decimal("232.49"), "nearest_rupee", 0) == Decimal("232")
    assert apply_rounding(Decimal("232.10"), "ceil_rupee", 0) == Decimal("233")
    assert apply_rounding(Decimal("232.50"), "exact_paise", 2) == Decimal("232.50")


def test_invalid_distance_and_invalid_quote_rejected() -> None:
    tn = get_fare_rule("Tamil Nadu")
    dt = datetime(2026, 11, 27, 12, 0)

    for bad_dist in (0, -2.5, 501, "not-a-number"):
        with pytest.raises(ValueError):
            calculate_auto_fare(tn, distance_km=bad_dist, journey_datetime=dt)

    for bad_quote in (-1, 60000, "abc"):
        with pytest.raises(ValueError):
            calculate_auto_fare(
                tn,
                distance_km=3.0,
                journey_datetime=dt,
                driver_quoted_fare=bad_quote,
            )


def test_fare_api_endpoints() -> None:
    with TestClient(app) as client:
        rules_res = client.get("/api/fare/rules")
        assert rules_res.status_code == 200
        assert any(r["state"] == "Tamil Nadu" for r in rules_res.json())

        tn_res = client.get("/api/fare/rules/Tamil%20Nadu")
        assert tn_res.status_code == 200
        assert tn_res.json()["base_fare"] == 50.0
        assert tn_res.json()["included_distance_km"] == 1.8

        missing_res = client.get("/api/fare/rules/UnknownState")
        assert missing_res.status_code == 404

        calc_res = client.post(
            "/api/fare/calculate",
            json={
                "distance_km": 6.0,
                "journey_date": "2026-11-27",
                "journey_time": "14:00",
                "driver_quoted_fare": 250.0,
                "state": "Tamil Nadu",
            },
        )
        assert calc_res.status_code == 200
        body = calc_res.json()
        assert body["estimated_fare"] == 155.0
        assert body["additional_distance_km"] == 4.2
        assert body["comparison"]["excess_amount"] == 95.0

        invalid_req = client.post(
            "/api/fare/calculate",
            json={
                "distance_km": -3,
                "journey_date": "2026-11-27",
                "journey_time": "14:00",
                "state": "Tamil Nadu",
            },
        )
        assert invalid_req.status_code == 422

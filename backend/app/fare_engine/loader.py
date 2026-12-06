from datetime import time
from decimal import Decimal
import json
import os
from pathlib import Path

from app.fare_engine.models import FareRule, NightWindow, RoundingPolicy


class FareRuleNotFoundError(Exception):
    """Raised when no fare configuration exists for the requested state."""


def get_fare_rules_directory() -> Path:
    configured = os.environ.get("FARE_RULES_DIR")
    if configured:
        return Path(configured)
    # Default: <repo>/citysaathi/fare_rules relative to backend/app/fare_engine/loader.py
    return Path(__file__).resolve().parents[3] / "fare_rules"


def _parse_hhmm(value: str) -> time:
    parts = value.strip().split(":")
    if len(parts) != 2:
        raise ValueError(f"Invalid HH:MM time value '{value}'")
    return time(hour=int(parts[0]), minute=int(parts[1]))


def _parse_rule_file(path: Path) -> FareRule:
    raw = json.loads(path.read_text(encoding="utf-8"))
    nw = raw["night_window"]
    rp = raw["rounding_policy"]

    return FareRule(
        state=str(raw["state"]),
        state_slug=str(raw["state_slug"]),
        city_scope=str(raw.get("city_scope", raw["state"])),
        currency=str(raw.get("currency", "INR")),
        base_fare=Decimal(str(raw["base_fare"])),
        included_distance_km=Decimal(str(raw["included_distance_km"])),
        additional_fare_per_km=Decimal(str(raw["additional_fare_per_km"])),
        night_multiplier=Decimal(str(raw["night_multiplier"])),
        night_window=NightWindow(
            start=_parse_hhmm(nw["start"]),
            end=_parse_hhmm(nw["end"]),
            timezone=str(nw.get("timezone", "Asia/Kolkata")),
        ),
        waiting_charge_per_minute=(
            Decimal(str(raw["waiting_charge_per_minute"]))
            if raw.get("waiting_charge_per_minute") is not None
            else None
        ),
        rounding_policy=RoundingPolicy(
            mode=str(rp["mode"]),
            precision=int(rp.get("precision", 0)),
            status=str(rp.get("status", "provisional")),
            note=str(rp.get("note", "")),
        ),
        verification_status=str(raw["verification_status"]),
        provisional_fields=tuple(raw.get("provisional_fields", [])),
        source_reference=str(raw["source_reference"]),
        effective_date=str(raw["effective_date"]),
        helpline=raw.get("helpline"),
    )


def list_fare_rules(rules_dir: Path | None = None) -> list[FareRule]:
    directory = rules_dir or get_fare_rules_directory()
    if not directory.exists():
        return []
    rules: list[FareRule] = []
    for file_path in sorted(directory.glob("*.json")):
        rules.append(_parse_rule_file(file_path))
    return rules


def get_fare_rule(state: str, rules_dir: Path | None = None) -> FareRule:
    normalized = state.strip().lower().replace(" ", "_")
    for rule in list_fare_rules(rules_dir):
        if (
            rule.state_slug.lower() == normalized
            or rule.state.strip().lower() == state.strip().lower()
        ):
            return rule
    raise FareRuleNotFoundError(f"No fare rule configuration found for '{state}'.")

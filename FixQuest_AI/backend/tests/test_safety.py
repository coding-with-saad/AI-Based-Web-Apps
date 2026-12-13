"""Deterministic safety screening tests."""

import pytest

from app.ai.safety import (
    SAFE_CHECKS_HAZARD,
    apply_safety_override,
    build_safety_only_advice,
    find_blocked_advice,
    screen_symptoms,
    urgency_for_flags,
)
from app.ai.schema import AIAdvice


def advice(**overrides) -> AIAdvice:
    data = {
        "summary": "Example summary.",
        "possible_causes": [
            {"title": "Dirty filter", "explanation": "Restricted airflow.", "likelihood_label": "low"}
        ],
        "safe_checks": ["Turn the appliance off and check the filter."],
        "urgency": "low",
        "safety_warnings": [],
        "recommended_next_steps": ["Contact a qualified technician if it persists."],
        "professional_help_recommended": False,
        "disclaimer": "Advisory only.",
    }
    data.update(overrides)
    return AIAdvice(**data)


@pytest.mark.parametrize(
    ("text", "flag"),
    [
        ("There is smoke coming from the unit.", "smoke"),
        ("I saw sparks near the plug.", "sparks"),
        ("There is a burning smell from the back.", "burning_smell"),
        ("I got an electric shock when touching it.", "electric_shock"),
        ("I can smell gas in the kitchen.", "gas_smell"),
        ("The motor is overheating badly.", "severe_overheating"),
        ("I can see exposed wiring.", "exposed_wiring"),
        ("Water leaked near the electrical outlet.", "water_electricity"),
        ("I suspect a refrigerant leak.", "refrigerant_leak"),
        ("The appliance caught fire.", "fire"),
    ],
)
def test_hazard_terms_detected(text: str, flag: str) -> None:
    result = screen_symptoms(text)
    assert result.is_hazardous is True
    assert flag in result.flags


def test_ordinary_symptom_is_not_hazardous() -> None:
    result = screen_symptoms("The AC runs but does not cool the room.")
    assert result.is_hazardous is False
    assert result.flags == ()


def test_safety_override_forces_emergency_and_professional_help() -> None:
    overridden = apply_safety_override(advice(), ["smoke"])
    assert overridden.urgency == "emergency"
    assert overridden.professional_help_recommended is True
    assert overridden.safe_checks == list(SAFE_CHECKS_HAZARD)
    assert overridden.summary.startswith("Potential safety hazard")
    assert overridden.safety_warnings
    assert find_blocked_advice(overridden) == []


def test_severity_floor_for_overheating_is_high() -> None:
    overridden = apply_safety_override(advice(urgency="low"), ["severe_overheating"])
    assert overridden.urgency == "high"
    assert urgency_for_flags(["severe_overheating"]) == "high"


def test_gas_smell_is_emergency() -> None:
    overridden = apply_safety_override(advice(urgency="low"), ["gas_smell"])
    assert overridden.urgency == "emergency"


@pytest.mark.parametrize(
    "instruction",
    [
        "Open the electrical panel and inspect it.",
        "Touch the wiring to test it.",
        "Bypass the safety switch.",
        "Recharge the refrigerant yourself.",
        "Repair the gas line.",
        "Cut the wire and reconnect it.",
    ],
)
def test_blocked_advice_is_detected(instruction: str) -> None:
    assert find_blocked_advice(advice(safe_checks=[instruction])) != []


@pytest.mark.parametrize(
    "instruction",
    [
        "Do not open the electrical panel.",
        "Never touch the wiring.",
        "Avoid bypassing the safety switch.",
    ],
)
def test_negated_safe_instructions_are_allowed(instruction: str) -> None:
    assert find_blocked_advice(advice(safe_checks=[instruction])) == []


def test_safety_only_advice_is_clean_and_professional() -> None:
    safety = build_safety_only_advice(["gas_smell"])
    assert safety.urgency == "emergency"
    assert safety.professional_help_recommended is True
    assert find_blocked_advice(safety) == []
    assert safety.disclaimer

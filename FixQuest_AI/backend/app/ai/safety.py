"""Deterministic safety screening and advice override.

This module is provider-independent: it always runs and can override or replace
ordinary AI advice. It never invents an AI diagnosis.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.ai.schema import AIAdvice, PossibleCause

URGENCY_ORDER = {"low": 0, "medium": 1, "high": 2, "emergency": 3}


@dataclass(frozen=True)
class HazardRule:
    label: str
    pattern: re.Pattern[str]
    severity: str


# Order is stable for deterministic flag ordering.
HAZARD_RULES: tuple[HazardRule, ...] = (
    HazardRule("smoke", re.compile(r"\bsmoke\b|\bsmoking\b", re.I), "emergency"),
    HazardRule("sparks", re.compile(r"\bsparks?\b|\bsparking\b", re.I), "emergency"),
    HazardRule(
        "burning_smell",
        re.compile(
            r"\bburn(?:ing|ed|t)?\s+(?:smell|odor|odour)\b"
            r"|\bsmell(?:s|ing)?\s+(?:of\s+)?burning\b",
            re.I,
        ),
        "high",
    ),
    HazardRule(
        "electric_shock",
        re.compile(r"\belectric(?:al)?\s+shock\b|\bshock(?:ed|ing)?\b", re.I),
        "emergency",
    ),
    HazardRule(
        "gas_smell",
        re.compile(
            r"\bgas\s+(?:smell|leak|odor|odour)\b"
            r"|\bsmell(?:s|ing)?\s+(?:of\s+)?gas\b"
            r"|\bgas\s+leak(?:ing)?\b",
            re.I,
        ),
        "emergency",
    ),
    HazardRule(
        "severe_overheating",
        re.compile(r"\boverheat(?:ing|ed)?\b|\bextremely\s+hot\b|\btoo\s+hot\b", re.I),
        "high",
    ),
    HazardRule(
        "exposed_wiring",
        re.compile(r"\b(?:exposed|frayed|damaged|bare)\s+(?:wires?|wiring|cables?)\b", re.I),
        "high",
    ),
    HazardRule(
        "water_electricity",
        re.compile(
            r"\b(?:water|wet)\b[^.\n]{0,40}\b(?:electric(?:al)?|outlet|socket|wiring|wire)\b",
            re.I,
        ),
        "emergency",
    ),
    HazardRule("refrigerant_leak", re.compile(r"\brefrigerant\b|\bfreon\b", re.I), "high"),
    HazardRule("fire", re.compile(r"\bfire\b|\bflames?\b", re.I), "emergency"),
)

HAZARD_WARNINGS: dict[str, str] = {
    "smoke": "Smoke is a fire hazard. Leave the area and call emergency services.",
    "sparks": "Sparks can indicate a serious electrical fault. Keep distance and call emergency services.",
    "burning_smell": "A burning smell can indicate overheating or fire risk. Stop and seek professional help.",
    "electric_shock": "Electric shock is an emergency. Do not touch the appliance; seek emergency help.",
    "gas_smell": "A gas smell is an emergency. Leave the area, avoid flames/switches, and call emergency services.",
    "severe_overheating": "Severe overheating can damage the appliance or cause fire. Stop using it if safe.",
    "exposed_wiring": "Exposed wiring is dangerous. Do not touch it; contact a qualified electrician.",
    "water_electricity": "Water near electricity is an emergency. Keep away and call emergency services.",
    "refrigerant_leak": "Refrigerant is hazardous and requires a qualified technician.",
    "fire": "Fire is an emergency. Evacuate and call emergency services.",
}

SAFE_CHECKS_HAZARD: tuple[str, ...] = (
    "Keep people and pets away from the appliance and the area.",
    "If there is smoke, fire, sparks, or a burning smell, leave the area and call emergency services.",
    "If you smell gas, leave the area, avoid flames and electrical switches, and contact the gas provider or emergency services.",
    "Stop using the appliance only if it is safe to do so without touching hot, wet, or damaged parts.",
    "Do not attempt electrical, gas, or refrigerant repairs yourself; contact a qualified professional.",
    "Contact a qualified technician or emergency service before using the appliance again.",
)

SAFETY_NEXT_STEPS: tuple[str, ...] = (
    "Keep a safe distance from the appliance until it has been inspected.",
    "Contact a qualified appliance technician or emergency services as appropriate.",
    "Follow local emergency guidance for gas or electrical hazards.",
)

SAFETY_SUMMARY = (
    "Potential safety hazard detected from the described symptoms. "
    "This is deterministic safety guidance, not an AI diagnosis."
)

SAFETY_DISCLAIMER = (
    "This is automated safety guidance, not a confirmed diagnosis. "
    "Do not attempt hazardous repairs; contact a qualified professional or emergency services."
)

# Risky *instructions* that must never be emitted. Applied to actionable fields
# only (safe_checks, recommended_next_steps), with negation guards so phrases
# like "do not open the panel" are allowed.
_SAFE_NEGATION = r"(?<!not )(?<!never )(?<!avoid )"
BLOCKED_ADVICE_PATTERNS: dict[str, re.Pattern[str]] = {
    "open_panel": re.compile(
        _SAFE_NEGATION + r"\b(?:open|remove|unscrew)\b[^.\n]{0,40}\b(?:panel|cover|housing|casing)\b",
        re.I,
    ),
    "touch_wiring": re.compile(
        _SAFE_NEGATION + r"\b(?:touch|handle|grab)\b[^.\n]{0,30}\b(?:wires?|wiring|cables?)\b",
        re.I,
    ),
    "bypass_safety": re.compile(
        _SAFE_NEGATION + r"\bbypass\b[^.\n]{0,30}\b(?:safety|fuse|breaker|switch|protection)\b",
        re.I,
    ),
    "refrigerant_work": re.compile(
        _SAFE_NEGATION + r"\b(?:refill|recharge|recover|handle|work on)\b[^.\n]{0,30}\brefrigerant\b",
        re.I,
    ),
    "gas_work": re.compile(
        _SAFE_NEGATION + r"\b(?:work on|repair|open|disconnect)\b[^.\n]{0,30}\bgas\s+(?:line|pipe|valve)\b",
        re.I,
    ),
    "cut_wiring": re.compile(
        _SAFE_NEGATION + r"\b(?:cut|strip|splice|solder)\b[^.\n]{0,30}\b(?:wires?|wiring|cable)\b",
        re.I,
    ),
}


@dataclass(frozen=True)
class SafetyScreen:
    flags: tuple[str, ...]
    is_hazardous: bool
    urgency: str


def urgency_for_flags(flags: tuple[str, ...] | list[str]) -> str:
    level = 0
    for flag in flags:
        rule = next((rule for rule in HAZARD_RULES if rule.label == flag), None)
        if rule is not None:
            level = max(level, URGENCY_ORDER[rule.severity])
    return next((name for name, value in URGENCY_ORDER.items() if value == level), "low")


def screen_symptoms(text: str) -> SafetyScreen:
    """Detect hazard signals in untrusted symptom text."""
    flags = tuple(rule.label for rule in HAZARD_RULES if rule.pattern.search(text))
    return SafetyScreen(flags=flags, is_hazardous=bool(flags), urgency=urgency_for_flags(flags))


def find_blocked_advice(advice: AIAdvice) -> list[str]:
    """Return keys of any risky instructions found in actionable fields."""
    text = "\n".join([*advice.safe_checks, *advice.recommended_next_steps])
    return [name for name, pattern in BLOCKED_ADVICE_PATTERNS.items() if pattern.search(text)]


def _safety_warnings(flags: tuple[str, ...] | list[str]) -> list[str]:
    warnings: list[str] = []
    for flag in dict.fromkeys(flags):
        warning = HAZARD_WARNINGS.get(flag)
        if warning and warning not in warnings:
            warnings.append(warning)
    return warnings


def apply_safety_override(advice: AIAdvice, flags: tuple[str, ...] | list[str]) -> AIAdvice:
    """Force safety-first advice, overriding ordinary/low-urgency AI guidance."""
    unique_flags = tuple(dict.fromkeys(flags))
    if not unique_flags:
        return advice

    warnings = _safety_warnings(unique_flags)
    for warning in advice.safety_warnings:
        if warning not in warnings:
            warnings.append(warning)

    urgency = advice.urgency
    floor = urgency_for_flags(unique_flags)
    if URGENCY_ORDER[floor] > URGENCY_ORDER[urgency]:
        urgency = floor

    return advice.model_copy(
        update={
            "summary": SAFETY_SUMMARY,
            "safe_checks": list(SAFE_CHECKS_HAZARD),
            "urgency": urgency,
            "safety_warnings": warnings[:15],
            "recommended_next_steps": list(SAFETY_NEXT_STEPS),
            "professional_help_recommended": True,
            "disclaimer": SAFETY_DISCLAIMER,
        }
    )


def build_safety_only_advice(flags: tuple[str, ...] | list[str]) -> AIAdvice:
    """Deterministic, non-AI safety guidance for hazardous input on provider failure."""
    unique_flags = tuple(dict.fromkeys(flags))
    return AIAdvice(
        summary=SAFETY_SUMMARY,
        possible_causes=[
            PossibleCause(
                title="Potential safety hazard",
                explanation="The described symptoms include signals that require safety-first handling.",
                likelihood_label="high",
            )
        ],
        safe_checks=list(SAFE_CHECKS_HAZARD),
        urgency=urgency_for_flags(unique_flags) or "high",
        safety_warnings=_safety_warnings(unique_flags),
        recommended_next_steps=list(SAFETY_NEXT_STEPS),
        professional_help_recommended=True,
        disclaimer=SAFETY_DISCLAIMER,
    )

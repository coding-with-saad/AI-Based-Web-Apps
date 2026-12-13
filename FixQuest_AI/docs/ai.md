# FixQuest AI — AI Diagnosis & Safety

> Status: Phase 08 engine + Phase 09 persistence. `POST /api/v1/diagnoses`
> persists validated, safety-screened results; owner-scoped history and
> feedback are in `app/routes/diagnoses.py`. No real AI provider is configured
> or called in tests (HTTP is mocked).

## 1. Provider abstraction

- `DiagnosisProvider` (abstract) defines `name` and async `generate(...)`.
- Default implementation: `OpenAICompatibleProvider` — async `httpx` call to
  `{AI_BASE_URL}/chat/completions`, JSON-object response format.
- `build_provider()` reads server-side settings and raises
  `MissingAIKeyError` when `AI_API_KEY` or `AI_MODEL` is absent.
- Providers are injectable (tests use fakes; a different provider can be added
  without changing the service).
- Keys are read from backend env only; they are never sent to the frontend,
  never logged, and never included in error messages.

Configuration:

| Variable | Purpose |
| --- | --- |
| `AI_PROVIDER` | Provider identifier (diagnostics) |
| `AI_API_KEY` | Secret key (server-side only) |
| `AI_MODEL` | Model id |
| `AI_BASE_URL` | OpenAI-compatible base URL |
| `AI_TIMEOUT_SECONDS` | Per-attempt timeout |
| `AI_MAX_RETRIES` | Bounded retries (capped at 5) |

## 2. Request/output validation

- Symptom text: trimmed, required, **1–2000** characters; treated as untrusted
  data (fenced in the prompt, instructions inside it are ignored).
- Output must match `AIAdvice` exactly (`extra="forbid"`):
  `summary`, `possible_causes[{title, explanation, likelihood_label}]`,
  `safe_checks`, `urgency` (`low|medium|high|emergency`),
  `safety_warnings`, `recommended_next_steps`,
  `professional_help_recommended`, `disclaimer`.
- Arrays are bounded (≤10 causes, ≤15 items per list); invalid/extra fields,
  bad enums, or missing fields → `AIOutputError`.

## 3. Deterministic safety screening

Runs independently of the provider, on symptom text **and** as an override.

Detected signals (flag → severity floor):
`smoke`, `sparks`, `fire`, `electric_shock`, `gas_smell`,
`water_electricity` → **emergency**;
`burning_smell`, `severe_overheating`, `exposed_wiring`,
`refrigerant_leak` → **high**.

On a match, the service overrides ordinary advice:
- `urgency` raised to at least the severity floor;
- `summary` replaced with a safety-first summary;
- `safe_checks` replaced with deterministic safe actions;
- safety warnings prepended;
- `recommended_next_steps` replaced with professional-help steps;
- `professional_help_recommended = true`;
- disclaimer replaced with a safety disclaimer.

Blocked **instructions** are never emitted: opening panels, touching/handling
wiring, bypassing safety devices, refrigerant work, gas-line work, cutting/
soldering wiring. Actionable fields containing these cause the AI output to be
rejected. Negated advice ("do not open the panel") is allowed.

## 4. Failure behavior — no fabrication

| Failure | Result |
| --- | --- |
| Missing key/model | `503 AI_UNAVAILABLE` (unless hazardous input) |
| Timeout / HTTP error | bounded retries, then `503 AI_UNAVAILABLE` |
| Malformed/invalid JSON or schema | `AIOutputError` → `503 AI_UNAVAILABLE` |
| Blocked (unsafe) advice | rejected → `503 AI_UNAVAILABLE` |
| Hazardous input **and** provider failure | deterministic **safety-only** response, `ai_generated=false`, `provider="safety_rules"` |

The safety-only response is clearly labeled, is not presented as an AI
diagnosis, recommends professional help, and contains no blocked advice.

## 5. Tests (mocked, no real key)

- Hazard term detection for all signals; ordinary symptoms unflagged.
- Override severity/urgency/warnings; blocked-advice detection; negation allowed.
- Provider: valid parse, auth header/endpoint, malformed JSON/envelope, HTTP
  error, network timeout, missing key/model; error strings contain no key.
- Service: valid AI, hazard override, injection-like input still screened,
  timeout (fail vs safety-only), missing key (fail vs safety-only), malformed
  output, blocked advice, input bounds, bounded retries, strict schema.

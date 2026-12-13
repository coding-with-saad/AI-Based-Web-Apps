# FixQuest AI — OpenCode Prompt Pack

A phased prompt sequence for building FixQuest AI with OpenCode CLI agents, including DeepSeek and other coding models.

## Use
1. Extract this ZIP.
2. Open the actual project root in OpenCode.
3. Read `PROJECT_CONTEXT.md`.
4. Send `prompts/00_MASTER_INSTRUCTIONS.md`.
5. Send prompts `01` through `23` one at a time, in order.
6. Use `24_RECOVERY_AND_HANDOFF.md` if context is lost or you switch models.
7. Review each completion report and run the checks before moving on.

## Important
No prompt can guarantee zero bugs. This pack reduces risk through incremental implementation, explicit database ownership rules, idempotent indexes, tests, security checks, and a final audit. A phase is not complete just because files exist; tests and actual behavior must be verified.

Free/smaller models: keep one phase per request, do not paste the whole pack at once, require repository inspection, and ask for a short summary if context is low. Never let the agent invent credentials or claim unrun tests passed.

## Scope
The MVP is a useful university project, not a full service marketplace. Technician directory is informational. Maintenance reminders are in-app unless a real notification service is implemented. External AI is configured server-side; provider selection can happen later.

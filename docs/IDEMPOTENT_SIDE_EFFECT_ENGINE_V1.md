# Idempotent Side-Effect Engine v1

## Scope
Applies to all backend side effects:
- booking creation
- handoff/escalation
- lead creation/update
- resolve transition
- notifications

## Rules
- Backend is sole authority for `handoff_started`, `booked`, `resolved`, `lead_created`.
- Every side effect must be idempotent and retry-safe.
- Retries must not duplicate side effects.

## Key Format
- `session_id + message_id + side_effect_type + normalized_action_payload`

## Normalization
`normalized_action_payload` canonicalization:
- trim strings
- lowercase where applicable
- sort unordered keys
- remove non-semantic differences (empty/null noise)

## Expected Behavior
- Duplicate webhook/tool retries resolve to the same idempotency key.
- First successful execution performs side effect.
- Subsequent retries return safe no-op semantics.

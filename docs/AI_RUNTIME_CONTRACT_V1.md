# AI Runtime Contract v1

## System Principle
The model chooses intent and proposed `ui_action`; the backend validates, renders, transitions state, and confirms all side effects.

## Canonical Session Fields
- `first_responder_mode`: `ai_first | hybrid | human_only`
- `owner_type`: `ai | human`
- `lifecycle_state`: `open | ai_active | handoff_pending | human_active | resolved`
- `trust_state`: `grounded | needs_clarification | escalate_required`
- `current_issue_type`: `support | sales | billing | security | legal | general`
- `locale`, `response_language`, `ai_disclosure_required`
- `business_hours_policy`, `out_of_hours_policy`
- `side_effect_state` (backend write only): `handoff_started`, `booked`, `resolved`, `lead_created`

## Canonical Message Fields
- `message_id`, `sender`, `timestamp`, `text`
- `ui_action` (required for outbound assistant/system messages)
- `options[]` (required for choice actions only, 2-4 items)
- `sources[]` (optional)
- `phase`: `commentary | final_answer`

## UI Action Enum v1
- `free_text_reply`
- `offer_choices`
- `offer_times`
- `show_articles`
- `ask_email`
- `ask_phone`
- `ask_name`
- `ask_reason`
- `collect_description`
- `collect_order_id`
- `collect_account_identifier`
- `show_handoff_form`
- `confirm_handoff`
- `handoff_waiting`
- `confirm_resolution`
- `resolved_state`

## Action Conditions
- Choice actions: `offer_choices | offer_times | confirm_resolution`
- `options` is required for choice actions and must be 2-4 entries.
- `options` must be absent for non-choice actions.
- `confirm_resolution` default options:
  - `Yes, solved` (`yes_solved`)
  - `No, still need help` (`no_need_help`)
- Only `yes_solved` can allow `ai_active -> resolved`.

## Lifecycle Rules
- `open -> ai_active` for `ai_first`, or `hybrid` when humans unavailable.
- `open -> human_active` for `human_only`, or `hybrid` when humans available.
- `ai_active -> handoff_pending -> human_active` only after successful backend escalation/assignment.
- `ai_active -> resolved` only after explicit visitor confirmation and persisted confirmation event.

## Side-Effect Truth
Only backend-confirmed operations can set:
- `handoff_started`
- `booked`
- `resolved`
- `lead_created`

All side effects are idempotent using:
- `session_id + message_id + side_effect_type + normalized_action_payload`

`normalized_action_payload` canonicalizes values by trimming, lowercasing where applicable, sorting unordered keys, and removing non-semantic differences.

## Trust Layer Policy v1
- High confidence `>= 0.78`: grounded answer allowed.
- Medium confidence `0.55-0.77`: ask one clarifying question, or provide a clearly qualified low-risk answer.
- Low confidence `< 0.55`: do not provide authoritative answer; clarify or escalate.

Mandatory escalation triggers:
- Billing/security/legal/account-risk
- Explicit human request
- Repeated failure/frustration
- Containment limits exceeded

## Progress and Containment
Progress is true only when at least one occurs:
- Valid newly required user data is received
- Lifecycle advances legally
- Trust state improves to `grounded`
- Backend-confirmed side effect completes

Containment thresholds:
- Max 4 AI turns without progress -> escalate
- Max 2 failed clarifications -> escalate

## Model/API Policy
- Core model: `gpt-5.4`
- Interface: Responses API
- Reasoning defaults:
  - routing/tagging: `none`
  - normal turns: `none|low`
  - multi-source synthesis: `low|medium`
- `gpt-5.4-pro`: offline eval/break-glass only


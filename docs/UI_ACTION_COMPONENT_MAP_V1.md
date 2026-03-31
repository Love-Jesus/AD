# UI Action -> Widget Component Map v1

## Mapping
- `free_text_reply` -> text bubble
- `offer_choices` -> quick-reply button group (2-4)
- `offer_times` -> slot button group (2-4)
- `show_articles` -> source/article chip list
- `ask_email` -> email input
- `ask_phone` -> phone input
- `ask_name` -> name input
- `ask_reason` -> reason select input
- `collect_description` -> multiline text input
- `collect_order_id` -> order ID text input
- `collect_account_identifier` -> account identifier text input
- `show_handoff_form` -> handoff form card
- `confirm_handoff` -> handoff confirmation state card
- `handoff_waiting` -> waiting status card
- `confirm_resolution` -> resolution confirmation buttons
- `resolved_state` -> resolved state card

## Rendering Rules
- Choice actions always render buttons and enforce 2-4 options.
- Non-choice actions must not render options.
- Form/capture actions render input controls, not button groups.
- State transitions (handoff/resolution) must always be visible in widget UI.

## Fallback Rules
- Missing `confirm_resolution` options fallback to:
  - `Yes, solved` (`yes_solved`)
  - `No, still need help` (`no_need_help`)
- Missing `offer_choices` options fallback to support/sales clarify presets.

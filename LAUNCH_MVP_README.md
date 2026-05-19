# Launch Scope Freeze (MVP)

## Goal
Ship a focused MVP:
- AI website agent
- Website chat widget
- Shared inbox / human takeover
- Hosted help center
- Workspace billing

## Frozen Features (Launch)
1. Workflows / automation builder
2. Support email channel
3. HubSpot + CRM syncs
4. Voice/realtime calling
5. Agency/multi-workspace positioning
6. Advanced automations

## How Features Are Disabled
- Hide from navigation and settings cards.
- Add route guards that redirect non-internal users.
- Gate server handlers and UI with feature flags.
- Keep implementation code in repo; do not delete before MVP learning cycle.

## Required Flags
- `VITE_FEATURE_WORKFLOWS=false`
- `VITE_FEATURE_SUPPORT_EMAIL=false`
- `VITE_FEATURE_INTEGRATIONS=false`
- `VITE_FEATURE_AGENCY=false`
- `VITE_FEATURE_AUTOMATIONS=false`
- `VITE_FEATURE_HELP_CENTER_CUSTOM_DOMAINS=false` (default off; enable only after explicit go/no-go check)
- `WIDGET_REALTIME_ENABLED=false` (server-side hard kill for voice/realtime endpoints)

## Re-enable Conditions
- At least 3 paying customers request the feature in the same quarter.
- Core MVP activation and retention are stable.
- Feature has an owner, instrumentation, and support runbook.
- End-to-end test coverage exists for the feature’s critical path.
- No open P0/P1 issues in related modules.

## Internal-only Access
- Diagnostics pages/tools are internal-only until explicitly approved.

## Change Control
- Any scope expansion must update this file and launch checklist in the same PR.

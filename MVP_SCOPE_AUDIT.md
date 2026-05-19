# MVP Scope Audit

Last updated: 2026-04-28

## Summary

The MVP scope is now documented and partially enforced through launch flags. The main app hides or redirects several non-MVP surfaces when flags are false, and public landing copy has been tightened to avoid promising frozen integrations, calendar automation, Slack alerts, or support email.

## Verified In Code

Launch flags live in:

- `/Users/junior/Documents/adealo.com/Adealo/src/config/launch-flags.ts`

Default behavior:

- `workflows`: false
- `supportEmailChannel`: false
- `integrations`: false
- `agencyExperience`: false
- `advancedAutomations`: false
- `helpCenterCustomDomains`: false

Gated surfaces observed:

- `/widget`, `/widget/:widgetId/coverage`, `/agents`, `/create-agent`, `/create-widget`, and `/team` redirect to MVP settings sections unless `agencyExperience` is enabled.
- Settings hides support email/inbox setup unless `supportEmailChannel` is enabled.
- Settings hides workflows/automation unless both `workflows` and `advancedAutomations` are enabled.
- Settings hides connected-app integrations unless `integrations` is enabled.
- Help Center receives `enableCustomDomains={launchFlags.helpCenterCustomDomains}`.
- Customer panel hides HubSpot details when `integrations` is disabled.
- Widget config returns `features.voice.enabled: false`.
- Functions realtime endpoints are controlled by `WIDGET_REALTIME_ENABLED`, default false.

Changed in this pass:

- Dashboard empty-state no longer advertises Automation/Rules when automation flags are false.
- Dashboard empty-state copy now says "live chat, AI agent, and help center" instead of automation.
- Landing page no longer renders the native integrations section.
- Landing pricing no longer promises Email Support, Calendar Integration, or Slack Alerts.
- Landing hero/FAQ/demo/outcomes copy now describes AI chat, qualified conversations, help center, and human handoff.

## Remaining Manual Checks

- Confirm no direct URL to a frozen settings section renders a frozen panel for admins.
- Confirm search in Settings does not expose hidden frozen sections.
- Confirm non-admin users cannot reach `/__ops`.
- Confirm production/beta environment variables set all MVP flags to false.
- Confirm no pricing copy in the deployed build promises deferred features.
- Confirm widget config in staging returns `features.voice.enabled: false`.
- Confirm realtime endpoints return disabled responses unless `WIDGET_REALTIME_ENABLED=true` is explicitly set.

## Known Non-Blocking Debt

- Landing page still contains unused CSS for the removed integrations section. It is not rendered and does not affect user-facing scope.
- Platform lint has a large warning baseline. The beta gate currently allows this through `lint:ci`, but warnings touching auth, billing, security rules, tenant isolation, or agent side effects should be treated as release risks.

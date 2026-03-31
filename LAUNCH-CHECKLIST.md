# Adealo Launch Checklist (Ship-Now Scope)

Last updated: 2026-03-17

Status key: [x] done, [~] partial, [ ] todo

## 1) Core Flows (must pass before real testing)
- [x] Signup with email/password
- [x] Signup with Google and Microsoft
- [x] Workspace creation after signup
- [x] Team invitation accept flow
- [x] Email verification trigger on signup
- [x] Password reset flow
- [x] Password change flow
- [x] Trial start logic on new workspace
- [x] Billing checkout + subscription webhook sync
- [~] Downgrade/cancel edge-case UX pass
- [x] Customer data deletion (visitor data)
- [x] User account deletion flow (self-delete with owner guardrail)

## 2) Email Quality (launch-critical)
- [x] Team invitation email template exists (`templates/team-invitation`) with branded copy
- [x] Widget install email exists with branded HTML template
- [x] Build complete branded HTML set for auth/billing/lifecycle emails
- [~] SPF/DKIM/DMARC production verification checklist completed (runbook + DNS CLI verifier in place; production DNS pass execution pending) — see `EMAIL-PRODUCTION-VALIDATION.md`
- [~] Bounce + complaint handling validated end-to-end (Resend webhook + suppression pipeline implemented; smoke script and runbook in place, production webhook event execution pending) — see `EMAIL-PRODUCTION-VALIDATION.md`
- [x] QA every email link/domain/footer/legal line (`npm --prefix functions run qa:emails`)

## 3) Real Testing Readiness (go/no-go gates)
- [~] Staging env configured to production-like values (`testing/.env.staging.example` added; final staging values/sign-off pending)
- [~] Run full certifier suite in `testing/` and archive report (scripts + report archive/check commands added; execution pending)
- [~] Manual E2E test pass for all core flows (`testing/MANUAL-E2E-CHECKLIST.md` added; execution pending)
- [ ] Widget install + first conversation test on real domains
- [~] Billing edge-case tests (failed card, retry, cancel, re-activate) automation present in `billingFlows` module; execution/sign-off pending
- [~] 48h soak test with error-rate thresholds (`testing/scripts/soak.mjs` added; execution pending)
- [ ] Zero open P0/P1 issues
- [ ] Two consecutive green runs before go-live

## 4) Google Verification (Calendar scope)
- [~] Google OAuth scopes implemented in code
- [ ] Record verification video (full user auth + calendar scope usage)
- [ ] Submit OAuth verification package to Google
- [ ] Ensure privacy policy and consent-screen text match exact scope usage
- [ ] Track submission status and remediation tasks until approved

## 5) Critical Ops Minimum (/__ops)
- [x] Hidden `/__ops` route exists
- [x] Access restricted to super-admin/allowlist
- [x] Basic health/growth cards implemented
- [x] Add minimum live cards: AI errors, email failures, widget errors, functions errors
- [x] Add team-level AI usage card (today/7d) + top offenders
- [x] Add simple incident stream (time, component, team, severity)
- [x] Add kill switches UI: AI off / degraded / handoff-only per team
- [x] Confirm no raw chat transcripts or prompt payloads are exposed

## 6) Launch Packaging (non-bloat)
- [x] Final landing page copy aligned with actual shipped features
- [~] Pricing page checked against real plan behavior (`LAUNCH-PACKAGING.md` checklist added; sign-off pending)
- [~] 5-minute demo script finalized and rehearsed (draft added in `LAUNCH-PACKAGING.md`; rehearsal pending)
- [~] 1-2 core use-case screenshots prepared (capture list + target folder defined in `LAUNCH-PACKAGING.md`; images pending)
- [~] One-page positioning statement finalized (draft added in `LAUNCH-PACKAGING.md`; final wording pending)

## Definition of Ready for Real Testing
All items in sections 1-4 are complete, and section 5 has at least the critical minimum cards + kill switches in place.

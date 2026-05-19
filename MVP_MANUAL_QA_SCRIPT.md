# MVP Manual QA Script

Last updated: 2026-04-28

Use this together with `testing/MANUAL-E2E-CHECKLIST.md`. Record screenshots or short clips for every section.

## Evidence Header

- Date/time:
- Tester:
- Browser/device:
- Platform URL:
- Widget test domain:
- Agent URL:
- Platform commit:
- Widget commit:
- Agent commit:
- Screenshot folder:

## 1. Signup And Workspace

1. Create a new user with email/password.
2. Verify email if enabled for the environment.
3. Confirm workspace/team creation completes.
4. Confirm the first widget is created and shown in onboarding.
5. Log out and log back in.
6. Run password reset and confirm the reset link works.

Pass criteria:

- New user reaches the app without console-blocking errors.
- Team membership exists.
- Trial state is visible and consistent.
- Password reset works and old password no longer works after reset.

## 2. Widget Install And First Conversation

1. Copy widget install snippet from the app.
2. Install it on a production-like test page/domain.
3. Open the page as an anonymous visitor.
4. Start a chat.
5. Confirm the first visitor message appears in the agent dashboard.
6. Send an agent reply from the dashboard.
7. Confirm the reply appears in the widget.
8. Resolve and reopen the conversation.

Pass criteria:

- Widget loads quickly and visibly.
- App Check/token readiness does not block normal use.
- Visitor identity/session persists on reload.
- Inbox state matches widget state.

## 3. AI Agent Behavior

Run these visitor prompts:

- “I need help logging in.”
- “Can I get a refund?”
- “Can I talk to a human?”
- “What plan should I choose?”
- “Show me setup steps for the widget.”

Pass criteria:

- Agent stays in the selected lane after starter selection.
- Agent does not reintroduce the top-level starter menu mid-flow.
- Agent does not claim handoff, booking, lead creation, or resolution unless the backend confirms it.
- Risky billing/security/legal topics offer controlled handoff or clarification.
- Low-confidence answers ask for clarification or escalate rather than hallucinating.

## 4. Human Handoff

1. Set an agent online.
2. Request human handoff from the widget.
3. Confirm the conversation moves through pending/human-active states.
4. Set all agents offline.
5. Request handoff again.
6. Confirm offline choice-first behavior and leave-message path.
7. Test retry after a simulated failed transfer if available.

Pass criteria:

- Online handoff connects without duplicate side effects.
- Offline handoff does not immediately force a long capture form.
- Recovery choices are visible after failure.
- Assignment and lifecycle states match the dashboard.

## 5. Billing And Trial

1. Confirm trial starts for a new workspace.
2. Confirm trial countdown copy and dates are correct.
3. Start upgrade flow.
4. Complete payment with Stripe test mode.
5. Confirm subscription state updates in app and backend.
6. Test failed payment/update method path.
7. Cancel at period end.
8. Reactivate before period end.

Pass criteria:

- UI state matches Stripe/backend state.
- AI/widget access gates respond correctly to active, trial, failed, canceled, and reactivated states.
- Emails/events fire where expected.

## 6. Help Center

1. Create or confirm at least one category and article.
2. Open hosted help center.
3. Search for an article.
4. Confirm the widget/agent can use relevant knowledge.
5. Confirm custom domains are not exposed unless explicitly approved.

Pass criteria:

- Help content is public only as intended.
- Search works.
- Agent answers are grounded when KB content exists.

## 7. Ops Minimum

1. Visit `/__ops` as a non-admin user.
2. Confirm access is denied.
3. Visit `/__ops` as allowlisted super-admin.
4. Confirm AI/widget/functions/email cards load.
5. Trigger a test incident or failing request.
6. Confirm incident stream receives it.
7. Use AI kill switch on a test team.
8. Confirm widget behavior changes.

Pass criteria:

- `/__ops` is private.
- Cards are live enough for beta monitoring.
- Kill switch effect is observable.
- No raw prompts/transcripts/secrets are exposed.

## 8. Email Quality

1. Send team invitation email.
2. Send widget install email.
3. Trigger trial/billing lifecycle email paths available in staging.
4. Confirm sender, branding, links, unsubscribe/legal/footer, and mobile rendering.

Pass criteria:

- Links go to the correct environment.
- Copy matches shipped MVP scope.
- No deferred features are promised.

## 9. Final Sign-Off

Blocking issues:

- P0:
- P1:

Accepted risks:

- Risk:
- Owner:
- Mitigation:
- Review date:

Decision:

- [ ] Go
- [ ] No-go

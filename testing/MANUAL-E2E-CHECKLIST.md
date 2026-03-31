# Manual E2E Checklist (Real Testing Gate)

Last updated: 2026-03-17

Status key: `[x]` pass, `[~]` partial, `[ ]` not run

## A) Auth and account
- [ ] Signup with email/password
- [ ] Signup with Google
- [ ] Signup with Microsoft
- [ ] Email verification completes and user can continue
- [ ] Password reset link works and expires correctly
- [ ] Password change from settings works
- [ ] Team invitation accept flow works (new and existing user)

## B) Trial and billing lifecycle
- [ ] Trial starts on workspace creation
- [ ] Trial countdown visible and accurate
- [ ] Trial expiration gating triggers correctly
- [ ] Upgrade from trial to paid succeeds
- [ ] Payment failed path handled (retry/update payment method)
- [ ] Cancel at period end path handled
- [ ] Re-activate canceled subscription path handled
- [ ] Account deletion flow works with owner guardrail
- [ ] Privacy data deletion flow works

## C) Widget and inbox
- [ ] Widget install on real domain (production-like host)
- [ ] First visitor conversation appears in inbox
- [ ] Agent reply delivered to widget
- [ ] Resolve/reopen flow updates conversation status correctly
- [ ] Team inbox routing works (if mailbox connected)

## D) Email transactional quality
- [ ] Team invitation email renders and links are correct
- [ ] Widget install email renders and links are correct
- [ ] Trial lifecycle emails send at expected milestones
- [ ] Billing lifecycle emails send on relevant events

## E) Ops minimum
- [ ] `/__ops` accessible only by allowlisted super-admin
- [ ] Live cards update (AI/email/widget/functions)
- [ ] Team usage/top offenders visible
- [ ] Incident stream receives new incidents
- [ ] Kill switches update team AI mode and effect is observable
- [ ] No raw transcript/prompt payloads exposed

## Evidence to attach per run
- Date/time:
- Environment URL(s):
- Tester:
- Build/hash:
- Screenshot folder:
- Notes:
- Blocking issues (P0/P1 only):

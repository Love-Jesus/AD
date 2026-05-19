# MVP Beta Release Checklist

Last updated: 2026-04-28

This is the go/no-go checklist for the frozen MVP scope:

- AI website agent
- Website chat widget
- Shared inbox / human takeover
- Hosted help center
- Workspace billing

Deferred scope must remain hidden or hard-gated:

- Workflows / automation builder
- Support email channel
- CRM integrations
- Voice/realtime calling
- Agency/multi-workspace positioning
- Advanced automations
- Help center custom domains

## 1. Source Control Gate

- [ ] Platform repo has no unrelated dirty changes.
- [ ] Widget repo is synced with origin and no longer `ahead/behind`.
- [ ] Agent repo has no unrelated dirty changes.
- [ ] Generated artifacts policy is decided: either commit release `dist` outputs intentionally or exclude them consistently.
- [ ] Final beta candidate branch/commit hash is recorded.

Evidence:

```bash
git -C /Users/junior/Documents/adealo.com/Adealo status --short --branch
git -C /Users/junior/Documents/adealo.com/chat-widget status --short --branch
git -C /Users/junior/Documents/adealo-assistant status --short --branch
```

## 2. Local Build And Test Gate

Run from `/Users/junior/Documents/adealo.com/Adealo`:

```bash
npm run lint:ci
npm --prefix functions run lint
npm run build
npm --prefix functions run build
npm --prefix functions run test:lifecycle
npm run build:landing
npm run build:help
npm run secrets:scan
```

Run from `/Users/junior/Documents/adealo.com/chat-widget`:

```bash
npm run build
npm test
npm run test:e2e
```

Run from `/Users/junior/Documents/adealo-assistant`:

```bash
.venv/bin/pytest -q
python3 -m py_compile main.py kb_retrieval.py
```

Release rule:

- [ ] All commands pass.
- [ ] Lint warnings are recorded. Current baseline observed on 2026-04-28: `0 errors, 840 warnings`.
- [ ] Any new warning category touching auth, billing, tenant isolation, security rules, or agent side effects is triaged before beta.

## 3. Staging Certifier Gate

Run from `/Users/junior/Documents/adealo.com/Adealo/testing`:

```bash
npm run run:full
npm run report:check
npm run report:archive

npm run run:go-live
npm run report:check
npm run report:archive

npm run run:billing
npm run report:check
npm run report:archive
```

Optional but recommended:

```bash
ALLOW_DESTRUCTIVE=1 node run.mjs --staging --only=privacyFlows --cleanup --verbose --report=reports/privacy-flows-check-latest.json
node run.mjs --staging --only=tenantIsolation --cleanup --verbose --report=reports/tenant-isolation-check-latest.json
node run.mjs --staging --only=rateLimits --cleanup --verbose --report=reports/rate-limits-check-latest.json
```

Release rule:

- [ ] Fresh report date matches release candidate date.
- [ ] `FAIL=0`.
- [ ] Any `SKIP` is explicitly accepted or re-run with the required env/flag.
- [ ] Billing test report proves trial, checkout/setup intent, cancel, and payment-method paths expected for beta.
- [ ] Tenant isolation and rate-limit reports are fresh.

## 4. Manual QA Gate

Use:

- `/Users/junior/Documents/adealo.com/Adealo/testing/MANUAL-E2E-CHECKLIST.md`
- `/Users/junior/Documents/adealo.com/Adealo/MVP_MANUAL_QA_SCRIPT.md`

Release rule:

- [ ] All launch-critical manual checks pass.
- [ ] Screenshots or recordings are attached.
- [ ] Tester, environment URLs, build/hash, and time window are recorded.
- [ ] Zero open P0/P1 issues.

## 5. MVP Flag Gate

Production/beta environment values:

```bash
VITE_FEATURE_WORKFLOWS=false
VITE_FEATURE_SUPPORT_EMAIL=false
VITE_FEATURE_INTEGRATIONS=false
VITE_FEATURE_AGENCY=false
VITE_FEATURE_AUTOMATIONS=false
VITE_FEATURE_HELP_CENTER_CUSTOM_DOMAINS=false
WIDGET_REALTIME_ENABLED=false
ALLOW_CUSTOM_SYSTEM_PROMPT=false
STRICT_DEPENDENCY_STARTUP=true
```

Release rule:

- [ ] Frozen features are absent from navigation and settings for non-internal users.
- [ ] Routes for frozen features redirect or deny non-internal users.
- [ ] Server handlers for frozen features are App Check/auth protected or hard disabled.
- [ ] Voice/realtime widget UI remains unavailable in beta.

## 6. Operational Gate

- [ ] Agent `/health` returns 200.
- [ ] Agent `/ready` returns 200 in staging/beta.
- [ ] Platform `/__ops` is accessible only to super-admin allowlist.
- [ ] Ops cards show AI, widget, email, and functions status.
- [ ] Kill switches update AI mode and the effect is observable in a test conversation.
- [ ] Sentry is enabled for platform, functions, widget, and agent with beta/prod release tags.
- [ ] No raw prompts, API secrets, App Check tokens, or transcripts are exposed in client-visible logs.

## 7. Go/No-Go Decision

Go only when:

- [ ] Local gates pass.
- [ ] Fresh staging gates pass.
- [ ] Manual QA passes.
- [ ] Feature flags are locked to MVP scope.
- [ ] Ops and rollback path are verified.
- [ ] Two consecutive green runs exist on the final candidate.

Decision:

- Date/time:
- Environment:
- Candidate commit/hash:
- Go/no-go:
- Known accepted risks:
- Approver:

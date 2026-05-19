# Launch Certifier (staging-first)

This is a comprehensive, **staging-first** verification suite for the Adealo platform. It validates
rules, auth, tenant isolation, RTDB/Storage constraints, rate limits, and minting endpoints.

## Safety
- **Do not run against production** unless you explicitly understand the destructive tests.
- Some tests create/delete data, create users, and can call privacy APIs.

## Setup (Node 20+)
```bash
cd /Users/junior/Documents/adealo.com/Adealo/testing
npm i
```

## Required env (.env)
Start from template:
```bash
cp .env.staging.example .env
```

Then set real values:
```bash
GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/service-account.json
FIREBASE_PROJECT_ID=your-staging-project-id
FIREBASE_API_KEY=YOUR_WEB_API_KEY
FIREBASE_AUTH_DOMAIN=your-staging-project.firebaseapp.com
FIREBASE_DATABASE_URL=https://your-staging-project-default-rtdb.firebaseio.com
FIREBASE_STORAGE_BUCKET=your-staging-project.firebasestorage.app
FIREBASE_APP_ID=YOUR_WEB_APP_ID

BASE_URL=https://us-central1-your-staging-project.cloudfunctions.net
AGENT_BASE_URL=https://<your-agent-host>
API_SECRET=YOUR_AGENT_API_SECRET

WIDGET_ORIGIN=https://staging.yourdomain.com
DISALLOWED_ORIGIN=https://example.com

# Optional overrides
WIDGET_ALLOWED_ORIGINS=https://staging.yourdomain.com
REPORT_PATH=certifier-report.json
```

## Run
```bash
npm run run:full
# Writes certifier-report.json in this folder
```

## Go-live flow module
To run only the launch-critical flow checks (signup -> onboarding -> trial -> payment -> widget install -> first conversation):
```bash
npm run run:go-live
```

## AI conversation evals
To run the offline MVP AI eval harness:
```bash
npm run run:ai-evals
```

Useful focused runs:
```bash
node run.mjs --only aiConversationEvals --scenario small-saas-pricing-demo-001 --verbose
node run.mjs --only aiConversationEvals --failed --verbose
```

By default, the harness loads company fixtures and scenario JSON from `evals/`, runs each conversation through the real agent `process_message` path with deterministic mocked OpenAI/KB/tool dependencies, and writes:

- `reports/ai-conversation-evals/latest.json`
- `reports/ai-conversation-evals/latest.md`
- timestamped history reports under `reports/ai-conversation-evals/history/`

This module is offline-only and does not require Firebase staging env vars.

To spend OpenAI API tokens and let the real model generate replies through the agent path, set `OPENAI_API_KEY` and add `--live-ai`:
```bash
OPENAI_API_KEY=... node run.mjs --only aiConversationEvals --scenario small-saas-pricing-demo-001 --live-ai --verbose
```

Live AI mode still uses fixture KB/tool data by default, so it tests model behavior against controlled company knowledge without creating real bookings, handoffs, or CRM records.

Phase 1 live fixture batch:
```bash
OPENAI_API_KEY=... node run.mjs --only aiConversationEvals --live-ai --kb-source=fixture --batch=critical15 --max-live-cost 10 --max-turns 8 --verbose
```

Phase 1 live reports include run IDs, git commit, model/provider metadata, token usage, estimated cost, live-agent-path proof, transcripts, KB sources, tool calls, UI actions, failures, severity, and fix category. Phase 1 intentionally does not include AI judge, staging KB, Playwright, or full grounding validation.

## Billing edge-case module
```bash
npm run run:billing
```

Notes:
- Billing/activation steps run in test mode only and require `ALLOW_BILLING=1`, `BILLING_MODE=test`, `BILLING_TEST_TOKEN`, and Stripe test env vars.
- If billing env vars are missing, billing checks are marked as `SKIP` while the rest of the flow is still validated.

## Report checks and archiving
```bash
npm run report:check
npm run report:archive
```

## Soak test (48h)
```bash
npm run soak:48h
```

## Flags
- `--cleanup` removes created test data (teams, widgets, connections, users, etc.)
- `--staging` is required for normal runs
- `--allow-production` bypasses safety gate only for intentional production testing
- `--verbose` prints per-check debug details
- `--only=<module1,module2>` runs selected modules and required dependencies
- `--report=<path>` writes report to custom path

## Scope Notes
- This suite **does not perform DDoS, port scanning, or intrusive probing**. It verifies rate limits and access controls safely.
- For deeper security testing, use external DAST tools in CI with explicit approval and rate limits.

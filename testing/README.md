# Launch Certifier (staging-first)

This is a comprehensive, **staging-first** verification suite for the Adealo platform. It validates
rules, auth, tenant isolation, RTDB/Storage constraints, rate limits, and minting endpoints.

## Safety
- **Do not run against production** unless you explicitly understand the destructive tests.
- Some tests create/delete data, create users, and can call privacy APIs.

## Setup (Node 20)
```bash
cd /Users/junior/Documents/adealo.com/prospecting-tool/testing
npm i
```

## Required env (.env)
```bash
GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/service-account.json
FIREBASE_PROJECT_ID=adealo-ce238
FIREBASE_API_KEY=YOUR_WEB_API_KEY
FIREBASE_AUTH_DOMAIN=adealo-ce238.firebaseapp.com
FIREBASE_DATABASE_URL=https://adealo-ce238-default-rtdb.firebaseio.com
FIREBASE_STORAGE_BUCKET=adealo-ce238.appspot.com
FIREBASE_APP_ID=YOUR_WEB_APP_ID

BASE_URL=https://us-central1-adealo-ce238.cloudfunctions.net
AGENT_BASE_URL=https://<your-agent-host>
API_SECRET=YOUR_AGENT_API_SECRET

WIDGET_ORIGIN=https://<allowed-origin>
DISALLOWED_ORIGIN=https://evil.example

# Optional overrides
WIDGET_ALLOWED_ORIGINS=https://<allowed-origin>
REPORT_PATH=certifier-report.json
```

## Run
```bash
npm run run
# or
node run.mjs --verbose
```

## Go-live flow module
To run only the launch-critical flow checks (signup -> onboarding -> trial -> payment -> widget install -> first conversation):
```bash
node run.mjs --only goLiveFlow --verbose
```

Notes:
- Billing/activation steps run in test mode only and require `ALLOW_BILLING=1`, `BILLING_MODE=test`, `BILLING_TEST_TOKEN`, and Stripe test env vars.
- If billing env vars are missing, billing checks are marked as `SKIP` while the rest of the flow is still validated.

## Flags
- `--cleanup` removes created test data (teams, widgets, connections, users, etc.)
- `--staging` require explicit staging marker (sets stricter safety gates)
- `--verbose` prints per-check debug details

## Scope Notes
- This suite **does not perform DDoS, port scanning, or intrusive probing**. It verifies rate limits and access controls safely.
- For deeper security testing, use external DAST tools in CI with explicit approval and rate limits.

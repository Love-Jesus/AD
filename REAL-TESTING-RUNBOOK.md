# Real Testing Runbook (Ship-Now)

Last updated: 2026-03-17

This runbook closes Section 3 of the launch checklist.

## 1) Staging parity setup

1. Copy `/Users/junior/Documents/adealo.com/Adealo/testing/.env.staging.example` to `testing/.env`.
2. Fill staging values (Firebase, functions base URL, agent URL, API secret).
3. Ensure staging mirrors production behavior:
   - same auth providers enabled
   - same Stripe mode pattern (test mode for staging)
   - same feature flags/defaults

## 2) Run full certifier + archive evidence

```bash
cd /Users/junior/Documents/adealo.com/Adealo/testing
npm run run:full
npm run report:check
npm run report:archive
```

Artifacts:
- `testing/certifier-report.json`
- `testing/reports/certifier-report-YYYYMMDD-HHMMSS.json`
- `testing/reports/latest.json`

## 3) Run launch-critical modules explicitly

```bash
cd /Users/junior/Documents/adealo.com/Adealo/testing
npm run run:go-live
npm run report:check
npm run report:archive

npm run run:billing
npm run report:check
npm run report:archive
```

## 4) Manual E2E pass

Use:

`/Users/junior/Documents/adealo.com/Adealo/testing/MANUAL-E2E-CHECKLIST.md`

Complete all sections A-E and attach evidence links/screenshots.

## 5) 48h soak test

```bash
cd /Users/junior/Documents/adealo.com/Adealo/testing
npm run soak:48h
```

Artifacts:
- `testing/reports/soak/summary.json`
- per-run reports in `testing/reports/soak/`

Suggested pass threshold:
- failed run rate <= 5%
- no recurring P0/P1 regression pattern

## 6) Go/No-Go criteria

Required before go-live:
- full certifier run green
- go-live module green
- billing module green
- manual E2E checklist fully passed
- 48h soak threshold passed
- zero open P0/P1 issues
- two consecutive green runs on final candidate

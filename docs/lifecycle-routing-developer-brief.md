# Lifecycle/Routing Developer Brief (Gate 1 v1.6+)

Last updated: March 21, 2026

## Why This Doc Exists

This is the practical onboarding doc for developers touching lifecycle/routing.
It explains what was implemented, what is authoritative, what is still a watchout, and how to operate safely in production.

Use this together with:

- `docs/conversation-routing-contract-v1.6.md` (contract/spec)
- `docs/lifecycle-cutover-runbook.md` (operations/incident handling)

## One-Page Architecture

- Live source of truth: RTDB `widget_sessions/{widgetId}/{sessionId}` canonical lifecycle fields.
- Authoritative lifecycle writer: Functions transition helper (`applySessionTransition` path).
- Lifecycle request path: RTDB `transitionRequests` subpath.
- Concurrency control: Firestore lease doc per session.
- Idempotency store: Firestore idempotency collection keyed by `(widgetId, sessionId, idempotencyKey hash)`.
- Consumers/producers:
  - Widget/Dashboard/Assistant/Queue/Notifications produce requests.
  - Only Functions transition helper applies lifecycle state changes.

## Canonical Fields and Invariants

Canonical fields:

- `modeAtCreation`
- `status`
- `ownerType`
- `ownerId`
- `handoverState`
- `allowAIAtCreation`
- `humanFollowUpRequired`
- `routingSnapshot`
- `ownershipUpdatedAt`
- `statusUpdatedAt`

Core invariants:

- Exactly one active owner (`ownerType` is authoritative).
- `ownerType='none'` only when `status='resolved'`.
- `ownerType='agent'` requires non-null `ownerId`.
- AI must be paused when owner is `agent`.
- `ownerType='ai' + status='waiting_on_team'` requires handover state `requested|queued_for_human`.
- Status+owner dual changes update lifecycle timestamps atomically.

## What Was Implemented

### 1) Canonical transition processing

- Transition request consumer reads request, acquires per-session lease, re-reads canonical state, validates, applies transition, appends audit, writes request outcome, releases lease.
- Kill switch path rejects requests with `errorCode=lifecycle_processing_disabled` before state mutation.

Primary implementation:

- `functions/src/lifecycle-transitions.ts`

### 2) Stale request recovery

- Recovers stale `pending` and `processing` requests.
- Thresholds:
  - pending timeout: 2 minutes
  - processing timeout: 3 minutes
- Max recovery attempts: 3
- Terminal behavior on exhaustion: `rejected + stale_request_timeout`

### 3) Capacity reconciliation

- Scans canonical RTDB ownership (`ownerType='agent'`) and reconciles Firestore `teamMembers` counters.
- Repairs:
  - `activeChatCount`
  - `isAvailable`
  - `currentChatSessionId`
- Writes drift alerts to `ops_alerts` (`type=capacity_drift`).

### 4) AI write safety

Functions AI writes:

- Guarded by canonical ownership recheck (`ownerType='ai'`, non-resolved, no handoff pending).

Assistant (`main.py`) AI writes:

- Guarded immediately before write by `can_write_assistant_message(...)`.
- Blocks write when:
  - `status='resolved'`
  - `ownerType!='ai'`
  - `handoverState` is `requested|queued_for_human|human_engaged`
  - `handoffRequestedAt` is present
  - `assignmentPending=true`

## Current Operating Parameters

Configured caps:

- `MAX_STALE_REQUEST_RECOVERY_PER_RUN = 500`
- `MAX_STALE_SESSION_SCAN_PER_RUN = 1500`
- `CAPACITY_RECONCILE_MAX_SESSIONS = 3000`
- `CAPACITY_RECONCILE_MAX_TEAM_MEMBERS = 1500`

Schedules:

- stale recovery: every 1 minute
- capacity reconcile: every 5 minutes

## Evidence Snapshot (Latest Validation)

Validated by:

- `npm --prefix functions run test:lifecycle` (release gate scripts)
- `npm --prefix functions run test:lifecycle:emulator`
- emulator backlog stress run (`lifecycle-backlog-stress.cjs`) with:
  - stale backlog: 3000
  - reconcile sessions: 3000
  - reconcile team members: 1500

Observed results at that load:

- stale backlog converged to zero
- reconciliation converged to zero mismatches and zero orphaned agent-owned sessions

## Launch Verdict (Lifecycle/Routing Only)

Status: `production ready with watchouts`

This is launchable for current expected launch-week load, with monitoring and operator discipline.

## Remaining Watchouts (Unresolved)

1) Legacy status query in dashboard chat stats service

- File: `src/services/chat.ts`
- Uses `status='active'` and `status='closed'` for stats query.
- Classification: launch-safe debt
- Owner: Dashboard FE
- Target fix: March 26, 2026

2) Recovery/reconcile full-scan caps still non-paged

- File: `functions/src/lifecycle-transitions.ts`
- Safe within tested envelope, not ideal for broader scale without paging/cursors.
- Classification: monitor at launch; fix before broader rollout
- Owner: Functions backend
- Target fix: April 10, 2026

3) Kill switch control has cache delay

- Lifecycle controls cache TTL is 10 seconds.
- Classification: monitor at launch
- Owner: Functions backend
- Target fix (if needed): March 29, 2026

4) Alert automation not codified in repo

- Metrics exist; alerting/runbook wiring is still operational work.
- Classification: monitor at launch; fix before broader rollout
- Owner: Ops/SRE
- Target fix: March 24, 2026

5) `main.py` ownership guard lacks dedicated emulator E2E path

- Guard exists in code, but not fully represented in functions emulator suite as one integrated scenario.
- Classification: fix before broader rollout
- Owner: Assistant backend
- Target fix: April 3, 2026

## Launch-Day Monitoring Checklist (First 7 Days)

Track from `ops_metrics/conversation_lifecycle` and `ops_alerts`:

- `rejected`
- `duplicates`
- `noops`
- `normalizationHits`
- `staleRecoveryRetried`
- `staleRecoveryRejected`
- `staleRecoverySkippedActive`
- `capacityReconciled`
- `capacitySideEffectErrors`
- `capacityReconcileErrors`
- `leaseUnavailable`
- stale recovery heartbeat freshness (`staleRecoveryLastRunAt`)
- reconcile heartbeat freshness (`capacityReconcileLastRunAt`)

Suggested thresholds:

- rejects: warn >2% in 15m, critical >5%
- duplicates: warn >20% in 30m, critical >40%
- noops: warn >25% in 30m, critical >45%
- normalization hits: warn >=1/day, critical >=5/day
- stuck requests: warn >=1 active stale, critical >=5
- capacity drift alerts: warn >10/hour, critical >30/hour
- stale heartbeat: warn >3m old, critical >5m old
- reconcile heartbeat: warn >12m old, critical >20m old

## Incident Controls (Quick Reference)

### Disable lifecycle transition processing (kill switch)

Firestore doc:

- `ops_controls/lifecycle`

Set:

- `disableTransitionProcessing = true`
- `disableReason = "<incident reason>"`

Expected behavior:

- new transition requests are rejected with `lifecycle_processing_disabled`
- canonical session lifecycle fields are not mutated by consumer

### Re-enable safely

- set `disableTransitionProcessing = false`
- wait for control cache TTL (~10s)
- verify requests move `pending -> processing -> applied/rejected`
- verify reject rate returns to baseline

## Developer Guardrails

Do:

- route lifecycle changes through transition requests + transition helper
- keep canonical lifecycle semantics in shared contract
- add/maintain emulator-backed tests for concurrency and failure windows

Do not:

- write canonical lifecycle fields directly from widget/dashboard/assistant/queue/notification code
- introduce new legacy lifecycle status as operational truth
- add alternate lock patterns per module

## Fast Verification Commands

```bash
cd Adealo/functions
npm run build
npm run test:lifecycle
npm run test:lifecycle:emulator
```

Backlog stress (emulator):

```bash
cd Adealo/functions
STALE_SESSIONS=3000 RECOVERY_RUNS=12 RECONCILE_SESSIONS=3000 RECONCILE_TEAM_MEMBERS=1500 \
firebase --config ../firebase.json emulators:exec --project adealo-ce238 --only firestore,database \
"node scripts/lifecycle-backlog-stress.cjs"
```


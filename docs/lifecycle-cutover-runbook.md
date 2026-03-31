# Lifecycle Cutover Runbook (Gate 1 v1.6)

RTDB session state is the live operational source of truth; all routing, ownership, and lifecycle decisions converge on canonical fields and transition helper writes.

## Scope
- Covers lifecycle/routing cutover for dashboard, widget, queue/notification flows, and assistant writes.
- Covers rollback and kill-switch actions.

## Preconditions
- `functions` build green.
- `npm --prefix functions run test:lifecycle` green.
- `npm --prefix functions run test:lifecycle:emulator` green.
- No unresolved P0/P1 lifecycle incidents.

## Deploy Order
1. Deploy functions with transition helper, request consumer, stale recovery, and capacity reconciliation.
2. Deploy dashboard/widget clients that only submit transition requests for lifecycle changes.
3. Confirm metrics baseline (rejects/duplicates/noops/stale recovery/capacity drift) before opening traffic.

## Cutover Checks
1. Create session in each mode (`human`, `hybrid`, `ai_first`) and verify canonical fields are written at creation.
2. Trigger `request_human -> assign_agent -> accept_agent -> resolve -> reopen` and verify outcomes:
- request records move `pending -> processing -> applied|rejected`.
- transition audit appended.
- `ownerType/status/handoverState` are canonical and coherent.
3. Verify capacity:
- agent accept increments `teamMembers.activeChatCount`.
- resolve decrements.
- reconcile job repairs intentional drift.
4. Verify assistant guard:
- when owner moves away from `ai`, AI write is skipped with `processedBy=ai_skipped_owner_recheck`.

## Monitoring (first 7 days)
- Firestore metrics doc: `ops_metrics/conversation_lifecycle`.
- Watch these fields each hour:
- `rejected`
- `duplicates`
- `noops`
- `normalizationHits`
- `staleRecoveryRetried`
- `staleRecoveryRejected`
- `capacityReconciled`
- `capacitySideEffectErrors`
- `capacityReconcileErrors`
- Alerts/inspection collection: `ops_alerts` (capacity drift records).

## Incident Runbook
### 1) Stuck pending/processing requests
1. Check stale recovery metrics and latest run timestamp.
2. Inspect `widget_sessions/{widgetId}/{sessionId}/transitionRequests/{requestId}`.
3. Inspect lock `session_transition_locks/{widgetId_sessionId}`.
4. If lock is stale, let recovery process retry; if retries exceeded, request is auto-rejected with `stale_request_timeout`.

### 2) Rejection spike
1. Sample rejected requests and group by `errorCode`.
2. If `invalid_request_payload` or actor mismatch spikes, stop offending producer surface.
3. If `lifecycle_processing_disabled` appears, verify ops control is intentional.

### 3) Invariant violation spike
1. Inspect rejection logs for `owner_none_requires_resolved`, `resolved_requires_owner_none`, etc.
2. Block offending writer path and run lifecycle tests before re-enabling.

### 4) Capacity drift
1. Confirm `capacityReconciled` increments and `ops_alerts` records.
2. Run reconciliation manually by invoking the scheduled function.
3. Investigate transition side-effect errors (`capacitySideEffectErrors`) and patch root cause.

### 5) Lease contention anomalies
1. Check `leaseUnavailable` and `staleRecoverySkippedActive` trends.
2. Verify lock expiry progression in `session_transition_locks`.
3. If contention is pathological, scale down transition producer burst on offending path.

## Kill-Switch
- Firestore doc: `ops_controls/lifecycle`
- Set:
  - `disableTransitionProcessing: true`
  - `disableReason: "<incident reason>"`
- Effect: request consumer rejects incoming requests with `lifecycle_processing_disabled`.
- Use for emergency stop when invariants or ownership semantics are unstable.

## Rollback Plan
1. Enable kill-switch (`ops_controls/lifecycle.disableTransitionProcessing=true`).
2. Halt rollout of new producers (dashboard/widget release pause).
3. Triage with emulator tests against current branch.
4. Patch and redeploy functions.
5. Disable kill-switch.
6. Replay/restore rejected operational requests manually only after fix validation.

## Exit Criteria (remove normalization guard)
- `normalizationHits` remains zero for 7 consecutive production days.
- Lifecycle tests remain green for 7 consecutive days.
- No unresolved lifecycle incidents.
- No remaining legacy lifecycle writers.

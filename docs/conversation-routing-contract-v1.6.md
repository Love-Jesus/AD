# Conversation Routing Contract v1.6

RTDB session state is the live operational source of truth; all routing, ownership, and lifecycle decisions must converge on the canonical fields defined here.

## Canonical Session Fields

- `modeAtCreation`: `human | hybrid | ai_first` (immutable)
- `status`: `open | waiting_on_customer | waiting_on_team | resolved`
- `ownerType`: `ai | queue | agent | none`
- `ownerId`: `string | null` (`ownerType=agent` requires non-null)
- `handoverState`: `none | requested | queued_for_human | human_engaged`
- `allowAIAtCreation`: `boolean` (immutable)
- `humanFollowUpRequired`: `boolean`
- `routingSnapshot`: immutable audit snapshot
- `ownershipUpdatedAt`: number timestamp
- `statusUpdatedAt`: number timestamp

## Invariants

- Exactly one owner is active at a time (`ownerType` is authoritative).
- `ownerType=none` is allowed only when `status=resolved`.
- `ownerType=agent` requires `ownerId != null`.
- AI must be paused while `ownerType=agent`.
- `ownerType=ai` and `status=waiting_on_team` requires `handoverState` in `{requested, queued_for_human}`.
- If both status and ownership change in one transition, both timestamps must update atomically.

## Strict Writer Rule

No module may directly write `status`, `ownerType`, `ownerId`, `handoverState`, or `humanFollowUpRequired` outside the Functions transition helper, including queue, notification, assistant, widget, and dashboard paths.

## Transition Request API

- Path: `widget_sessions/{widgetId}/{sessionId}/transitionRequests/{requestId}`
- Request payload:
  - `action`
  - `actorType`
  - `actorId`
  - `source`
  - `reason`
  - `idempotencyKey`
  - `createdAt`
- Result fields:
  - `requestStatus`: `pending | processing | applied | rejected`
  - `resultType`: `applied | duplicate | noop | rejected`
  - `processedAt`
  - `processedBy`
  - `errorCode`
  - `errorMessage`
  - `appliedTransitionId`

## Lease Strategy

- Lease doc: `session_transition_locks/{widgetId_sessionId}`
- Required fields:
  - `leaseOwner`
  - `leaseAcquiredAt`
  - `leaseExpiresAt`
- Rules:
  - only current `leaseOwner` may complete/release lease
  - expired lease may be stolen safely by a new worker
  - no alternative lock pattern is allowed

## Rollout Guard Removal Criteria

Remove read-normalization guard only when all are true:

1. zero normalization hits for 7 consecutive production days
2. contract tests pass for 7 consecutive days
3. no unresolved lifecycle incidents
4. no remaining legacy lifecycle writers

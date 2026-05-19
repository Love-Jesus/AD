import { onValueCreated } from 'firebase-functions/v2/database';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createHash } from 'crypto';
import { createLogger } from './utils/logger';
import {
  CanonicalSessionState,
  HandoverState,
  OwnerType,
  canonicalStateEquals,
  normalizeCanonicalSessionState,
  validateCanonicalState
} from './lifecycle-contract';

try {
  initializeApp();
} catch {
  // already initialized
}

const logger = createLogger('LifecycleTransitions');
let firestoreInstance: ReturnType<typeof getFirestore> | null = null;
let databaseInstance: ReturnType<typeof getDatabase> | null = null;
let lifecycleControlsCache: { disabled: boolean; reason: string | null; expiresAt: number } = {
  disabled: false,
  reason: null,
  expiresAt: 0
};

const getRtdb = () => {
  if (!databaseInstance) {
    databaseInstance = getDatabase();
  }
  return databaseInstance;
};

const getFs = () => {
  if (!firestoreInstance) {
    firestoreInstance = getFirestore();
  }
  return firestoreInstance;
};

export type TransitionAction =
  | 'request_human'
  | 'queue_for_human'
  | 'assign_agent'
  | 'accept_agent'
  | 'set_waiting_on_customer'
  | 'set_waiting_on_team'
  | 'resolve'
  | 'reopen'
  | 'release_to_queue'
  | 'ai_resume'
  | 'set_human_follow_up_required';

export type TransitionActorType = 'visitor' | 'agent' | 'ai' | 'system' | 'dashboard';

export type TransitionRequestPayload = {
  action: TransitionAction;
  actorType: TransitionActorType;
  actorId?: string | null;
  source?: string | null;
  reason?: string | null;
  idempotencyKey?: string | null;
  createdAt?: number;
  payload?: Record<string, unknown>;
};

export type TransitionResultType = 'applied' | 'duplicate' | 'noop' | 'rejected';

export type TransitionApplyResult = {
  requestStatus: 'applied' | 'rejected';
  resultType: TransitionResultType;
  appliedTransitionId?: string;
  errorCode?: string;
  errorMessage?: string;
  before?: CanonicalSessionState;
  after?: CanonicalSessionState;
};

type EvaluatedTransition =
  | { kind: 'rejected'; errorCode: string; errorMessage: string }
  | {
      kind: 'next';
      nextState: CanonicalSessionState;
      patch: Record<string, unknown>;
    };

type ApplyTransitionInput = {
  widgetId: string;
  sessionId: string;
  action: TransitionAction;
  actorType: TransitionActorType;
  actorId?: string | null;
  source?: string | null;
  reason?: string | null;
  idempotencyKey?: string | null;
  requestId?: string | null;
  payload?: Record<string, unknown>;
};

type RejectedTransition = {
  errorCode: string;
  errorMessage: string;
  before?: CanonicalSessionState;
};

const METRIC_DOC_PATH = ['ops_metrics', 'conversation_lifecycle'];
const LEASE_COLLECTION = 'session_transition_locks';
const IDEMPOTENCY_COLLECTION = 'session_transition_idempotency';
const LEASE_DURATION_MS = 25_000;
const REQUEST_PENDING_TIMEOUT_MS = 2 * 60 * 1000;
const REQUEST_PROCESSING_TIMEOUT_MS = 3 * 60 * 1000;
const MAX_RECOVERY_ATTEMPTS = 3;
const MAX_STALE_REQUEST_RECOVERY_PER_RUN = 500;
const MAX_STALE_SESSION_SCAN_PER_RUN = 1_500;
const CAPACITY_RECONCILE_MAX_SESSIONS = 3_000;

const stripUndefinedDeep = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(stripUndefinedDeep).filter((entry) => entry !== undefined);
  }
  if (value && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, entry]) => {
      const normalized = stripUndefinedDeep(entry);
      if (normalized !== undefined) {
        cleaned[key] = normalized;
      }
    });
    return cleaned;
  }
  return value === undefined ? undefined : value;
};
const CAPACITY_RECONCILE_MAX_TEAM_MEMBERS = 1_500;
const AI_IDLE_AUTO_CLOSE_DEFAULT_MINUTES = 24 * 60;
const AI_IDLE_AUTO_CLOSE_MAX_SCAN = 750;
const AI_IDLE_AUTO_CLOSE_REASON = 'auto_abandoned_ai_idle';
const ABANDONED_TAG = 'abandoned';

const nowMs = () => Date.now();

const metricIncrement = async (field: string) => {
  try {
    await getFs()
      .collection(METRIC_DOC_PATH[0])
      .doc(METRIC_DOC_PATH[1])
      .set(
        {
          [field]: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
  } catch (error) {
    logger.warn('Failed to increment lifecycle metric', { field, error });
  }
};

const readTimestampMs = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    try {
      const millis = (value as { toMillis: () => number }).toMillis();
      if (Number.isFinite(millis)) return millis;
    } catch {
      // ignore
    }
  }
  return 0;
};

const readNonEmptyString = (value: unknown): string | null => {
  const normalized = String(value || '').trim();
  return normalized ? normalized : null;
};

const asRecord = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
};

const resolveAiOwnerIdentity = (
  rawSession: Record<string, unknown>,
  explicitOwnerId: string | null
): { id: string | null; name: string } => {
  const rawOwnerType = String(rawSession.ownerType || '').trim().toLowerCase();
  const persistedAiOwnerId = readNonEmptyString(rawSession.aiOwnerId);
  const persistedAiOwnerName = readNonEmptyString(rawSession.aiOwnerName);
  const fallbackCurrentAgentId =
    rawOwnerType === 'ai' ? readNonEmptyString(rawSession.agentId) : null;
  const fallbackCurrentAgentName =
    rawOwnerType === 'ai' ? readNonEmptyString(rawSession.agentName) : null;

  const id = explicitOwnerId || persistedAiOwnerId || fallbackCurrentAgentId || null;
  const name = persistedAiOwnerName || fallbackCurrentAgentName || 'AI Agent';

  return { id, name };
};

const writeCapacityAlert = async (params: {
  teamId: string | null;
  agentId: string;
  expectedCount: number;
  currentCount: number;
  sampleSessionId: string | null;
}) => {
  const { teamId, agentId, expectedCount, currentCount, sampleSessionId } = params;
  try {
    await getFs()
      .collection('ops_alerts')
      .doc(`capacity_drift_${teamId || 'unknown'}_${agentId}`)
      .set(
        {
          type: 'capacity_drift',
          teamId: teamId || null,
          agentId,
          severity: 'warning',
          expectedActiveChatCount: expectedCount,
          currentActiveChatCount: currentCount,
          sampleSessionId: sampleSessionId || null,
          count: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
  } catch (error) {
    logger.warn('Failed to write capacity drift alert', { teamId, agentId, error });
  }
};

const hashKey = (value: string) => createHash('sha256').update(value).digest('hex');

const readLifecycleControls = async (): Promise<{ disabled: boolean; reason: string | null }> => {
  const now = nowMs();
  if (lifecycleControlsCache.expiresAt > now) {
    return { disabled: lifecycleControlsCache.disabled, reason: lifecycleControlsCache.reason };
  }

  try {
    const controlsSnap = await getFs().collection('ops_controls').doc('lifecycle').get();
    const data = controlsSnap.exists ? controlsSnap.data() || {} : {};
    lifecycleControlsCache = {
      disabled: data.disableTransitionProcessing === true,
      reason: readNonEmptyString(data.disableReason) || null,
      expiresAt: now + 10_000
    };
  } catch (error) {
    logger.warn('Failed to read lifecycle controls; defaulting to enabled', { error });
    lifecycleControlsCache = {
      disabled: false,
      reason: null,
      expiresAt: now + 10_000
    };
  }

  return { disabled: lifecycleControlsCache.disabled, reason: lifecycleControlsCache.reason };
};

const sanitizeActorId = (actorId?: string | null) => {
  if (!actorId) return null;
  const trimmed = String(actorId).trim();
  return trimmed.length > 0 ? trimmed : null;
};

const actionPermissions: Record<TransitionAction, TransitionActorType[]> = {
  request_human: ['visitor', 'ai', 'agent', 'dashboard', 'system'],
  queue_for_human: ['ai', 'agent', 'dashboard', 'system'],
  assign_agent: ['agent', 'dashboard', 'system'],
  accept_agent: ['agent', 'dashboard', 'system'],
  set_waiting_on_customer: ['agent', 'ai', 'dashboard', 'system'],
  set_waiting_on_team: ['agent', 'ai', 'dashboard', 'system'],
  resolve: ['visitor', 'agent', 'ai', 'dashboard', 'system'],
  reopen: ['agent', 'dashboard', 'system'],
  release_to_queue: ['agent', 'dashboard', 'system'],
  ai_resume: ['agent', 'dashboard', 'system', 'ai'],
  set_human_follow_up_required: ['agent', 'dashboard', 'system']
};

const isAllowedActor = (action: TransitionAction, actorType: TransitionActorType): boolean => {
  const allowed = actionPermissions[action] || [];
  return allowed.includes(actorType);
};

const hasPatchChange = (raw: Record<string, unknown>, patch: Record<string, unknown>): boolean => {
  return Object.entries(patch).some(([key, value]) => {
    const current = raw[key];
    return JSON.stringify(current ?? null) !== JSON.stringify(value ?? null);
  });
};

const evaluateReopenOwner = (
  current: CanonicalSessionState,
  payload: Record<string, unknown> | undefined
): { ownerType: OwnerType; ownerId: string | null; handoverState: HandoverState } => {
  if (current.modeAtCreation === 'human') {
    return { ownerType: 'queue', ownerId: null, handoverState: 'none' };
  }

  if (current.modeAtCreation === 'hybrid') {
    const humanAvailable = payload?.humanAvailable === true;
    if (humanAvailable) {
      return { ownerType: 'queue', ownerId: null, handoverState: 'none' };
    }
    if (current.allowAIAtCreation) {
      return { ownerType: 'ai', ownerId: current.ownerId || null, handoverState: 'none' };
    }
    return { ownerType: 'queue', ownerId: null, handoverState: 'none' };
  }

  // ai_first
  if (current.humanFollowUpRequired) {
    return { ownerType: 'queue', ownerId: null, handoverState: 'none' };
  }
  return { ownerType: 'ai', ownerId: current.ownerId || null, handoverState: 'none' };
};

export const evaluateTransition = (
  current: CanonicalSessionState,
  input: ApplyTransitionInput
): EvaluatedTransition => {
  const actorId = sanitizeActorId(input.actorId);
  const payload = input.payload;

  const base = {
    ...current
  };

  const reject = (errorCode: string, errorMessage: string): EvaluatedTransition => ({
    kind: 'rejected',
    errorCode,
    errorMessage
  });

  switch (input.action) {
    case 'request_human': {
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot request human handoff on a resolved conversation.');
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'waiting_on_team',
        ownerType: 'queue',
        ownerId: null,
        handoverState: current.ownerType === 'ai' ? 'requested' : 'queued_for_human',
        aiPaused: true
      };
      const patch: Record<string, unknown> = {
        handoffRequestedAt: nowMs(),
        handoffSource: input.source || null,
        agentRequestedAt: nowMs(),
        escalatedFromAI: current.ownerType === 'ai',
        escalationReason: input.reason || null,
        assignmentPending: true,
        assignedUserId: null
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'queue_for_human': {
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot queue a resolved conversation.');
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'waiting_on_team',
        ownerType: 'queue',
        ownerId: null,
        handoverState: 'queued_for_human',
        aiPaused: true
      };
      const patch: Record<string, unknown> = {
        assignmentPending: true
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'assign_agent': {
      const assigneeUserId = sanitizeActorId(String(payload?.assigneeUserId || payload?.agentId || ''));
      if (!assigneeUserId) {
        return reject('missing_assignee', 'assign_agent requires payload.assigneeUserId.');
      }
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot assign a resolved conversation.');
      }
      const directAIAssignAllowed = payload?.allowDirectAIAssign === true;
      if (
        current.ownerType === 'ai' &&
        current.handoverState !== 'requested' &&
        current.handoverState !== 'queued_for_human' &&
        !directAIAssignAllowed
      ) {
        return reject(
          'ai_handover_required',
          "assign_agent requires AI handoverState requested|queued_for_human before AI->agent assignment."
        );
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'waiting_on_team',
        ownerType: 'agent',
        ownerId: assigneeUserId,
        handoverState: 'human_engaged',
        aiPaused: true
      };
      const patch: Record<string, unknown> = {
        assignmentPending: true,
        assignedUserId: assigneeUserId,
        assignedBy: actorId,
        assignedByAI: input.actorType === 'ai',
        assignmentReason: input.reason || 'manual_assign',
        assignedAt: nowMs()
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'accept_agent': {
      const acceptingAgentId = actorId || sanitizeActorId(String(payload?.agentId || ''));
      if (!acceptingAgentId) {
        return reject('missing_agent', 'accept_agent requires actorId or payload.agentId.');
      }
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot accept a resolved conversation.');
      }
      if (current.ownerType === 'agent' && current.ownerId && current.ownerId !== acceptingAgentId) {
        return reject('already_claimed', 'Conversation is already owned by another agent.');
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'open',
        ownerType: 'agent',
        ownerId: acceptingAgentId,
        handoverState: 'human_engaged',
        aiPaused: true
      };
      const patch: Record<string, unknown> = {
        assignmentPending: false,
        assignedUserId: acceptingAgentId,
        agentId: acceptingAgentId,
        assignmentReason: null,
        assignedAt: current.ownerId === acceptingAgentId ? current.ownershipUpdatedAt : nowMs(),
        agentConnectedAt: nowMs()
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'set_waiting_on_customer': {
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot set waiting status on a resolved conversation.');
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'waiting_on_customer'
      };
      return { kind: 'next', nextState: next, patch: {} };
    }
    case 'set_waiting_on_team': {
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot set waiting status on a resolved conversation.');
      }
      let ownerType = current.ownerType;
      let ownerId = current.ownerId;
      let handoverState = current.handoverState;
      if (ownerType === 'none') {
        ownerType = 'queue';
        ownerId = null;
        handoverState = 'queued_for_human';
      }
      if (ownerType === 'ai' && handoverState === 'none') {
        handoverState = 'requested';
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'waiting_on_team',
        ownerType,
        ownerId,
        handoverState
      };
      return {
        kind: 'next',
        nextState: next,
        patch: {
          assignmentReason: input.reason || 'agent_set_waiting_on_team'
        }
      };
    }
    case 'resolve': {
      const next: CanonicalSessionState = {
        ...base,
        status: 'resolved',
        ownerType: 'none',
        ownerId: null,
        handoverState: 'none',
        aiPaused: true
      };
      const patch: Record<string, unknown> = {
        assignmentPending: false,
        endedAt: nowMs(),
        endedBy: actorId || input.actorType,
        resolvedReason: input.reason || null
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'reopen': {
      const reopenTarget = evaluateReopenOwner(current, payload);
      const next: CanonicalSessionState = {
        ...base,
        status: 'open',
        ownerType: reopenTarget.ownerType,
        ownerId: reopenTarget.ownerId,
        handoverState: reopenTarget.handoverState,
        aiPaused: reopenTarget.ownerType === 'agent'
      };
      const patch: Record<string, unknown> = {
        endedAt: null,
        endedBy: null,
        resolvedReason: null,
        assignmentPending: reopenTarget.ownerType === 'queue'
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'release_to_queue': {
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot release a resolved conversation to queue.');
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'waiting_on_team',
        ownerType: 'queue',
        ownerId: null,
        handoverState: 'queued_for_human',
        aiPaused: true
      };
      const patch: Record<string, unknown> = {
        assignmentPending: true,
        assignedUserId: null
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'ai_resume': {
      if (current.status === 'resolved') {
        return reject('resolved_session', 'Cannot resume AI on a resolved conversation.');
      }
      const next: CanonicalSessionState = {
        ...base,
        status: 'open',
        ownerType: 'ai',
        ownerId: current.ownerId || null,
        handoverState: 'none',
        aiPaused: false
      };
      const patch: Record<string, unknown> = {
        assignmentPending: false,
        assignedUserId: null
      };
      return { kind: 'next', nextState: next, patch };
    }
    case 'set_human_follow_up_required': {
      const required = payload?.required === true;
      const next: CanonicalSessionState = {
        ...base,
        humanFollowUpRequired: required
      };
      return { kind: 'next', nextState: next, patch: {} };
    }
    default:
      return reject('invalid_action', `Unknown transition action: ${String(input.action)}`);
  }
};

const writeAuditRecord = async (params: {
  widgetId: string;
  sessionId: string;
  transitionId: string;
  action: TransitionAction;
  actorType: TransitionActorType;
  actorId: string | null;
  source: string | null;
  reason: string | null;
  requestId: string | null;
  idempotencyKey: string | null;
  resultType: TransitionResultType;
  before: CanonicalSessionState;
  after: CanonicalSessionState;
}) => {
  const {
    widgetId,
    sessionId,
    transitionId,
    action,
    actorType,
    actorId,
    source,
    reason,
    requestId,
    idempotencyKey,
    resultType,
    before,
    after
  } = params;

  await getRtdb()
    .ref(`widget_sessions/${widgetId}/${sessionId}/transitionAudit/${transitionId}`)
    .set({
      action,
      actorType,
      actorId,
      source,
      reason,
      requestId,
      idempotencyKey,
      resultType,
      before,
      after,
      createdAt: nowMs()
    });
};

const updateAgentCapacity = async (params: {
  teamId: string | null;
  agentId: string;
  delta: number;
  sessionId: string;
}) => {
  const { teamId, agentId, delta, sessionId } = params;
  if (!agentId || !delta) return;

  try {
    await getFs().runTransaction(async (tx) => {
      const memberRef = getFs().collection('teamMembers').doc(agentId);
      const memberSnap = await tx.get(memberRef);
      if (!memberSnap.exists) return;

      const data = memberSnap.data() || {};
      if (teamId && data.teamId && data.teamId !== teamId) return;

      const currentCount = Number(data.activeChatCount || 0);
      const nextCount = Math.max(0, currentCount + delta);
      const maxConcurrentChats = Number(data.maxConcurrentChats || 3);

      tx.set(
        memberRef,
        {
          activeChatCount: nextCount,
          currentChatSessionId: delta > 0 ? sessionId : nextCount === 0 ? null : data.currentChatSessionId || null,
          isAvailable: nextCount < maxConcurrentChats,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    });
  } catch (error) {
    logger.error('Failed to update teamMembers capacity side effect', {
      teamId,
      agentId,
      delta,
      sessionId,
      error
    });
    await metricIncrement('capacitySideEffectErrors');
  }
};

const applyCapacitySideEffects = async (params: {
  before: CanonicalSessionState;
  after: CanonicalSessionState;
  sessionId: string;
}) => {
  const { before, after, sessionId } = params;

  if (before.ownerType === 'agent' && before.ownerId && (after.ownerType !== 'agent' || after.ownerId !== before.ownerId)) {
    await updateAgentCapacity({
      teamId: before.teamId,
      agentId: before.ownerId,
      delta: -1,
      sessionId
    });
  }

  if (after.ownerType === 'agent' && after.ownerId && (before.ownerType !== 'agent' || before.ownerId !== after.ownerId)) {
    await updateAgentCapacity({
      teamId: after.teamId,
      agentId: after.ownerId,
      delta: 1,
      sessionId
    });
  }
};

const idempotencyDocRef = (widgetId: string, sessionId: string, key: string) =>
  getFs().collection(IDEMPOTENCY_COLLECTION).doc(`${widgetId}_${sessionId}_${hashKey(key)}`);

export const applySessionTransition = async (input: ApplyTransitionInput): Promise<TransitionApplyResult> => {
  const actorId = sanitizeActorId(input.actorId);

  if (!isAllowedActor(input.action, input.actorType)) {
    await metricIncrement('rejected');
    return {
      requestStatus: 'rejected',
      resultType: 'rejected',
      errorCode: 'actor_not_allowed',
      errorMessage: `Actor ${input.actorType} cannot perform action ${input.action}`
    };
  }

  const idempotencyKey = input.idempotencyKey ? String(input.idempotencyKey).trim() : '';
  if (idempotencyKey) {
    const existing = await idempotencyDocRef(input.widgetId, input.sessionId, idempotencyKey).get();
    if (existing.exists) {
      const data = existing.data() as { appliedTransitionId?: string } | undefined;
      await metricIncrement('duplicates');
      return {
        requestStatus: 'applied',
        resultType: 'duplicate',
        appliedTransitionId: data?.appliedTransitionId || undefined
      };
    }
  }

  const sessionRef = getRtdb().ref(`widget_sessions/${input.widgetId}/${input.sessionId}`);
  let preflightSessionRaw: Record<string, unknown> | null = null;
  let preflightExists = false;
  let usedPreflightFallback = false;

  try {
    const preflight = await sessionRef.once('value');
    preflightExists = preflight.exists();
    const raw = preflight.val();
    preflightSessionRaw =
      preflightExists && raw && typeof raw === 'object'
        ? (raw as Record<string, unknown>)
        : null;

    if (process.env.LIFECYCLE_DEBUG === '1') {
      const preflightKeys =
        preflightSessionRaw && typeof preflightSessionRaw === 'object'
          ? Object.keys(preflightSessionRaw).slice(0, 8)
          : [];
      logger.info('Lifecycle transition preflight session read', {
        widgetId: input.widgetId,
        sessionId: input.sessionId,
        path: sessionRef.toString(),
        exists: preflightExists,
        keys: preflightKeys
      });
    }
  } catch (error) {
    if (process.env.LIFECYCLE_DEBUG === '1') {
      logger.warn('Lifecycle transition preflight read failed', {
        widgetId: input.widgetId,
        sessionId: input.sessionId,
        path: sessionRef.toString(),
        error
      });
    }
  }

  let rejected: RejectedTransition | undefined;
  let beforeState: CanonicalSessionState | undefined;
  let afterState: CanonicalSessionState | undefined;
  let nextPatch: Record<string, unknown> = {};
  let noOp = false;

  const txResult = await sessionRef.transaction((currentRaw) => {
    const transactionRaw =
      (currentRaw as Record<string, unknown> | null) ??
      (preflightExists ? preflightSessionRaw : null);
    if (!currentRaw && preflightExists && preflightSessionRaw) {
      usedPreflightFallback = true;
    }
    if (process.env.LIFECYCLE_DEBUG === '1') {
      const callbackKeys =
        transactionRaw && typeof transactionRaw === 'object'
          ? Object.keys(transactionRaw as Record<string, unknown>).slice(0, 8)
          : [];
      logger.info('Lifecycle transition preflight session read', {
        widgetId: input.widgetId,
        sessionId: input.sessionId,
        path: sessionRef.toString(),
        exists: Boolean(transactionRaw),
        keys: callbackKeys
      });
    }
    if (!transactionRaw) {
      rejected = {
        errorCode: 'session_not_found',
        errorMessage: 'Session does not exist.'
      };
      return;
    }

    const current = normalizeCanonicalSessionState(transactionRaw);
    beforeState = current;

    const decision = evaluateTransition(current, input);
    if (decision.kind === 'rejected') {
      rejected = {
        errorCode: decision.errorCode,
        errorMessage: decision.errorMessage,
        before: current
      };
      return;
    }

    const now = nowMs();
    const next = decision.nextState;
    const sessionRaw = transactionRaw as Record<string, unknown>;
    const patch = stripUndefinedDeep({
      ...decision.patch,
      modeAtCreation: current.modeAtCreation,
      status: next.status,
      ownerType: next.ownerType,
      ownerId: next.ownerId,
      handoverState: next.handoverState,
      allowAIAtCreation: current.allowAIAtCreation,
      humanFollowUpRequired: next.humanFollowUpRequired,
      routingSnapshot: current.routingSnapshot,
      aiPaused: next.ownerType === 'agent' ? true : next.aiPaused,
      updatedAt: now
    }) as Record<string, unknown>;

    if (next.ownerType === 'ai') {
      const aiOwnerIdentity = resolveAiOwnerIdentity(sessionRaw, next.ownerId || null);
      patch.ownerId = aiOwnerIdentity.id;
      patch.aiOwnerId = aiOwnerIdentity.id;
      patch.aiOwnerName = aiOwnerIdentity.name;
      patch.agentId = aiOwnerIdentity.id;
      patch.agentName = aiOwnerIdentity.name;
      patch.assignmentPending = false;
      patch.assignedUserId = null;
      patch.agentConnectedAt = null;
    } else {
      patch.assignedUserId = next.ownerType === 'agent' ? next.ownerId : null;

      if (next.ownerType !== 'agent') {
        patch.assignedAt = null;
        patch.agentConnectedAt = null;
      }

      if (next.ownerType !== 'agent') {
        patch.agentId = null;
        patch.agentName = null;
        patch.agentAvatarUrl = null;
        patch.agentAvatar = null;
        patch.agentDepartment = null;
      }

      if (next.ownerType === 'queue' && patch.assignmentPending === undefined) {
        patch.assignmentPending = next.status === 'waiting_on_team';
      }
    }

    const resolvedPatchOwnerId = readNonEmptyString(patch.ownerId);
    const ownershipChanged =
      next.ownerType !== current.ownerType ||
      (resolvedPatchOwnerId || null) !== (current.ownerId || null);
    const statusChanged = next.status !== current.status;

    if (ownershipChanged) {
      patch.ownershipUpdatedAt = now;
    } else {
      patch.ownershipUpdatedAt = current.ownershipUpdatedAt;
    }

    if (statusChanged) {
      patch.statusUpdatedAt = now;
    } else {
      patch.statusUpdatedAt = current.statusUpdatedAt;
    }

    const merged = {
      ...(transactionRaw as Record<string, unknown>),
      ...patch,
      transitionVersion: Number((transactionRaw as Record<string, unknown>).transitionVersion || 0) + 1
    };

    const normalizedAfter = normalizeCanonicalSessionState(merged);
    normalizedAfter.normalizedFromLegacy = false;

    const invariant = validateCanonicalState(normalizedAfter);
    if (!invariant.ok) {
      rejected = {
        errorCode: invariant.errorCode,
        errorMessage: invariant.errorMessage,
        before: current
      };
      return;
    }

    const canonicalChanged = !canonicalStateEquals(current, normalizedAfter);
    const nonCanonicalChanged = hasPatchChange(transactionRaw as Record<string, unknown>, patch);
    if (!canonicalChanged && !nonCanonicalChanged) {
      noOp = true;
      afterState = normalizedAfter;
      nextPatch = patch;
      return transactionRaw;
    }

    afterState = normalizedAfter;
    nextPatch = patch;

    return merged;
  }, undefined, false);

  if (rejected !== undefined) {
    await metricIncrement('rejected');
    const current = rejected.before || beforeState || undefined;
    logger.warn('Lifecycle transition rejected', {
      widgetId: input.widgetId,
      sessionId: input.sessionId,
      action: input.action,
      actorType: input.actorType,
      actorId,
      reason: input.reason,
      source: input.source,
      errorCode: rejected.errorCode,
      errorMessage: rejected.errorMessage,
      currentCanonicalState: current,
      preflightExists,
      usedPreflightFallback
    });
    return {
      requestStatus: 'rejected',
      resultType: 'rejected',
      errorCode: rejected.errorCode,
      errorMessage: rejected.errorMessage,
      before: current
    };
  }

  if (!beforeState || !afterState) {
    await metricIncrement('rejected');
    return {
      requestStatus: 'rejected',
      resultType: 'rejected',
      errorCode: 'transition_no_state',
      errorMessage: 'Transition state evaluation failed.'
    };
  }

  if (beforeState.normalizedFromLegacy) {
    await metricIncrement('normalizationHits');
  }
  const resolvedBeforeState: CanonicalSessionState = beforeState;
  const resolvedAfterState: CanonicalSessionState = afterState;

  const transitionId = `${nowMs()}_${Math.random().toString(36).slice(2, 10)}`;

  if (!txResult.committed || noOp) {
    await writeAuditRecord({
      widgetId: input.widgetId,
      sessionId: input.sessionId,
      transitionId,
      action: input.action,
      actorType: input.actorType,
      actorId,
      source: input.source || null,
      reason: input.reason || null,
      requestId: input.requestId || null,
      idempotencyKey: idempotencyKey || null,
      resultType: 'noop',
      before: resolvedBeforeState,
      after: resolvedAfterState
    });

    if (idempotencyKey) {
      await idempotencyDocRef(input.widgetId, input.sessionId, idempotencyKey).set(
        {
          widgetId: input.widgetId,
          sessionId: input.sessionId,
          idempotencyKey,
          appliedTransitionId: transitionId,
          action: input.action,
          actorType: input.actorType,
          actorId,
          requestId: input.requestId || null,
          createdAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    }

    await metricIncrement('noops');
    return {
      requestStatus: 'applied',
      resultType: 'noop',
      appliedTransitionId: transitionId,
      before: resolvedBeforeState,
      after: resolvedAfterState
    };
  }

  // Enforce AI pause under agent ownership in the same canonical write path.
  if (resolvedAfterState.ownerType === 'agent' && nextPatch.aiPaused !== true) {
    await sessionRef.update({ aiPaused: true });
  }

  await applyCapacitySideEffects({
    before: resolvedBeforeState,
    after: resolvedAfterState,
    sessionId: input.sessionId
  });

  await writeAuditRecord({
    widgetId: input.widgetId,
    sessionId: input.sessionId,
    transitionId,
    action: input.action,
    actorType: input.actorType,
    actorId,
    source: input.source || null,
    reason: input.reason || null,
    requestId: input.requestId || null,
    idempotencyKey: idempotencyKey || null,
    resultType: 'applied',
    before: resolvedBeforeState,
    after: resolvedAfterState
  });

  if (idempotencyKey) {
    await idempotencyDocRef(input.widgetId, input.sessionId, idempotencyKey).set(
      {
        widgetId: input.widgetId,
        sessionId: input.sessionId,
        idempotencyKey,
        appliedTransitionId: transitionId,
        action: input.action,
        actorType: input.actorType,
        actorId,
        requestId: input.requestId || null,
        createdAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
  }

  await metricIncrement('applied');

  return {
    requestStatus: 'applied',
    resultType: 'applied',
    appliedTransitionId: transitionId,
    before: resolvedBeforeState,
    after: resolvedAfterState
  };
};

const lockRefForSession = (widgetId: string, sessionId: string) =>
  getFs().collection(LEASE_COLLECTION).doc(`${widgetId}_${sessionId}`);

const acquireLease = async (params: {
  widgetId: string;
  sessionId: string;
  leaseOwner: string;
}): Promise<boolean> => {
  const { widgetId, sessionId, leaseOwner } = params;
  const lockRef = lockRefForSession(widgetId, sessionId);

  try {
    await getFs().runTransaction(async (tx) => {
      const now = Date.now();
      const lockSnap = await tx.get(lockRef);
      const lockData = lockSnap.data() as
        | {
            leaseOwner?: string;
            leaseExpiresAt?: { toMillis?: () => number } | number;
          }
        | undefined;

      const expiresAtMillisRaw = lockData?.leaseExpiresAt;
      const expiresAtMillis =
        typeof expiresAtMillisRaw === 'number'
          ? expiresAtMillisRaw
          : expiresAtMillisRaw && typeof expiresAtMillisRaw.toMillis === 'function'
          ? expiresAtMillisRaw.toMillis()
          : 0;

      if (lockSnap.exists && expiresAtMillis > now && lockData?.leaseOwner && lockData.leaseOwner !== leaseOwner) {
        throw new Error('lease_busy');
      }

      tx.set(
        lockRef,
        {
          leaseOwner,
          leaseAcquiredAt: now,
          leaseExpiresAt: now + LEASE_DURATION_MS,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    });

    return true;
  } catch (error: any) {
    if (String(error?.message || '').includes('lease_busy')) {
      return false;
    }
    throw error;
  }
};

const releaseLease = async (params: {
  widgetId: string;
  sessionId: string;
  leaseOwner: string;
}) => {
  const { widgetId, sessionId, leaseOwner } = params;
  const lockRef = lockRefForSession(widgetId, sessionId);

  try {
    await getFs().runTransaction(async (tx) => {
      const lockSnap = await tx.get(lockRef);
      if (!lockSnap.exists) return;
      const lockData = lockSnap.data() as { leaseOwner?: string } | undefined;
      if (lockData?.leaseOwner !== leaseOwner) return;
      tx.delete(lockRef);
    });
  } catch (error) {
    logger.warn('Failed to release lifecycle lease', {
      widgetId,
      sessionId,
      leaseOwner,
      error
    });
  }
};

const parseTransitionRequest = (value: any): TransitionRequestPayload | null => {
  if (!value || typeof value !== 'object') return null;
  if (!value.action || !value.actorType) return null;

  return {
    action: String(value.action) as TransitionAction,
    actorType: String(value.actorType) as TransitionActorType,
    actorId: value.actorId ? String(value.actorId) : null,
    source: value.source ? String(value.source) : null,
    reason: value.reason ? String(value.reason) : null,
    idempotencyKey: value.idempotencyKey ? String(value.idempotencyKey) : null,
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : undefined,
    payload:
      value.payload && typeof value.payload === 'object' && !Array.isArray(value.payload)
        ? (value.payload as Record<string, unknown>)
        : undefined
  };
};

const markRequestOutcome = async (params: {
  widgetId: string;
  sessionId: string;
  requestId: string;
  leaseOwner: string;
  result: TransitionApplyResult;
}) => {
  const { widgetId, sessionId, requestId, leaseOwner, result } = params;
  const requestRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/${requestId}`);

  await requestRef.update({
    requestStatus: result.requestStatus,
    resultType: result.resultType,
    processedAt: nowMs(),
    processedBy: leaseOwner,
    processingStartedAt: null,
    errorCode: result.errorCode || null,
    errorMessage: result.errorMessage || null,
    appliedTransitionId: result.appliedTransitionId || null,
    updatedAt: nowMs()
  });
};

export const processTransitionRequest = async (params: {
  widgetId: string;
  sessionId: string;
  requestId: string;
  requestData: unknown;
}) => {
  const { widgetId, sessionId, requestId, requestData } = params;
  const requestRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/${requestId}`);
  const parsed = parseTransitionRequest(requestData);
  const leaseOwner = `transition_consumer:${process.env.K_SERVICE || 'local'}:${process.pid}:${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const currentRequestSnapshot = await requestRef.once('value');
  const currentRequest = currentRequestSnapshot.exists()
    ? ((currentRequestSnapshot.val() as Record<string, unknown>) || {})
    : {};
  const currentStatus = String(currentRequest.requestStatus || '').trim().toLowerCase();
  const now = nowMs();

  if (currentStatus === 'applied' || currentStatus === 'rejected') {
    return;
  }

  if (currentStatus === 'processing') {
    const processingStartedAt = readTimestampMs(
      currentRequest.processingStartedAt || currentRequest.processedAt || currentRequest.createdAt
    );
    if (processingStartedAt > 0 && now - processingStartedAt < REQUEST_PROCESSING_TIMEOUT_MS) {
      await metricIncrement('processingSkippedActiveLease');
      return;
    }
  }

  if (!parsed) {
    const result: TransitionApplyResult = {
      requestStatus: 'rejected',
      resultType: 'rejected',
      errorCode: 'invalid_request_payload',
      errorMessage: 'Transition request payload must include action and actorType.'
    };
    await markRequestOutcome({
      widgetId,
      sessionId,
      requestId,
      leaseOwner,
      result
    });
    await metricIncrement('rejected');
    return;
  }

  const lifecycleControls = await readLifecycleControls();
  if (lifecycleControls.disabled) {
    await requestRef.update({
      requestStatus: 'rejected',
      resultType: 'rejected',
      processedAt: nowMs(),
      processedBy: leaseOwner,
      processingStartedAt: null,
      errorCode: 'lifecycle_processing_disabled',
      errorMessage: lifecycleControls.reason || 'Lifecycle transition processing is disabled by ops control.',
      updatedAt: nowMs()
    });
    await metricIncrement('processingDisabled');
    return;
  }

  const leaseAcquired = await acquireLease({ widgetId, sessionId, leaseOwner });
  if (!leaseAcquired) {
    await requestRef.update({
      requestStatus: 'pending',
      resultType: null,
      processedAt: null,
      processedBy: null,
      errorCode: 'lease_unavailable',
      errorMessage: 'Another transition worker is already processing this session. Recovery will retry.',
      lastLeaseUnavailableAt: nowMs(),
      updatedAt: nowMs()
    });
    await metricIncrement('leaseUnavailable');
    return;
  }

  try {
    await requestRef.update({
      requestStatus: 'processing',
      processedBy: leaseOwner,
      processingStartedAt: nowMs(),
      updatedAt: nowMs()
    });

    const result = await applySessionTransition({
      widgetId,
      sessionId,
      action: parsed.action,
      actorType: parsed.actorType,
      actorId: parsed.actorId,
      source: parsed.source,
      reason: parsed.reason,
      idempotencyKey: parsed.idempotencyKey,
      requestId,
      payload: parsed.payload
    });

    await markRequestOutcome({
      widgetId,
      sessionId,
      requestId,
      leaseOwner,
      result
    });
  } catch (error: any) {
    logger.error('Transition request processing failed', {
      widgetId,
      sessionId,
      requestId,
      error
    });
    await markRequestOutcome({
      widgetId,
      sessionId,
      requestId,
      leaseOwner,
      result: {
        requestStatus: 'rejected',
        resultType: 'rejected',
        errorCode: 'transition_processing_failed',
        errorMessage: error?.message || 'Unknown transition processing failure'
      }
    });
    await metricIncrement('rejected');
  } finally {
    await releaseLease({ widgetId, sessionId, leaseOwner });
  }
};

type StaleRecoverySummary = {
  scannedSessions: number;
  scannedRequests: number;
  retriedRequests: number;
  recoveredRequests: number;
  rejectedRequests: number;
  skippedActiveProcessing: number;
  failedRetries: number;
};

const shouldRecoverRequest = (params: {
  requestData: Record<string, unknown>;
  now: number;
}): { recover: boolean; status: 'pending' | 'processing' | null } => {
  const { requestData, now } = params;
  const status = String(requestData.requestStatus || '').trim().toLowerCase();
  if (status !== 'pending' && status !== 'processing') {
    return { recover: false, status: null };
  }

  if (status === 'pending') {
    const createdAt = readTimestampMs(requestData.createdAt);
    if (!createdAt || now - createdAt < REQUEST_PENDING_TIMEOUT_MS) {
      return { recover: false, status: 'pending' };
    }
    return { recover: true, status: 'pending' };
  }

  const startedAt = readTimestampMs(
    requestData.processingStartedAt || requestData.processedAt || requestData.createdAt
  );
  if (!startedAt || now - startedAt < REQUEST_PROCESSING_TIMEOUT_MS) {
    return { recover: false, status: 'processing' };
  }
  return { recover: true, status: 'processing' };
};

const isActiveLease = async (widgetId: string, sessionId: string, now: number): Promise<boolean> => {
  const snap = await lockRefForSession(widgetId, sessionId).get();
  if (!snap.exists) return false;
  const data = (snap.data() || {}) as { leaseOwner?: string; leaseExpiresAt?: unknown };
  const leaseOwner = readNonEmptyString(data.leaseOwner);
  if (!leaseOwner) return false;
  const leaseExpiresAt = readTimestampMs(data.leaseExpiresAt);
  return leaseExpiresAt > now;
};

export const recoverStaleTransitionRequestsOnce = async (): Promise<StaleRecoverySummary> => {
  const summary: StaleRecoverySummary = {
    scannedSessions: 0,
    scannedRequests: 0,
    retriedRequests: 0,
    recoveredRequests: 0,
    rejectedRequests: 0,
    skippedActiveProcessing: 0,
    failedRetries: 0
  };

  const rootSnapshot = await getRtdb().ref('widget_sessions').once('value');
  if (!rootSnapshot.exists()) return summary;

  const root = (rootSnapshot.val() || {}) as Record<string, Record<string, Record<string, unknown>>>;
  const now = nowMs();

  outer: for (const [widgetId, sessions] of Object.entries(root)) {
    if (!sessions || typeof sessions !== 'object') continue;

    for (const [sessionId, sessionRaw] of Object.entries(sessions)) {
      const sessionObj = (sessionRaw || {}) as Record<string, unknown>;
      const transitionRequests = (sessionObj.transitionRequests || {}) as Record<string, Record<string, unknown>>;
      const requestEntries = Object.entries(transitionRequests);
      if (requestEntries.length === 0) continue;

      const recoverableEntries = requestEntries
        .map(([requestId, requestData]) => ({
          requestId,
          requestData,
          decision: shouldRecoverRequest({ requestData, now })
        }))
        .filter((entry) => entry.decision.recover && entry.decision.status);

      if (recoverableEntries.length === 0) continue;
      if (summary.scannedSessions >= MAX_STALE_SESSION_SCAN_PER_RUN) break outer;
      summary.scannedSessions += 1;

      for (const { requestId, requestData, decision } of recoverableEntries) {
        if (summary.scannedRequests >= MAX_STALE_REQUEST_RECOVERY_PER_RUN) break outer;
        summary.scannedRequests += 1;
        const recoverStatus = decision.status as 'pending' | 'processing';

        const requestRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/${requestId}`);
        const attempts = Number(requestData.recoveryAttempts || 0);
        if (Number.isFinite(attempts) && attempts >= MAX_RECOVERY_ATTEMPTS) {
          await requestRef.update({
            requestStatus: 'rejected',
            resultType: 'rejected',
            processedAt: nowMs(),
            processedBy: 'stale-recovery',
            processingStartedAt: null,
            errorCode: 'stale_request_timeout',
            errorMessage: `Transition request exceeded stale recovery attempts (${MAX_RECOVERY_ATTEMPTS}).`,
            lastRecoveryAttemptAt: nowMs(),
            updatedAt: nowMs()
          });
          summary.rejectedRequests += 1;
          await metricIncrement('staleRecoveryRejected');
          continue;
        }

        if (recoverStatus === 'processing') {
          const activeLease = await isActiveLease(widgetId, sessionId, now);
          if (activeLease) {
            summary.skippedActiveProcessing += 1;
            await metricIncrement('staleRecoverySkippedActive');
            continue;
          }
        }

        await requestRef.update({
          requestStatus: 'pending',
          resultType: null,
          processedAt: null,
          processedBy: null,
          processingStartedAt: null,
          errorCode: null,
          errorMessage: null,
          recoveredFromStatus: recoverStatus,
          recoveryAttempts: attempts + 1,
          lastRecoveryAttemptAt: nowMs(),
          updatedAt: nowMs()
        });

        summary.retriedRequests += 1;
        await metricIncrement('staleRecoveryRetried');

        try {
          await processTransitionRequest({
            widgetId,
            sessionId,
            requestId,
            requestData: {
              ...requestData,
              requestStatus: 'pending',
              recoveryAttempts: attempts + 1
            }
          });

          const outcomeSnap = await requestRef.once('value');
          const outcome = (outcomeSnap.val() || {}) as Record<string, unknown>;
          const outcomeStatus = String(outcome.requestStatus || '').trim().toLowerCase();
          if (outcomeStatus === 'applied') {
            summary.recoveredRequests += 1;
            await metricIncrement('staleRecoveryApplied');
          } else if (outcomeStatus === 'rejected') {
            summary.rejectedRequests += 1;
            await metricIncrement('staleRecoveryRejected');
          }
        } catch (error) {
          summary.failedRetries += 1;
          await metricIncrement('staleRecoveryErrors');
          logger.error('Stale transition request retry failed', {
            widgetId,
            sessionId,
            requestId,
            error
          });
        }
      }
    }
  }

  await getFs()
    .collection(METRIC_DOC_PATH[0])
    .doc(METRIC_DOC_PATH[1])
    .set(
      {
        staleRecoveryLastRunAt: FieldValue.serverTimestamp(),
        staleRecoveryScannedSessions: summary.scannedSessions,
        staleRecoveryScannedRequests: summary.scannedRequests
      },
      { merge: true }
    );

  return summary;
};

type CapacityReconcileSummary = {
  scannedSessions: number;
  scannedTeamMembers: number;
  repairedMembers: number;
  driftDetected: number;
  orphanOwnershipAgents: number;
};

type AgentOwnershipAggregate = {
  teamId: string | null;
  count: number;
  sampleSessionId: string | null;
};

const collectCanonicalAgentOwnership = async (): Promise<{
  scannedSessions: number;
  ownership: Map<string, AgentOwnershipAggregate>;
}> => {
  const snapshot = await getRtdb().ref('widget_sessions').once('value');
  const ownership = new Map<string, AgentOwnershipAggregate>();
  if (!snapshot.exists()) return { scannedSessions: 0, ownership };

  const root = (snapshot.val() || {}) as Record<string, Record<string, Record<string, unknown>>>;
  let scannedSessions = 0;

  outer: for (const sessions of Object.values(root)) {
    if (!sessions || typeof sessions !== 'object') continue;
    for (const [sessionId, rawSession] of Object.entries(sessions)) {
      if (scannedSessions >= CAPACITY_RECONCILE_MAX_SESSIONS) break outer;
      scannedSessions += 1;
      const canonical = normalizeCanonicalSessionState(rawSession || {});
      if (canonical.ownerType !== 'agent' || !canonical.ownerId) continue;

      const key = `${canonical.teamId || 'unknown'}::${canonical.ownerId}`;
      const existing = ownership.get(key);
      if (!existing) {
        ownership.set(key, {
          teamId: canonical.teamId,
          count: 1,
          sampleSessionId: sessionId
        });
      } else {
        ownership.set(key, {
          ...existing,
          count: existing.count + 1
        });
      }
    }
  }

  return { scannedSessions, ownership };
};

export const reconcileCapacityCountersOnce = async (): Promise<CapacityReconcileSummary> => {
  const summary: CapacityReconcileSummary = {
    scannedSessions: 0,
    scannedTeamMembers: 0,
    repairedMembers: 0,
    driftDetected: 0,
    orphanOwnershipAgents: 0
  };

  const { scannedSessions, ownership } = await collectCanonicalAgentOwnership();
  summary.scannedSessions = scannedSessions;

  const teamMembersSnap = await getFs().collection('teamMembers').limit(CAPACITY_RECONCILE_MAX_TEAM_MEMBERS).get();
  const teamMemberIds = new Set<string>();
  const batch = getFs().batch();
  let pendingWrites = 0;

  for (const doc of teamMembersSnap.docs) {
    summary.scannedTeamMembers += 1;
    teamMemberIds.add(doc.id);
    const data = doc.data() || {};
    const teamId = readNonEmptyString(data.teamId);
    const key = `${teamId || 'unknown'}::${doc.id}`;
    const expected = ownership.get(key)?.count || 0;
    const sampleSessionId = ownership.get(key)?.sampleSessionId || null;
    const current = Number(data.activeChatCount || 0);
    const maxConcurrentChats = Number(data.maxConcurrentChats || 3);
    const memberStatus = String(data.status || '').trim().toLowerCase();
    const shouldBeAvailable = memberStatus === 'online' ? expected < maxConcurrentChats : false;
    const expectedSessionId = expected > 0 ? sampleSessionId : null;

    const needsRepair =
      current !== expected ||
      Boolean(data.isAvailable) !== shouldBeAvailable ||
      (data.currentChatSessionId || null) !== expectedSessionId;

    if (!needsRepair) continue;

    summary.driftDetected += 1;
    batch.set(
      doc.ref,
      {
        activeChatCount: expected,
        isAvailable: shouldBeAvailable,
        currentChatSessionId: expectedSessionId,
        capacityReconciledAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    pendingWrites += 1;
    summary.repairedMembers += 1;
    await metricIncrement('capacityReconciled');
    await writeCapacityAlert({
      teamId,
      agentId: doc.id,
      expectedCount: expected,
      currentCount: current,
      sampleSessionId
    });
  }

  for (const [key, aggregate] of ownership.entries()) {
    const [, agentId] = key.split('::');
    if (!agentId || teamMemberIds.has(agentId)) continue;
    summary.orphanOwnershipAgents += 1;
    await metricIncrement('capacityOrphanOwnership');
    await writeCapacityAlert({
      teamId: aggregate.teamId,
      agentId,
      expectedCount: aggregate.count,
      currentCount: 0,
      sampleSessionId: aggregate.sampleSessionId
    });
  }

  if (pendingWrites > 0) {
    await batch.commit();
  }

  await getFs()
    .collection(METRIC_DOC_PATH[0])
    .doc(METRIC_DOC_PATH[1])
    .set(
      {
        capacityReconcileLastRunAt: FieldValue.serverTimestamp(),
        capacityReconcileScannedSessions: summary.scannedSessions,
        capacityReconcileScannedTeamMembers: summary.scannedTeamMembers,
        capacityReconcileDriftDetected: FieldValue.increment(summary.driftDetected)
      },
      { merge: true }
    );

  return summary;
};

export const recoverStaleTransitionRequests = onSchedule('every 1 minute', async () => {
  const summary = await recoverStaleTransitionRequestsOnce();
  logger.info('Completed stale transition request recovery run', summary);
});

export const reconcileLifecycleCapacity = onSchedule('every 5 minutes', async () => {
  try {
    const summary = await reconcileCapacityCountersOnce();
    logger.info('Completed lifecycle capacity reconciliation run', summary);
  } catch (error) {
    logger.error('Lifecycle capacity reconciliation failed', { error });
    await metricIncrement('capacityReconcileErrors');
  }
});

type AiIdleAutoCloseSummary = {
  scanned: number;
  candidateCount: number;
  autoClosed: number;
  skipped: number;
  errors: number;
  minutesThreshold: number;
};

const resolveAiIdleAutoCloseMinutes = (): number => {
  const parsed = Number(process.env.AI_IDLE_AUTO_CLOSE_MINUTES || '');
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return AI_IDLE_AUTO_CLOSE_DEFAULT_MINUTES;
  }
  return Math.max(15, Math.min(7 * 24 * 60, Math.round(parsed)));
};

const shouldAutoCloseAiConversation = (conversationData: Record<string, unknown>, idleCutoffMs: number): boolean => {
  const status = String(conversationData.status || '').trim().toLowerCase();
  if (status !== 'open' && status !== 'waiting_on_customer') return false;
  if (String(conversationData.ownerType || '').trim().toLowerCase() !== 'ai') return false;
  if (String(conversationData.handoverState || '').trim().toLowerCase() !== 'none') return false;
  if (conversationData.humanFollowUpRequired === true) return false;
  if (conversationData.assignmentPending === true) return false;
  if (readNonEmptyString(conversationData.assignedUserId)) return false;
  if (conversationData.agentConnectedAt) return false;

  const lastCustomerMessageAt = readTimestampMs(conversationData.lastCustomerMessageAt);
  const lastAgentMessageAt = readTimestampMs(conversationData.lastAgentMessageAt);
  if (!lastCustomerMessageAt || !lastAgentMessageAt) return false;

  // Auto-close only when the last AI/agent reply is newer than the last customer message.
  if (lastAgentMessageAt < lastCustomerMessageAt) return false;

  return lastAgentMessageAt <= idleCutoffMs;
};

const addAbandonedTag = async (widgetId: string, sessionId: string) => {
  const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
  await sessionRef.child('tags').transaction((current) => {
    const tags = Array.isArray(current) ? current.filter((tag) => typeof tag === 'string') : [];
    if (tags.includes(ABANDONED_TAG)) return tags;
    return [...tags, ABANDONED_TAG];
  });
  await sessionRef.update({
    abandonedAt: { '.sv': 'timestamp' },
    abandonedReason: AI_IDLE_AUTO_CLOSE_REASON
  });
};

export const autoCloseIdleAiConversationsOnce = async (): Promise<AiIdleAutoCloseSummary> => {
  const minutesThreshold = resolveAiIdleAutoCloseMinutes();
  const idleCutoffMs = nowMs() - minutesThreshold * 60_000;
  const summary: AiIdleAutoCloseSummary = {
    scanned: 0,
    candidateCount: 0,
    autoClosed: 0,
    skipped: 0,
    errors: 0,
    minutesThreshold
  };

  let conversationDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  try {
    const indexedQuerySnap = await getFs()
      .collectionGroup('conversations')
      .where('ownerType', '==', 'ai')
      .orderBy('lastActivityAt', 'asc')
      .limit(AI_IDLE_AUTO_CLOSE_MAX_SCAN)
      .get();
    conversationDocs = indexedQuerySnap.docs;
  } catch (error) {
    logger.warn('AI idle auto-close ordered query failed, falling back to ownerType-only scan', { error });
    const fallbackSnap = await getFs()
      .collectionGroup('conversations')
      .where('ownerType', '==', 'ai')
      .limit(AI_IDLE_AUTO_CLOSE_MAX_SCAN)
      .get();
    conversationDocs = fallbackSnap.docs;
  }

  for (const doc of conversationDocs) {
    summary.scanned += 1;
    const data = asRecord(doc.data());
    if (!shouldAutoCloseAiConversation(data, idleCutoffMs)) {
      summary.skipped += 1;
      continue;
    }

    summary.candidateCount += 1;
    const widgetId = readNonEmptyString(data.widgetId);
    const sessionId = readNonEmptyString(data.sessionId);
    if (!widgetId || !sessionId) {
      summary.skipped += 1;
      continue;
    }

    try {
      const result = await applySessionTransition({
        widgetId,
        sessionId,
        action: 'resolve',
        actorType: 'system',
        actorId: 'ai-idle-autoclose',
        source: 'lifecycle.autoCloseIdleAiConversations',
        reason: AI_IDLE_AUTO_CLOSE_REASON,
        idempotencyKey: `auto_abandoned_ai_idle:${widgetId}:${sessionId}`
      });

      if (result.requestStatus === 'rejected') {
        summary.skipped += 1;
        continue;
      }

      if (result.after?.status === 'resolved') {
        await addAbandonedTag(widgetId, sessionId);
        summary.autoClosed += 1;
      } else {
        summary.skipped += 1;
      }
    } catch (error) {
      summary.errors += 1;
      logger.error('AI idle auto-close failed for conversation', { widgetId, sessionId, error });
    }
  }

  return summary;
};

export const autoCloseIdleAiConversations = onSchedule('every 15 minutes', async () => {
  try {
    const summary = await autoCloseIdleAiConversationsOnce();
    logger.info('Completed AI idle auto-close run', summary);
    await getFs()
      .collection(METRIC_DOC_PATH[0])
      .doc(METRIC_DOC_PATH[1])
      .set(
        {
          aiIdleAutoCloseLastRunAt: FieldValue.serverTimestamp(),
          aiIdleAutoCloseScanned: summary.scanned,
          aiIdleAutoClosed: FieldValue.increment(summary.autoClosed),
          aiIdleAutoCloseErrors: FieldValue.increment(summary.errors)
        },
        { merge: true }
      );
  } catch (error) {
    logger.error('AI idle auto-close scheduler failed', { error });
    await metricIncrement('aiIdleAutoCloseSchedulerErrors');
  }
});

export const consumeTransitionRequests = onValueCreated(
  'widget_sessions/{widgetId}/{sessionId}/transitionRequests/{requestId}',
  async (event) => {
    const { widgetId, sessionId, requestId } = event.params;
    const snapshot = 'after' in event.data ? event.data.after : event.data;
    const requestData = snapshot?.val ? snapshot.val() : null;
    await processTransitionRequest({ widgetId, sessionId, requestId, requestData });
  }
);

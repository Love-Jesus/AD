import { createLogger } from './utils/logger';

const logger = createLogger('LifecycleContract');

export const MODE_AT_CREATION_VALUES = ['human', 'hybrid', 'ai_first'] as const;
export type ModeAtCreation = typeof MODE_AT_CREATION_VALUES[number];

export const CONVERSATION_STATUS_VALUES = [
  'open',
  'waiting_on_customer',
  'waiting_on_team',
  'resolved'
] as const;
export type ConversationStatus = typeof CONVERSATION_STATUS_VALUES[number];

export const OWNER_TYPE_VALUES = ['ai', 'queue', 'agent', 'none'] as const;
export type OwnerType = typeof OWNER_TYPE_VALUES[number];

export const HANDOVER_STATE_VALUES = ['none', 'requested', 'queued_for_human', 'human_engaged'] as const;
export type HandoverState = typeof HANDOVER_STATE_VALUES[number];

export type RoutingSnapshot = {
  firstResponder: 'human' | 'hybrid' | 'ai_first';
  aiState: string;
  routingAllowsAI: boolean;
  availabilityDecision?: 'human_available' | 'human_unavailable' | 'unknown';
  evaluatedAt: number;
};

export type CanonicalSessionState = {
  modeAtCreation: ModeAtCreation;
  status: ConversationStatus;
  ownerType: OwnerType;
  ownerId: string | null;
  handoverState: HandoverState;
  allowAIAtCreation: boolean;
  humanFollowUpRequired: boolean;
  routingSnapshot: RoutingSnapshot | null;
  ownershipUpdatedAt: number;
  statusUpdatedAt: number;
  aiPaused: boolean;
  teamId: string | null;
  normalizedFromLegacy: boolean;
};

const LEGACY_STATUS_MAP: Record<string, ConversationStatus> = {
  new: 'open',
  active: 'open',
  open: 'open',
  pending: 'waiting_on_team',
  agent_requested: 'waiting_on_team',
  in_queue: 'waiting_on_team',
  assigned_pending: 'waiting_on_team',
  assigned: 'waiting_on_team',
  fallback_triggered: 'waiting_on_team',
  overflow_triggered: 'waiting_on_team',
  manual_followup_assigned: 'waiting_on_team',
  waiting_on_customer: 'waiting_on_customer',
  waiting_customer: 'waiting_on_customer',
  waiting_on_team: 'waiting_on_team',
  waiting_team: 'waiting_on_team',
  resolved: 'resolved',
  closed: 'resolved',
  ended: 'resolved'
};

const modeFromLegacy = (raw: any): ModeAtCreation => {
  const modeAtCreation = String(raw?.modeAtCreation || '').trim().toLowerCase();
  if (modeAtCreation === 'human' || modeAtCreation === 'hybrid' || modeAtCreation === 'ai_first') {
    return modeAtCreation;
  }

  const firstResponder = String(raw?.routingSnapshot?.firstResponder || raw?.routingMode || raw?.firstResponder || '').trim().toLowerCase();
  if (firstResponder === 'ai' || firstResponder === 'ai_first') return 'ai_first';
  if (firstResponder === 'hybrid') return 'hybrid';

  return 'human';
};

const statusFromLegacy = (rawStatus: unknown): { status: ConversationStatus; normalizedFromLegacy: boolean } => {
  const lowered = String(rawStatus || '').trim().toLowerCase();
  if (CONVERSATION_STATUS_VALUES.includes(lowered as ConversationStatus)) {
    return {
      status: lowered as ConversationStatus,
      normalizedFromLegacy: false
    };
  }

  const mapped = LEGACY_STATUS_MAP[lowered];
  if (mapped) {
    logger.info('Legacy status normalized', { from: lowered, to: mapped });
    return { status: mapped, normalizedFromLegacy: true };
  }

  return { status: 'open', normalizedFromLegacy: lowered.length > 0 };
};

const ownerFromLegacy = (
  raw: any,
  status: ConversationStatus,
  modeAtCreation: ModeAtCreation,
  allowAIAtCreation: boolean
): { ownerType: OwnerType; ownerId: string | null; normalizedFromLegacy: boolean } => {
  const rawOwnerType = String(raw?.ownerType || '').trim().toLowerCase();
  const ownerId = typeof raw?.ownerId === 'string' && raw.ownerId.trim() ? raw.ownerId.trim() : null;
  const legacyAgentOwnerId = String(raw?.agentId || raw?.assignedUserId || '').trim() || null;
  const legacyAiOwnerId = String(raw?.aiOwnerId || (rawOwnerType === 'ai' ? raw?.agentId : '') || '').trim() || null;

  if (OWNER_TYPE_VALUES.includes(rawOwnerType as OwnerType)) {
    let normalizedOwnerId: string | null = ownerId;
    if (!normalizedOwnerId && rawOwnerType === 'agent') {
      normalizedOwnerId = legacyAgentOwnerId;
    }
    if (!normalizedOwnerId && rawOwnerType === 'ai') {
      normalizedOwnerId = legacyAiOwnerId;
    }
    return {
      ownerType: rawOwnerType as OwnerType,
      ownerId: normalizedOwnerId,
      normalizedFromLegacy: false
    };
  }

  const normalizedStatus = String(raw?.status || '').trim().toLowerCase();
  const agentId = legacyAgentOwnerId;

  if (status === 'resolved') {
    return { ownerType: 'none', ownerId: null, normalizedFromLegacy: true };
  }

  if (agentId) {
    return { ownerType: 'agent', ownerId: agentId, normalizedFromLegacy: true };
  }

  if (
    status === 'waiting_on_team' ||
    normalizedStatus === 'agent_requested' ||
    normalizedStatus === 'in_queue' ||
    normalizedStatus === 'assigned_pending'
  ) {
    return { ownerType: 'queue', ownerId: null, normalizedFromLegacy: true };
  }

  if (allowAIAtCreation && modeAtCreation !== 'human') {
    return { ownerType: 'ai', ownerId: legacyAiOwnerId, normalizedFromLegacy: true };
  }

  return { ownerType: 'queue', ownerId: null, normalizedFromLegacy: true };
};

const handoverFromLegacy = (
  raw: any,
  ownerType: OwnerType,
  status: ConversationStatus
): { handoverState: HandoverState; normalizedFromLegacy: boolean } => {
  const rawHandover = String(raw?.handoverState || '').trim().toLowerCase();
  if (HANDOVER_STATE_VALUES.includes(rawHandover as HandoverState)) {
    return {
      handoverState: rawHandover as HandoverState,
      normalizedFromLegacy: false
    };
  }

  if (ownerType === 'agent') {
    return { handoverState: 'human_engaged', normalizedFromLegacy: true };
  }

  if (raw?.handoffRequestedAt || raw?.agentRequestedAt) {
    return { handoverState: status === 'waiting_on_team' ? 'queued_for_human' : 'requested', normalizedFromLegacy: true };
  }

  if (status === 'waiting_on_team' && ownerType === 'queue') {
    return { handoverState: 'queued_for_human', normalizedFromLegacy: true };
  }

  return { handoverState: 'none', normalizedFromLegacy: true };
};

const toTimestamp = (value: unknown, fallback: number): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    try {
      const millis = (value as { toMillis: () => number }).toMillis();
      if (Number.isFinite(millis)) return millis;
    } catch {
      // ignore
    }
  }
  return fallback;
};

const toRoutingSnapshot = (raw: any): RoutingSnapshot | null => {
  const snapshot = raw?.routingSnapshot;
  if (!snapshot || typeof snapshot !== 'object') return null;
  const firstResponderRaw = String(snapshot.firstResponder || '').trim().toLowerCase();
  const firstResponder: RoutingSnapshot['firstResponder'] =
    firstResponderRaw === 'ai' || firstResponderRaw === 'ai_first'
      ? 'ai_first'
      : firstResponderRaw === 'hybrid'
      ? 'hybrid'
      : 'human';

  const availabilityRaw = String(snapshot.availabilityDecision || '').trim().toLowerCase();
  const availabilityDecision: RoutingSnapshot['availabilityDecision'] =
    availabilityRaw === 'human_available' || availabilityRaw === 'human_unavailable'
      ? (availabilityRaw as RoutingSnapshot['availabilityDecision'])
      : 'unknown';

  return {
    firstResponder,
    aiState: String(snapshot.aiState || 'off'),
    routingAllowsAI: snapshot.routingAllowsAI === true,
    availabilityDecision,
    evaluatedAt: toTimestamp(snapshot.evaluatedAt, Date.now())
  };
};

export const normalizeCanonicalSessionState = (raw: any): CanonicalSessionState => {
  const now = Date.now();
  const modeAtCreation = modeFromLegacy(raw);
  const allowAIAtCreation = raw?.allowAIAtCreation === true;

  const normalizedStatus = statusFromLegacy(raw?.status);
  const normalizedOwner = ownerFromLegacy(raw, normalizedStatus.status, modeAtCreation, allowAIAtCreation);
  const normalizedHandover = handoverFromLegacy(raw, normalizedOwner.ownerType, normalizedStatus.status);

  const statusUpdatedAt = toTimestamp(raw?.statusUpdatedAt, toTimestamp(raw?.statusChangedAt, now));
  const ownershipUpdatedAt = toTimestamp(raw?.ownershipUpdatedAt, toTimestamp(raw?.assignedAt, now));

  return {
    modeAtCreation,
    status: normalizedStatus.status,
    ownerType: normalizedOwner.ownerType,
    ownerId: normalizedOwner.ownerId,
    handoverState: normalizedHandover.handoverState,
    allowAIAtCreation,
    humanFollowUpRequired: raw?.humanFollowUpRequired === true,
    routingSnapshot: toRoutingSnapshot(raw),
    ownershipUpdatedAt,
    statusUpdatedAt,
    aiPaused: raw?.aiPaused === true || normalizedOwner.ownerType === 'agent',
    teamId: typeof raw?.teamId === 'string' && raw.teamId.trim() ? raw.teamId.trim() : null,
    normalizedFromLegacy:
      normalizedStatus.normalizedFromLegacy ||
      normalizedOwner.normalizedFromLegacy ||
      normalizedHandover.normalizedFromLegacy
  };
};

export const validateCanonicalState = (
  state: CanonicalSessionState
): { ok: true } | { ok: false; errorCode: string; errorMessage: string } => {
  if (state.ownerType === 'none' && state.status !== 'resolved') {
    return {
      ok: false,
      errorCode: 'owner_none_requires_resolved',
      errorMessage: "ownerType='none' is only allowed when status='resolved'."
    };
  }

  if (state.status === 'resolved' && state.ownerType !== 'none') {
    return {
      ok: false,
      errorCode: 'resolved_requires_owner_none',
      errorMessage: "status='resolved' requires ownerType='none'."
    };
  }

  if (state.ownerType === 'agent' && !state.ownerId) {
    return {
      ok: false,
      errorCode: 'agent_owner_requires_owner_id',
      errorMessage: "ownerType='agent' requires ownerId."
    };
  }

  if (state.ownerType === 'agent' && !state.aiPaused) {
    return {
      ok: false,
      errorCode: 'agent_owner_requires_ai_paused',
      errorMessage: "ownerType='agent' requires aiPaused=true."
    };
  }

  if (
    state.ownerType === 'ai' &&
    state.status === 'waiting_on_team' &&
    state.handoverState !== 'requested' &&
    state.handoverState !== 'queued_for_human'
  ) {
    return {
      ok: false,
      errorCode: 'ai_waiting_on_team_requires_handover',
      errorMessage: "ownerType='ai' with status='waiting_on_team' requires handoverState requested|queued_for_human."
    };
  }

  return { ok: true };
};

export const canonicalStateEquals = (a: CanonicalSessionState, b: CanonicalSessionState): boolean => {
  return (
    a.status === b.status &&
    a.ownerType === b.ownerType &&
    (a.ownerId || null) === (b.ownerId || null) &&
    a.handoverState === b.handoverState &&
    a.humanFollowUpRequired === b.humanFollowUpRequired &&
    a.aiPaused === b.aiPaused
  );
};

export const isCanonicalStatus = (value: unknown): value is ConversationStatus => {
  return CONVERSATION_STATUS_VALUES.includes(String(value || '').trim().toLowerCase() as ConversationStatus);
};

export const isCanonicalOwnerType = (value: unknown): value is OwnerType => {
  return OWNER_TYPE_VALUES.includes(String(value || '').trim().toLowerCase() as OwnerType);
};

export const isCanonicalHandoverState = (value: unknown): value is HandoverState => {
  return HANDOVER_STATE_VALUES.includes(String(value || '').trim().toLowerCase() as HandoverState);
};

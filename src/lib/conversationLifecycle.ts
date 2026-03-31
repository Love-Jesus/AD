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

export const MODE_AT_CREATION_VALUES = ['human', 'hybrid', 'ai_first'] as const;
export type ModeAtCreation = typeof MODE_AT_CREATION_VALUES[number];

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
  waiting_on_customer: 'waiting_on_customer',
  waiting_customer: 'waiting_on_customer',
  waiting_on_team: 'waiting_on_team',
  resolved: 'resolved',
  closed: 'resolved',
  ended: 'resolved'
};

export const normalizeConversationStatus = (status?: string | null): ConversationStatus => {
  const lowered = String(status || '').trim().toLowerCase();
  if (CONVERSATION_STATUS_VALUES.includes(lowered as ConversationStatus)) {
    return lowered as ConversationStatus;
  }
  return LEGACY_STATUS_MAP[lowered] || 'open';
};

export const normalizeOwnerType = (params: {
  ownerType?: string | null;
  ownerId?: string | null;
  agentId?: string | null;
  assignedUserId?: string | null;
  status?: string | null;
  allowAIAtCreation?: boolean;
  modeAtCreation?: string | null;
}): OwnerType => {
  const ownerType = String(params.ownerType || '').trim().toLowerCase();
  if (OWNER_TYPE_VALUES.includes(ownerType as OwnerType)) {
    return ownerType as OwnerType;
  }

  const status = normalizeConversationStatus(params.status);
  if (status === 'resolved') return 'none';

  const ownerId = String(params.ownerId || params.agentId || params.assignedUserId || '').trim();
  if (ownerId) return 'agent';

  const mode = String(params.modeAtCreation || '').trim().toLowerCase();
  const aiAllowed = params.allowAIAtCreation === true;
  if (aiAllowed && (mode === 'hybrid' || mode === 'ai_first')) {
    return 'ai';
  }

  if (status === 'waiting_on_team') {
    return 'queue';
  }

  return 'queue';
};

export const isResolvedStatus = (status?: string | null): boolean => {
  return normalizeConversationStatus(status) === 'resolved';
};

export const isWaitingOnTeamStatus = (status?: string | null): boolean => {
  return normalizeConversationStatus(status) === 'waiting_on_team';
};

export const isWaitingOnCustomerStatus = (status?: string | null): boolean => {
  return normalizeConversationStatus(status) === 'waiting_on_customer';
};

export const isOpenStatus = (status?: string | null): boolean => {
  return normalizeConversationStatus(status) === 'open';
};

export const toLegacyInboxStatus = (status?: string | null): 'new' | 'open' | 'closed' => {
  const normalized = normalizeConversationStatus(status);
  if (normalized === 'resolved') return 'closed';
  if (normalized === 'waiting_on_team' || normalized === 'waiting_on_customer' || normalized === 'open') {
    return 'open';
  }
  return 'new';
};

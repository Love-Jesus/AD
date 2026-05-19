"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isCanonicalHandoverState = exports.isCanonicalOwnerType = exports.isCanonicalStatus = exports.canonicalStateEquals = exports.validateCanonicalState = exports.normalizeCanonicalSessionState = exports.HANDOVER_STATE_VALUES = exports.OWNER_TYPE_VALUES = exports.CONVERSATION_STATUS_VALUES = exports.MODE_AT_CREATION_VALUES = void 0;
const logger_1 = require("./utils/logger");
const logger = (0, logger_1.createLogger)('LifecycleContract');
exports.MODE_AT_CREATION_VALUES = ['human', 'hybrid', 'ai_first'];
exports.CONVERSATION_STATUS_VALUES = [
    'open',
    'waiting_on_customer',
    'waiting_on_team',
    'resolved'
];
exports.OWNER_TYPE_VALUES = ['ai', 'queue', 'agent', 'none'];
exports.HANDOVER_STATE_VALUES = ['none', 'requested', 'queued_for_human', 'human_engaged'];
const LEGACY_STATUS_MAP = {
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
const modeFromLegacy = (raw) => {
    const modeAtCreation = String(raw?.modeAtCreation || '').trim().toLowerCase();
    if (modeAtCreation === 'human' || modeAtCreation === 'hybrid' || modeAtCreation === 'ai_first') {
        return modeAtCreation;
    }
    const firstResponder = String(raw?.routingSnapshot?.firstResponder || raw?.routingMode || raw?.firstResponder || '').trim().toLowerCase();
    if (firstResponder === 'ai' || firstResponder === 'ai_first')
        return 'ai_first';
    if (firstResponder === 'hybrid')
        return 'hybrid';
    return 'human';
};
const statusFromLegacy = (rawStatus) => {
    const lowered = String(rawStatus || '').trim().toLowerCase();
    if (exports.CONVERSATION_STATUS_VALUES.includes(lowered)) {
        return {
            status: lowered,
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
const ownerFromLegacy = (raw, status, modeAtCreation, allowAIAtCreation) => {
    const rawOwnerType = String(raw?.ownerType || '').trim().toLowerCase();
    const ownerId = typeof raw?.ownerId === 'string' && raw.ownerId.trim() ? raw.ownerId.trim() : null;
    const legacyAgentOwnerId = String(raw?.agentId || raw?.assignedUserId || '').trim() || null;
    const legacyAiOwnerId = String(raw?.aiOwnerId || (rawOwnerType === 'ai' ? raw?.agentId : '') || '').trim() || null;
    if (exports.OWNER_TYPE_VALUES.includes(rawOwnerType)) {
        let normalizedOwnerId = ownerId;
        if (!normalizedOwnerId && rawOwnerType === 'agent') {
            normalizedOwnerId = legacyAgentOwnerId;
        }
        if (!normalizedOwnerId && rawOwnerType === 'ai') {
            normalizedOwnerId = legacyAiOwnerId;
        }
        return {
            ownerType: rawOwnerType,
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
    if (status === 'waiting_on_team' ||
        normalizedStatus === 'agent_requested' ||
        normalizedStatus === 'in_queue' ||
        normalizedStatus === 'assigned_pending') {
        return { ownerType: 'queue', ownerId: null, normalizedFromLegacy: true };
    }
    if (allowAIAtCreation && modeAtCreation !== 'human') {
        return { ownerType: 'ai', ownerId: legacyAiOwnerId, normalizedFromLegacy: true };
    }
    return { ownerType: 'queue', ownerId: null, normalizedFromLegacy: true };
};
const handoverFromLegacy = (raw, ownerType, status) => {
    const rawHandover = String(raw?.handoverState || '').trim().toLowerCase();
    if (exports.HANDOVER_STATE_VALUES.includes(rawHandover)) {
        return {
            handoverState: rawHandover,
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
const toTimestamp = (value, fallback) => {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (value && typeof value.toMillis === 'function') {
        try {
            const millis = value.toMillis();
            if (Number.isFinite(millis))
                return millis;
        }
        catch {
            // ignore
        }
    }
    return fallback;
};
const toRoutingSnapshot = (raw) => {
    const snapshot = raw?.routingSnapshot;
    if (!snapshot || typeof snapshot !== 'object')
        return null;
    const firstResponderRaw = String(snapshot.firstResponder || '').trim().toLowerCase();
    const firstResponder = firstResponderRaw === 'ai' || firstResponderRaw === 'ai_first'
        ? 'ai_first'
        : firstResponderRaw === 'hybrid'
            ? 'hybrid'
            : 'human';
    const availabilityRaw = String(snapshot.availabilityDecision || '').trim().toLowerCase();
    const availabilityDecision = availabilityRaw === 'human_available' || availabilityRaw === 'human_unavailable'
        ? availabilityRaw
        : 'unknown';
    return {
        firstResponder,
        aiState: String(snapshot.aiState || 'off'),
        routingAllowsAI: snapshot.routingAllowsAI === true,
        availabilityDecision,
        evaluatedAt: toTimestamp(snapshot.evaluatedAt, Date.now())
    };
};
const normalizeCanonicalSessionState = (raw) => {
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
        normalizedFromLegacy: normalizedStatus.normalizedFromLegacy ||
            normalizedOwner.normalizedFromLegacy ||
            normalizedHandover.normalizedFromLegacy
    };
};
exports.normalizeCanonicalSessionState = normalizeCanonicalSessionState;
const validateCanonicalState = (state) => {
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
    if (state.ownerType === 'ai' &&
        state.status === 'waiting_on_team' &&
        state.handoverState !== 'requested' &&
        state.handoverState !== 'queued_for_human') {
        return {
            ok: false,
            errorCode: 'ai_waiting_on_team_requires_handover',
            errorMessage: "ownerType='ai' with status='waiting_on_team' requires handoverState requested|queued_for_human."
        };
    }
    return { ok: true };
};
exports.validateCanonicalState = validateCanonicalState;
const canonicalStateEquals = (a, b) => {
    return (a.status === b.status &&
        a.ownerType === b.ownerType &&
        (a.ownerId || null) === (b.ownerId || null) &&
        a.handoverState === b.handoverState &&
        a.humanFollowUpRequired === b.humanFollowUpRequired &&
        a.aiPaused === b.aiPaused);
};
exports.canonicalStateEquals = canonicalStateEquals;
const isCanonicalStatus = (value) => {
    return exports.CONVERSATION_STATUS_VALUES.includes(String(value || '').trim().toLowerCase());
};
exports.isCanonicalStatus = isCanonicalStatus;
const isCanonicalOwnerType = (value) => {
    return exports.OWNER_TYPE_VALUES.includes(String(value || '').trim().toLowerCase());
};
exports.isCanonicalOwnerType = isCanonicalOwnerType;
const isCanonicalHandoverState = (value) => {
    return exports.HANDOVER_STATE_VALUES.includes(String(value || '').trim().toLowerCase());
};
exports.isCanonicalHandoverState = isCanonicalHandoverState;
//# sourceMappingURL=lifecycle-contract.js.map
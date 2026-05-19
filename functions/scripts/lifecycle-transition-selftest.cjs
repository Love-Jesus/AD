/* eslint-disable no-console */
const assert = require('assert');

const {
  normalizeCanonicalSessionState,
  validateCanonicalState,
  canonicalStateEquals,
} = require('../lib/lifecycle-contract.js');

const { evaluateTransition } = require('../lib/lifecycle-transitions.js');

let transitionCounter = 0;

const hasPatchChange = (raw, patch) => {
  return Object.entries(patch || {}).some(([key, value]) => {
    const current = Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] : null;
    return JSON.stringify(current ?? null) !== JSON.stringify(value ?? null);
  });
};

function createHarness(initialRaw) {
  let rawState = { ...initialRaw };
  let canonicalState = normalizeCanonicalSessionState(rawState);
  const idempotency = new Map();

  const apply = ({ action, actorType, actorId = null, source = 'selftest', reason = null, idempotencyKey = null, payload = {} }) => {
    if (idempotencyKey && idempotency.has(idempotencyKey)) {
      return {
        requestStatus: 'applied',
        resultType: 'duplicate',
        appliedTransitionId: idempotency.get(idempotencyKey),
        state: canonicalState,
      };
    }

    const decision = evaluateTransition(canonicalState, {
      widgetId: 'widget_test',
      sessionId: 'session_test',
      action,
      actorType,
      actorId,
      source,
      reason,
      idempotencyKey,
      payload,
    });

    if (decision.kind === 'rejected') {
      return {
        requestStatus: 'rejected',
        resultType: 'rejected',
        errorCode: decision.errorCode,
        errorMessage: decision.errorMessage,
        state: canonicalState,
      };
    }

    const nextCanonical = decision.nextState;
    const invariant = validateCanonicalState(nextCanonical);
    assert.equal(invariant.ok, true, `Invariant failed after ${action}: ${invariant.errorMessage || 'unknown'}`);

    const canonicalChanged = !canonicalStateEquals(canonicalState, nextCanonical);
    const nonCanonicalChanged = hasPatchChange(rawState, decision.patch);
    const resultType = canonicalChanged || nonCanonicalChanged ? 'applied' : 'noop';

    const transitionId = `t_${++transitionCounter}`;
    if (idempotencyKey) {
      idempotency.set(idempotencyKey, transitionId);
    }

    if (resultType === 'applied') {
      rawState = {
        ...rawState,
        ...decision.patch,
        status: nextCanonical.status,
        ownerType: nextCanonical.ownerType,
        ownerId: nextCanonical.ownerId,
        handoverState: nextCanonical.handoverState,
        humanFollowUpRequired: nextCanonical.humanFollowUpRequired,
        aiPaused: nextCanonical.aiPaused,
      };
      canonicalState = normalizeCanonicalSessionState(rawState);
      canonicalState.normalizedFromLegacy = false;
    }

    return {
      requestStatus: 'applied',
      resultType,
      appliedTransitionId: transitionId,
      state: canonicalState,
    };
  };

  return {
    apply,
    getState: () => canonicalState,
  };
}

function runDeterministicReplayCase() {
  const harness = createHarness({
    modeAtCreation: 'ai_first',
    allowAIAtCreation: true,
    status: 'open',
    ownerType: 'ai',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: false,
    teamId: 'team_1',
  });

  const first = harness.apply({
    action: 'set_waiting_on_customer',
    actorType: 'ai',
    actorId: 'assistant',
    idempotencyKey: 'k_waiting_customer',
  });
  assert.equal(first.resultType, 'applied');
  assert.equal(first.state.status, 'waiting_on_customer');

  const retry = harness.apply({
    action: 'set_waiting_on_customer',
    actorType: 'ai',
    actorId: 'assistant',
    idempotencyKey: 'k_waiting_customer',
  });
  assert.equal(retry.resultType, 'duplicate');
  assert.equal(retry.appliedTransitionId, first.appliedTransitionId);

  const resolve = harness.apply({
    action: 'resolve',
    actorType: 'agent',
    actorId: 'agent_1',
    idempotencyKey: 'k_resolve',
  });
  assert.equal(resolve.resultType, 'applied');
  assert.equal(resolve.state.status, 'resolved');
  assert.equal(resolve.state.ownerType, 'none');

  const delayed = harness.apply({
    action: 'set_waiting_on_customer',
    actorType: 'ai',
    actorId: 'assistant',
    idempotencyKey: 'k_waiting_customer_delayed',
  });
  assert.equal(delayed.resultType, 'rejected');
  assert.equal(delayed.errorCode, 'resolved_session');
  assert.equal(harness.getState().status, 'resolved');
}

function runModeReopenCases() {
  const reopenInHuman = createHarness({
    modeAtCreation: 'human',
    allowAIAtCreation: false,
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: true,
    teamId: 'team_1',
  }).apply({
    action: 'reopen',
    actorType: 'system',
    idempotencyKey: 'human_reopen',
  });
  assert.equal(reopenInHuman.resultType, 'applied');
  assert.equal(reopenInHuman.state.ownerType, 'queue');
  assert.equal(reopenInHuman.state.status, 'open');

  const reopenHybridUnavailable = createHarness({
    modeAtCreation: 'hybrid',
    allowAIAtCreation: true,
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: true,
    teamId: 'team_1',
  }).apply({
    action: 'reopen',
    actorType: 'system',
    idempotencyKey: 'hybrid_unavailable',
    payload: { humanAvailable: false },
  });
  assert.equal(reopenHybridUnavailable.resultType, 'applied');
  assert.equal(reopenHybridUnavailable.state.ownerType, 'ai');

  const reopenHybridAvailable = createHarness({
    modeAtCreation: 'hybrid',
    allowAIAtCreation: true,
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: true,
    teamId: 'team_1',
  }).apply({
    action: 'reopen',
    actorType: 'system',
    idempotencyKey: 'hybrid_available',
    payload: { humanAvailable: true },
  });
  assert.equal(reopenHybridAvailable.resultType, 'applied');
  assert.equal(reopenHybridAvailable.state.ownerType, 'queue');

  const reopenAIFirstLocked = createHarness({
    modeAtCreation: 'ai_first',
    allowAIAtCreation: true,
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: true,
    aiPaused: true,
    teamId: 'team_1',
  }).apply({
    action: 'reopen',
    actorType: 'system',
    idempotencyKey: 'ai_first_locked',
  });
  assert.equal(reopenAIFirstLocked.resultType, 'applied');
  assert.equal(reopenAIFirstLocked.state.ownerType, 'queue');

  const reopenAIFirstUnlocked = createHarness({
    modeAtCreation: 'ai_first',
    allowAIAtCreation: true,
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: true,
    teamId: 'team_1',
  }).apply({
    action: 'reopen',
    actorType: 'system',
    idempotencyKey: 'ai_first_unlocked',
  });
  assert.equal(reopenAIFirstUnlocked.resultType, 'applied');
  assert.equal(reopenAIFirstUnlocked.state.ownerType, 'ai');
}

function runOwnershipAndNoopCases() {
  const harness = createHarness({
    modeAtCreation: 'human',
    allowAIAtCreation: false,
    status: 'open',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: false,
    teamId: 'team_1',
  });

  const assign = harness.apply({
    action: 'assign_agent',
    actorType: 'system',
    actorId: 'system',
    idempotencyKey: 'assign_once',
    payload: { assigneeUserId: 'agent_1' },
  });
  assert.equal(assign.resultType, 'applied');
  assert.equal(assign.state.ownerType, 'agent');
  assert.equal(assign.state.aiPaused, true);

  const waitingOnCustomer = harness.apply({
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_1',
    idempotencyKey: 'wait_customer_once',
  });
  assert.equal(waitingOnCustomer.resultType, 'applied');

  const waitingNoop = harness.apply({
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_1',
    idempotencyKey: 'wait_customer_repeat',
  });
  assert.equal(waitingNoop.resultType, 'noop');

  const claimConflictHarness = createHarness({
    modeAtCreation: 'human',
    allowAIAtCreation: false,
    status: 'open',
    ownerType: 'agent',
    ownerId: 'agent_1',
    handoverState: 'human_engaged',
    humanFollowUpRequired: false,
    aiPaused: true,
    teamId: 'team_1',
  });

  const claimConflict = claimConflictHarness.apply({
    action: 'accept_agent',
    actorType: 'agent',
    actorId: 'agent_2',
    idempotencyKey: 'claim_conflict',
  });
  assert.equal(claimConflict.resultType, 'rejected');
  assert.equal(claimConflict.errorCode, 'already_claimed');

  const aiDirectAssignHarness = createHarness({
    modeAtCreation: 'ai_first',
    allowAIAtCreation: true,
    status: 'open',
    ownerType: 'ai',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: false,
    teamId: 'team_1',
  });

  const directAssignRejected = aiDirectAssignHarness.apply({
    action: 'assign_agent',
    actorType: 'system',
    actorId: 'system',
    idempotencyKey: 'ai_assign_rejected',
    payload: { assigneeUserId: 'agent_9' },
  });
  assert.equal(directAssignRejected.resultType, 'rejected');
  assert.equal(directAssignRejected.errorCode, 'ai_handover_required');

  const handoffRequested = aiDirectAssignHarness.apply({
    action: 'request_human',
    actorType: 'ai',
    actorId: 'assistant',
    idempotencyKey: 'ai_request_handoff',
  });
  assert.equal(handoffRequested.resultType, 'applied');

  const assignAfterHandoff = aiDirectAssignHarness.apply({
    action: 'assign_agent',
    actorType: 'system',
    actorId: 'system',
    idempotencyKey: 'ai_assign_after_handoff',
    payload: { assigneeUserId: 'agent_9' },
  });
  assert.equal(assignAfterHandoff.resultType, 'applied');
  assert.equal(assignAfterHandoff.state.ownerType, 'agent');

  const explicitBypassHarness = createHarness({
    modeAtCreation: 'ai_first',
    allowAIAtCreation: true,
    status: 'open',
    ownerType: 'ai',
    ownerId: null,
    handoverState: 'none',
    humanFollowUpRequired: false,
    aiPaused: false,
    teamId: 'team_1',
  });

  const explicitBypass = explicitBypassHarness.apply({
    action: 'assign_agent',
    actorType: 'system',
    actorId: 'system',
    idempotencyKey: 'ai_assign_explicit_bypass',
    payload: { assigneeUserId: 'agent_7', allowDirectAIAssign: true },
  });
  assert.equal(explicitBypass.resultType, 'applied');
  assert.equal(explicitBypass.state.ownerType, 'agent');

  const aiResumeHarness = createHarness({
    modeAtCreation: 'ai_first',
    allowAIAtCreation: true,
    status: 'waiting_on_team',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'queued_for_human',
    humanFollowUpRequired: false,
    aiPaused: true,
    teamId: 'team_1',
    aiOwnerId: 'ai_agent_default',
    aiOwnerName: 'Adealo AI',
  });

  const aiResume = aiResumeHarness.apply({
    action: 'ai_resume',
    actorType: 'system',
    actorId: 'system',
    idempotencyKey: 'ai_resume_with_owner',
  });
  assert.equal(aiResume.resultType, 'applied');
  assert.equal(aiResume.state.ownerType, 'ai');
  assert.equal(aiResume.state.ownerId, 'ai_agent_default');
}

function run() {
  runDeterministicReplayCase();
  runModeReopenCases();
  runOwnershipAndNoopCases();
  console.log('lifecycle-transition self-test passed');
}

try {
  run();
} catch (error) {
  console.error('lifecycle-transition self-test failed');
  console.error(error);
  process.exit(1);
}

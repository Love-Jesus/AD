/* eslint-disable no-console */
const assert = require('assert');
const { getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getDatabase } = require('firebase-admin/database');

const requireEnv = (name) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name}. Run this with firebase emulators:exec.`);
  }
  return value;
};

const firestoreHost = requireEnv('FIRESTORE_EMULATOR_HOST');
const rtdbHost = requireEnv('FIREBASE_DATABASE_EMULATOR_HOST');
const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT || 'adealo-ce238';
process.env.GCLOUD_PROJECT = projectId;

if (!getApps().length) {
  initializeApp({
    projectId,
    databaseURL: `http://${rtdbHost}?ns=${projectId}`,
  });
}

const {
  processTransitionRequest,
  recoverStaleTransitionRequestsOnce,
  reconcileCapacityCountersOnce,
} = require('../lib/lifecycle-transitions.js');
const { canAiWriteReplyForSession } = require('../lib/adealo-assistant.js');

const db = getFirestore();
const rtdb = getDatabase();

const nowMs = () => Date.now();

const readRtdb = async (path) => {
  const snapshot = await rtdb.ref(path).once('value');
  return snapshot.val();
};

const writeRequest = async ({
  widgetId,
  sessionId,
  requestId,
  action,
  actorType,
  actorId,
  source,
  reason,
  idempotencyKey,
  payload = {},
}) => {
  const ref = rtdb.ref(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/${requestId}`);
  const body = {
    action,
    actorType,
    actorId: actorId || null,
    source: source || 'emulator-test',
    reason: reason || null,
    idempotencyKey: idempotencyKey || null,
    payload,
    createdAt: nowMs(),
    requestStatus: 'pending',
    resultType: null,
    processedAt: null,
    processedBy: null,
    errorCode: null,
    errorMessage: null,
    appliedTransitionId: null,
  };
  await ref.set(body);
  return body;
};

const consumeRequest = async ({ widgetId, sessionId, requestId }) => {
  const requestPath = `widget_sessions/${widgetId}/${sessionId}/transitionRequests/${requestId}`;
  const requestData = await readRtdb(requestPath);
  await processTransitionRequest({
    widgetId,
    sessionId,
    requestId,
    requestData,
  });
  return await readRtdb(requestPath);
};

const seedSession = async ({
  widgetId,
  sessionId,
  teamId,
  modeAtCreation = 'human',
  status = 'open',
  ownerType = 'queue',
  ownerId = null,
  handoverState = 'none',
  allowAIAtCreation = false,
  humanFollowUpRequired = false,
  aiPaused = false,
}) => {
  const timestamp = nowMs();
  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}`).set({
    createdAt: timestamp,
    teamId,
    modeAtCreation,
    status,
    ownerType,
    ownerId,
    handoverState,
    allowAIAtCreation,
    humanFollowUpRequired,
    routingSnapshot: {
      firstResponder: modeAtCreation,
      aiState: allowAIAtCreation ? 'on' : 'off',
      routingAllowsAI: allowAIAtCreation,
      availabilityDecision: 'unknown',
      evaluatedAt: timestamp,
    },
    ownershipUpdatedAt: timestamp,
    statusUpdatedAt: timestamp,
    aiPaused,
    transitionVersion: 1,
    assignmentPending: status === 'waiting_on_team',
    visitorUid: 'visitor-emulator',
  });
};

const seedTeamMember = async ({ agentId, teamId, activeChatCount = 0, maxConcurrentChats = 3 }) => {
  await db.collection('teamMembers').doc(agentId).set({
    teamId,
    status: 'online',
    isAvailable: activeChatCount < maxConcurrentChats,
    activeChatCount,
    maxConcurrentChats,
    currentChatSessionId: null,
    displayName: `Agent ${agentId}`,
    updatedAt: FieldValue.serverTimestamp(),
  });
};

const purgeIdempotency = async (widgetId, sessionId) => {
  const snapshot = await db.collection('session_transition_idempotency').get();
  const batch = db.batch();
  snapshot.docs.forEach((doc) => {
    const data = doc.data() || {};
    if (data.widgetId === widgetId && data.sessionId === sessionId) {
      batch.delete(doc.ref);
    }
  });
  if (!snapshot.empty) {
    await batch.commit();
  }
};

const cleanupScenario = async ({ widgetId, sessionId, agentIds = [] }) => {
  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}`).remove();
  await db.collection('session_transition_locks').doc(`${widgetId}_${sessionId}`).delete().catch(() => {});
  await purgeIdempotency(widgetId, sessionId);
  const deletions = agentIds.map((agentId) => db.collection('teamMembers').doc(agentId).delete().catch(() => {}));
  await Promise.all(deletions);
};

const runExpiredLeaseTakeoverFlow = async () => {
  const widgetId = `widget_it_expired_lease_${nowMs()}`;
  const sessionId = `session_expired_lease_${nowMs()}`;
  const teamId = 'team_it_expired_lease';
  const lockDocId = `${widgetId}_${sessionId}`;

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'open',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: false,
    aiPaused: false,
  });

  await db.collection('session_transition_locks').doc(lockDocId).set({
    leaseOwner: 'expired-worker',
    leaseAcquiredAt: nowMs() - 60_000,
    leaseExpiresAt: nowMs() - 5_000,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'expired_takeover',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_expired',
    source: 'integration.expired_lease',
    reason: 'expired_takeover',
    idempotencyKey: `expired_takeover:${widgetId}:${sessionId}`,
  });
  const outcome = await consumeRequest({ widgetId, sessionId, requestId: 'expired_takeover' });
  assert.equal(outcome.requestStatus, 'applied');
  assert.equal(outcome.resultType, 'applied');

  const finalState = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(finalState.status, 'waiting_on_customer');
  assert.equal(finalState.ownerType, 'queue');

  await cleanupScenario({ widgetId, sessionId });
};

const runStuckRequestRecoveryFlow = async () => {
  const widgetId = `widget_it_stale_${nowMs()}`;
  const sessionId = `session_stale_${nowMs()}`;
  const teamId = 'team_it_stale';

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'open',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: false,
    aiPaused: false,
  });

  const stalePendingCreatedAt = nowMs() - 10 * 60 * 1000;
  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'stale_pending',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_stale',
    source: 'integration.stale',
    reason: 'stale_pending',
    idempotencyKey: `stale_pending:${widgetId}:${sessionId}`,
  });
  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/stale_pending`).update({
    createdAt: stalePendingCreatedAt,
    requestStatus: 'pending',
  });

  const recovery1 = await recoverStaleTransitionRequestsOnce();
  assert.ok(recovery1.retriedRequests >= 1, 'Expected stale pending request to be retried');

  const pendingOutcome = await readRtdb(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/stale_pending`);
  assert.equal(pendingOutcome.requestStatus, 'applied');
  assert.equal(pendingOutcome.resultType, 'applied');

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'stale_processing',
    action: 'set_waiting_on_team',
    actorType: 'agent',
    actorId: 'agent_stale',
    source: 'integration.stale',
    reason: 'stale_processing',
    idempotencyKey: `stale_processing:${widgetId}:${sessionId}`,
  });
  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/stale_processing`).update({
    requestStatus: 'processing',
    processedBy: 'dead-worker',
    processingStartedAt: nowMs() - 10 * 60 * 1000,
  });

  const recovery2 = await recoverStaleTransitionRequestsOnce();
  assert.ok(recovery2.retriedRequests >= 1, 'Expected stale processing request to be retried');

  const processingOutcome = await readRtdb(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/stale_processing`);
  assert.equal(processingOutcome.requestStatus, 'applied');
  assert.equal(processingOutcome.resultType, 'applied');

  const finalState = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(finalState.status, 'waiting_on_team');

  await cleanupScenario({ widgetId, sessionId });
};

const runAssignAcceptResolveFlow = async () => {
  const widgetId = `widget_it_assign_${nowMs()}`;
  const sessionId = `session_assign_${nowMs()}`;
  const teamId = 'team_it_assign';
  const agentId = 'agent_it_1';

  await seedTeamMember({ agentId, teamId });
  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'waiting_on_team',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'queued_for_human',
    allowAIAtCreation: false,
    aiPaused: false,
  });
  const seededSession = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.ok(seededSession, 'Expected seeded session to exist before assign request processing.');

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'assign_request',
    action: 'assign_agent',
    actorType: 'system',
    actorId: 'emulator-test',
    source: 'integration.assign',
    reason: 'assign_flow',
    idempotencyKey: `assign:${widgetId}:${sessionId}`,
    payload: { assigneeUserId: agentId },
  });
  const assignOutcome = await consumeRequest({ widgetId, sessionId, requestId: 'assign_request' });
  assert.equal(assignOutcome.requestStatus, 'applied');
  assert.equal(assignOutcome.resultType, 'applied');

  const afterAssign = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterAssign.ownerType, 'agent');
  assert.equal(afterAssign.ownerId, agentId);
  assert.equal(afterAssign.status, 'waiting_on_team');

  const memberAfterAssign = await db.collection('teamMembers').doc(agentId).get();
  assert.equal((memberAfterAssign.data() || {}).activeChatCount, 1);

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'accept_request',
    action: 'accept_agent',
    actorType: 'agent',
    actorId: agentId,
    source: 'integration.accept',
    reason: 'accept_flow',
    idempotencyKey: `accept:${widgetId}:${sessionId}:${agentId}`,
    payload: { agentId },
  });
  const acceptOutcome = await consumeRequest({ widgetId, sessionId, requestId: 'accept_request' });
  assert.equal(acceptOutcome.requestStatus, 'applied');
  assert.equal(acceptOutcome.resultType, 'applied');

  const afterAccept = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterAccept.ownerType, 'agent');
  assert.equal(afterAccept.status, 'open');

  const memberAfterAccept = await db.collection('teamMembers').doc(agentId).get();
  assert.equal((memberAfterAccept.data() || {}).activeChatCount, 1);

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'resolve_request',
    action: 'resolve',
    actorType: 'agent',
    actorId: agentId,
    source: 'integration.resolve',
    reason: 'resolve_flow',
    idempotencyKey: `resolve:${widgetId}:${sessionId}:${agentId}`,
  });
  const resolveOutcome = await consumeRequest({ widgetId, sessionId, requestId: 'resolve_request' });
  assert.equal(resolveOutcome.requestStatus, 'applied');
  assert.equal(resolveOutcome.resultType, 'applied');

  const afterResolve = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterResolve.status, 'resolved');
  assert.equal(afterResolve.ownerType, 'none');

  const memberAfterResolve = await db.collection('teamMembers').doc(agentId).get();
  assert.equal((memberAfterResolve.data() || {}).activeChatCount, 0);

  await cleanupScenario({ widgetId, sessionId, agentIds: [agentId] });
};

const runReopenFlow = async () => {
  const widgetId = `widget_it_reopen_${nowMs()}`;
  const sessionId = `session_reopen_${nowMs()}`;
  const teamId = 'team_it_reopen';

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'ai_first',
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: true,
    aiPaused: true,
  });

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'reopen_request',
    action: 'reopen',
    actorType: 'system',
    actorId: 'emulator-test',
    source: 'integration.reopen',
    reason: 'reopen_flow',
    idempotencyKey: `reopen:${widgetId}:${sessionId}`,
  });
  const reopenOutcome = await consumeRequest({ widgetId, sessionId, requestId: 'reopen_request' });
  assert.equal(reopenOutcome.requestStatus, 'applied');
  assert.equal(reopenOutcome.resultType, 'applied');

  const afterReopen = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterReopen.status, 'open');
  assert.equal(afterReopen.ownerType, 'ai');

  await cleanupScenario({ widgetId, sessionId });
};

const runDuplicateAndDelayedRetryFlow = async () => {
  const widgetId = `widget_it_replay_${nowMs()}`;
  const sessionId = `session_replay_${nowMs()}`;
  const teamId = 'team_it_replay';

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'open',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: false,
    aiPaused: false,
  });

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'wait_request_1',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_it_2',
    source: 'integration.replay',
    reason: 'first_waiting_customer',
    idempotencyKey: `wait:${widgetId}:${sessionId}`,
  });
  const first = await consumeRequest({ widgetId, sessionId, requestId: 'wait_request_1' });
  assert.equal(first.requestStatus, 'applied');
  assert.equal(first.resultType, 'applied');
  const firstTransitionId = first.appliedTransitionId;
  assert.ok(firstTransitionId);

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'wait_request_2',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_it_2',
    source: 'integration.replay',
    reason: 'duplicate_waiting_customer',
    idempotencyKey: `wait:${widgetId}:${sessionId}`,
  });
  const duplicate = await consumeRequest({ widgetId, sessionId, requestId: 'wait_request_2' });
  assert.equal(duplicate.requestStatus, 'applied');
  assert.equal(duplicate.resultType, 'duplicate');
  assert.equal(duplicate.appliedTransitionId, firstTransitionId);

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'resolve_request',
    action: 'resolve',
    actorType: 'agent',
    actorId: 'agent_it_2',
    source: 'integration.replay',
    reason: 'resolve_before_delayed_retry',
    idempotencyKey: `resolve:${widgetId}:${sessionId}`,
  });
  const resolved = await consumeRequest({ widgetId, sessionId, requestId: 'resolve_request' });
  assert.equal(resolved.requestStatus, 'applied');
  assert.equal(resolved.resultType, 'applied');

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'delayed_retry',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_it_2',
    source: 'integration.replay',
    reason: 'delayed_retry',
    idempotencyKey: `wait_delayed:${widgetId}:${sessionId}`,
  });
  const delayed = await consumeRequest({ widgetId, sessionId, requestId: 'delayed_retry' });
  assert.equal(delayed.requestStatus, 'rejected');
  assert.equal(delayed.resultType, 'rejected');
  assert.equal(delayed.errorCode, 'resolved_session');

  const finalState = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(finalState.status, 'resolved');
  assert.equal(finalState.ownerType, 'none');

  await cleanupScenario({ widgetId, sessionId });
};

const runLeaseContentionFlow = async () => {
  const widgetId = `widget_it_lease_${nowMs()}`;
  const sessionId = `session_lease_${nowMs()}`;
  const teamId = 'team_it_lease';
  const lockDocId = `${widgetId}_${sessionId}`;

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'waiting_on_team',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'queued_for_human',
    allowAIAtCreation: false,
    aiPaused: false,
  });

  await db.collection('session_transition_locks').doc(lockDocId).set({
    leaseOwner: 'other-worker',
    leaseAcquiredAt: nowMs(),
    leaseExpiresAt: nowMs() + 60_000,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'lease_blocked',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_it_3',
    source: 'integration.lease',
    reason: 'lease_contention',
    idempotencyKey: `lease:${widgetId}:${sessionId}`,
  });
  const blocked = await consumeRequest({ widgetId, sessionId, requestId: 'lease_blocked' });
  assert.equal(blocked.requestStatus, 'pending');
  assert.equal(blocked.resultType, null);
  assert.equal(blocked.errorCode, 'lease_unavailable');

  const stateAfterBlocked = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(stateAfterBlocked.status, 'waiting_on_team');
  assert.equal(stateAfterBlocked.ownerType, 'queue');

  await cleanupScenario({ widgetId, sessionId });
};

const runLifecycleKillSwitchFlow = async () => {
  const widgetId = `widget_it_kill_switch_${nowMs()}`;
  const sessionId = `session_kill_switch_${nowMs()}`;
  const teamId = 'team_it_kill_switch';

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'open',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: false,
    aiPaused: false,
  });

  await db.collection('ops_controls').doc('lifecycle').set({
    disableTransitionProcessing: true,
    disableReason: 'integration_kill_switch_test',
    updatedAt: FieldValue.serverTimestamp(),
  });
  await new Promise((resolve) => setTimeout(resolve, 11_000));

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'kill_switch_blocked',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_kill_switch',
    source: 'integration.kill_switch',
    reason: 'kill_switch_blocked',
    idempotencyKey: `kill_switch_blocked:${widgetId}:${sessionId}`,
  });

  const blocked = await consumeRequest({ widgetId, sessionId, requestId: 'kill_switch_blocked' });
  assert.equal(blocked.requestStatus, 'rejected');
  assert.equal(blocked.resultType, 'rejected');
  assert.equal(blocked.errorCode, 'lifecycle_processing_disabled');

  const blockedState = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(blockedState.status, 'open');
  assert.equal(blockedState.ownerType, 'queue');

  await db.collection('ops_controls').doc('lifecycle').set({
    disableTransitionProcessing: false,
    disableReason: null,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  // lifecycle controls are cached for 10s in the worker.
  await new Promise((resolve) => setTimeout(resolve, 11_000));

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'kill_switch_resumed',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_kill_switch',
    source: 'integration.kill_switch',
    reason: 'kill_switch_resumed',
    idempotencyKey: `kill_switch_resumed:${widgetId}:${sessionId}`,
  });

  const resumed = await consumeRequest({ widgetId, sessionId, requestId: 'kill_switch_resumed' });
  assert.equal(resumed.requestStatus, 'applied');
  assert.equal(resumed.resultType, 'applied');

  const resumedState = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(resumedState.status, 'waiting_on_customer');

  await cleanupScenario({ widgetId, sessionId });
  await db.collection('ops_controls').doc('lifecycle').delete().catch(() => {});
};

const runCrossStorePartialFailureFlow = async () => {
  const widgetId = `widget_it_cross_store_${nowMs()}`;
  const sessionId = `session_cross_store_${nowMs()}`;
  const teamId = 'team_it_cross_store';
  const lockDocId = `${widgetId}_${sessionId}`;

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'open',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: false,
    aiPaused: false,
  });

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'cross_store_processing',
    action: 'set_waiting_on_customer',
    actorType: 'agent',
    actorId: 'agent_cross_store',
    source: 'integration.cross_store',
    reason: 'processing_without_progress',
    idempotencyKey: `cross_store:${widgetId}:${sessionId}`,
  });

  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}/transitionRequests/cross_store_processing`).update({
    requestStatus: 'processing',
    processedBy: 'stale-worker',
    processingStartedAt: nowMs() - 10 * 60 * 1000,
  });

  await db.collection('session_transition_locks').doc(lockDocId).set({
    leaseOwner: 'other-worker',
    leaseAcquiredAt: nowMs(),
    leaseExpiresAt: nowMs() + 60_000,
    updatedAt: FieldValue.serverTimestamp(),
  });

  const skipped = await recoverStaleTransitionRequestsOnce();
  assert.ok(skipped.skippedActiveProcessing >= 1, 'Expected active lease to block stale retry');

  const stillProcessing = await readRtdb(
    `widget_sessions/${widgetId}/${sessionId}/transitionRequests/cross_store_processing`
  );
  assert.equal(stillProcessing.requestStatus, 'processing');

  await db.collection('session_transition_locks').doc(lockDocId).set(
    {
      leaseExpiresAt: nowMs() - 1_000,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  const recovered = await recoverStaleTransitionRequestsOnce();
  assert.ok(recovered.retriedRequests >= 1, 'Expected retry after lease expiry');

  const finalOutcome = await readRtdb(
    `widget_sessions/${widgetId}/${sessionId}/transitionRequests/cross_store_processing`
  );
  assert.equal(finalOutcome.requestStatus, 'applied');
  assert.equal(finalOutcome.resultType, 'applied');

  const finalState = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(finalState.status, 'waiting_on_customer');

  await cleanupScenario({ widgetId, sessionId });
};

const runAiHandoffChainFlow = async () => {
  const widgetId = `widget_it_handoff_${nowMs()}`;
  const sessionId = `session_handoff_${nowMs()}`;
  const teamId = 'team_it_handoff';
  const agentId = 'agent_it_handoff_1';

  await seedTeamMember({ agentId, teamId });
  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'ai_first',
    status: 'open',
    ownerType: 'ai',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: true,
    aiPaused: false,
  });

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'handoff_requested',
    action: 'request_human',
    actorType: 'ai',
    actorId: 'assistant',
    source: 'integration.handoff',
    reason: 'customer_requested_human',
    idempotencyKey: `handoff_request:${widgetId}:${sessionId}`,
  });
  const handoffRequested = await consumeRequest({ widgetId, sessionId, requestId: 'handoff_requested' });
  assert.equal(handoffRequested.requestStatus, 'applied');
  const afterRequested = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterRequested.ownerType, 'queue');
  assert.equal(afterRequested.status, 'waiting_on_team');
  assert.equal(afterRequested.handoverState, 'requested');

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'handoff_queued',
    action: 'queue_for_human',
    actorType: 'system',
    actorId: 'queue-manager',
    source: 'integration.handoff',
    reason: 'queue_for_team',
    idempotencyKey: `handoff_queue:${widgetId}:${sessionId}`,
  });
  const handoffQueued = await consumeRequest({ widgetId, sessionId, requestId: 'handoff_queued' });
  assert.equal(handoffQueued.requestStatus, 'applied');
  const afterQueued = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterQueued.ownerType, 'queue');
  assert.equal(afterQueued.handoverState, 'queued_for_human');

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'assign_agent',
    action: 'assign_agent',
    actorType: 'system',
    actorId: 'dispatcher',
    source: 'integration.handoff',
    reason: 'assign_after_handoff',
    idempotencyKey: `handoff_assign:${widgetId}:${sessionId}`,
    payload: { assigneeUserId: agentId },
  });
  const assigned = await consumeRequest({ widgetId, sessionId, requestId: 'assign_agent' });
  assert.equal(assigned.requestStatus, 'applied');
  const afterAssigned = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterAssigned.ownerType, 'agent');
  assert.equal(afterAssigned.ownerId, agentId);
  assert.equal(afterAssigned.handoverState, 'human_engaged');
  assert.equal(afterAssigned.aiPaused, true);

  await writeRequest({
    widgetId,
    sessionId,
    requestId: 'accept_agent',
    action: 'accept_agent',
    actorType: 'agent',
    actorId: agentId,
    source: 'integration.handoff',
    reason: 'agent_accept',
    idempotencyKey: `handoff_accept:${widgetId}:${sessionId}`,
    payload: { agentId },
  });
  const accepted = await consumeRequest({ widgetId, sessionId, requestId: 'accept_agent' });
  assert.equal(accepted.requestStatus, 'applied');

  const afterAccept = await readRtdb(`widget_sessions/${widgetId}/${sessionId}`);
  assert.equal(afterAccept.ownerType, 'agent');
  assert.equal(afterAccept.status, 'open');
  assert.equal(afterAccept.aiPaused, true);

  const aiWriteCheck = await canAiWriteReplyForSession({ widgetId, sessionId });
  assert.equal(aiWriteCheck.allowed, false);
  assert.equal(aiWriteCheck.reason, 'owner_agent');

  await cleanupScenario({ widgetId, sessionId, agentIds: [agentId] });
};

const runCapacityReconciliationFlow = async () => {
  const widgetId = `widget_it_capacity_${nowMs()}`;
  const sessionId = `session_capacity_${nowMs()}`;
  const teamId = 'team_it_capacity';
  const agentId = 'agent_it_capacity';

  await seedTeamMember({
    agentId,
    teamId,
    activeChatCount: 0,
    maxConcurrentChats: 2,
  });

  await seedSession({
    widgetId,
    sessionId,
    teamId,
    modeAtCreation: 'human',
    status: 'open',
    ownerType: 'agent',
    ownerId: agentId,
    handoverState: 'human_engaged',
    allowAIAtCreation: false,
    aiPaused: true,
  });

  const reconcile1 = await reconcileCapacityCountersOnce();
  assert.ok(reconcile1.repairedMembers >= 1, 'Expected capacity reconciliation to repair drift');

  const memberAfterRepair = await db.collection('teamMembers').doc(agentId).get();
  assert.equal((memberAfterRepair.data() || {}).activeChatCount, 1);
  assert.equal((memberAfterRepair.data() || {}).currentChatSessionId, sessionId);

  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}`).update({
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    aiPaused: true,
  });
  await db.collection('teamMembers').doc(agentId).set(
    {
      activeChatCount: 2,
      isAvailable: false,
      currentChatSessionId: sessionId,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  const reconcile2 = await reconcileCapacityCountersOnce();
  assert.ok(reconcile2.repairedMembers >= 1, 'Expected second reconciliation repair after status change');

  const memberAfterSecondRepair = await db.collection('teamMembers').doc(agentId).get();
  assert.equal((memberAfterSecondRepair.data() || {}).activeChatCount, 0);

  await cleanupScenario({ widgetId, sessionId, agentIds: [agentId] });
};

async function run() {
  console.log('Running lifecycle emulator integration tests');
  console.log(`FIRESTORE_EMULATOR_HOST=${firestoreHost}`);
  console.log(`FIREBASE_DATABASE_EMULATOR_HOST=${rtdbHost}`);
  console.log(`GCLOUD_PROJECT=${projectId}`);

  await runAssignAcceptResolveFlow();
  await runReopenFlow();
  await runDuplicateAndDelayedRetryFlow();
  await runLeaseContentionFlow();
  await runLifecycleKillSwitchFlow();
  await runExpiredLeaseTakeoverFlow();
  await runStuckRequestRecoveryFlow();
  await runCrossStorePartialFailureFlow();
  await runAiHandoffChainFlow();
  await runCapacityReconciliationFlow();

  console.log('lifecycle-emulator-integration passed');
}

run().catch((error) => {
  console.error('lifecycle-emulator-integration failed');
  console.error(error);
  process.exit(1);
});

/* eslint-disable no-console */
const { getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getDatabase } = require('firebase-admin/database');

const requireEnv = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var ${name}. Run with firebase emulators:exec.`);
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
  recoverStaleTransitionRequestsOnce,
  reconcileCapacityCountersOnce,
} = require('../lib/lifecycle-transitions.js');

const db = getFirestore();
const rtdb = getDatabase();
const nowMs = () => Date.now();

const readPositiveInt = (name, fallback) => {
  const raw = process.env[name];
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
};

const STALE_SESSIONS = readPositiveInt('STALE_SESSIONS', 1500);
const RECOVERY_RUNS = readPositiveInt('RECOVERY_RUNS', 10);
const RECONCILE_SESSIONS = readPositiveInt('RECONCILE_SESSIONS', 1500);
const RECONCILE_TEAM_MEMBERS = readPositiveInt('RECONCILE_TEAM_MEMBERS', 900);

async function seedStaleBacklog(widgetId) {
  const sessions = {};
  const createdAt = nowMs() - 20 * 60 * 1000;
  for (let i = 0; i < STALE_SESSIONS; i += 1) {
    const sessionId = `session_stress_${i}`;
    sessions[sessionId] = {
      createdAt,
      teamId: 'team_stress',
      modeAtCreation: 'human',
      status: 'open',
      ownerType: 'queue',
      ownerId: null,
      handoverState: 'none',
      allowAIAtCreation: false,
      humanFollowUpRequired: false,
      routingSnapshot: {
        firstResponder: 'human',
        aiState: 'off',
        routingAllowsAI: false,
        availabilityDecision: 'unknown',
        evaluatedAt: createdAt,
      },
      ownershipUpdatedAt: createdAt,
      statusUpdatedAt: createdAt,
      aiPaused: false,
      visitorUid: `visitor_${i}`,
      transitionRequests: {
        [`req_${i}`]: {
          action: 'set_waiting_on_customer',
          actorType: 'agent',
          actorId: `agent_${i % 20}`,
          source: 'stress.stale',
          reason: 'stress_backlog',
          idempotencyKey: `stress:${widgetId}:${sessionId}`,
          payload: {},
          createdAt,
          requestStatus: 'pending',
          resultType: null,
          processedAt: null,
          processedBy: null,
          errorCode: null,
          errorMessage: null,
          appliedTransitionId: null,
        },
      },
    };
  }

  await rtdb.ref(`widget_sessions/${widgetId}`).set(sessions);
}

async function countStalePending(widgetId) {
  const snap = await rtdb.ref(`widget_sessions/${widgetId}`).once('value');
  const root = snap.val() || {};
  let pending = 0;
  for (const session of Object.values(root)) {
    const reqs = (session && session.transitionRequests) || {};
    for (const req of Object.values(reqs)) {
      const status = String((req && req.requestStatus) || '').toLowerCase();
      if (status === 'pending' || status === 'processing') pending += 1;
    }
  }
  return pending;
}

async function seedReconcileBacklog(widgetId) {
  const batch = db.batch();
  for (let i = 0; i < RECONCILE_TEAM_MEMBERS; i += 1) {
    const id = `stress_agent_${String(i).padStart(4, '0')}`;
    batch.set(db.collection('teamMembers').doc(id), {
      teamId: 'team_stress_capacity',
      status: 'online',
      isAvailable: true,
      activeChatCount: 0,
      maxConcurrentChats: 3,
      currentChatSessionId: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();

  const sessions = {};
  const ts = nowMs();
  for (let i = 0; i < RECONCILE_SESSIONS; i += 1) {
    const sessionId = `session_capacity_${i}`;
    const agentIdx = i % RECONCILE_TEAM_MEMBERS;
    const ownerId = `stress_agent_${String(agentIdx).padStart(4, '0')}`;
    sessions[sessionId] = {
      createdAt: ts,
      teamId: 'team_stress_capacity',
      modeAtCreation: 'human',
      status: 'open',
      ownerType: 'agent',
      ownerId,
      handoverState: 'human_engaged',
      allowAIAtCreation: false,
      humanFollowUpRequired: false,
      routingSnapshot: {
        firstResponder: 'human',
        aiState: 'off',
        routingAllowsAI: false,
        availabilityDecision: 'unknown',
        evaluatedAt: ts,
      },
      ownershipUpdatedAt: ts,
      statusUpdatedAt: ts,
      aiPaused: true,
      visitorUid: `visitor_capacity_${i}`,
    };
  }
  await rtdb.ref(`widget_sessions/${widgetId}`).set(sessions);
}

async function runStaleStress() {
  const widgetId = `widget_stress_stale_${nowMs()}`;
  await seedStaleBacklog(widgetId);

  const perRun = [];
  for (let i = 0; i < RECOVERY_RUNS; i += 1) {
    const start = nowMs();
    const summary = await recoverStaleTransitionRequestsOnce();
    const elapsedMs = nowMs() - start;
    const pendingLeft = await countStalePending(widgetId);
    perRun.push({ run: i + 1, elapsedMs, pendingLeft, ...summary });
    if (pendingLeft === 0) break;
  }

  const initialBacklog = STALE_SESSIONS;
  const finalPending = perRun[perRun.length - 1]?.pendingLeft ?? initialBacklog;
  const totalRetried = perRun.reduce((acc, row) => acc + row.retriedRequests, 0);
  return {
    widgetId,
    initialBacklog,
    finalPending,
    totalRetried,
    runs: perRun,
  };
}

async function runReconcileStress() {
  const widgetId = `widget_stress_capacity_${nowMs()}`;
  await seedReconcileBacklog(widgetId);

  const run1Start = nowMs();
  const run1 = await reconcileCapacityCountersOnce();
  const run1ElapsedMs = nowMs() - run1Start;
  const run2Start = nowMs();
  const run2 = await reconcileCapacityCountersOnce();
  const run2ElapsedMs = nowMs() - run2Start;

  const expectedByAgent = new Map();
  for (let i = 0; i < RECONCILE_SESSIONS; i += 1) {
    const agentIdx = i % RECONCILE_TEAM_MEMBERS;
    const ownerId = `stress_agent_${String(agentIdx).padStart(4, '0')}`;
    expectedByAgent.set(ownerId, (expectedByAgent.get(ownerId) || 0) + 1);
  }

  const membersSnap = await db
    .collection('teamMembers')
    .where('teamId', '==', 'team_stress_capacity')
    .get();
  const seenMembers = new Set();
  const mismatchedMembers = [];

  for (const doc of membersSnap.docs) {
    const data = doc.data() || {};
    const expectedCount = expectedByAgent.get(doc.id) || 0;
    const actualCount = Number(data.activeChatCount || 0);
    const maxConcurrent = Number(data.maxConcurrentChats || 3);
    const expectedAvailable = expectedCount < maxConcurrent;
    const actualAvailable = Boolean(data.isAvailable);
    seenMembers.add(doc.id);

    if (actualCount !== expectedCount || actualAvailable !== expectedAvailable) {
      mismatchedMembers.push({
        agentId: doc.id,
        expectedCount,
        actualCount,
        expectedAvailable,
        actualAvailable,
      });
    }
  }

  const missingMembers = [];
  for (const agentId of expectedByAgent.keys()) {
    if (!seenMembers.has(agentId)) {
      missingMembers.push(agentId);
    }
  }

  const sessionsSnap = await rtdb.ref(`widget_sessions/${widgetId}`).once('value');
  const allSessions = sessionsSnap.val() || {};
  let orphanedAgentOwnedSessions = 0;
  for (const session of Object.values(allSessions)) {
    const ownerType = String((session && session.ownerType) || '').toLowerCase();
    const ownerId = String((session && session.ownerId) || '');
    if (ownerType !== 'agent') continue;
    if (!ownerId || !seenMembers.has(ownerId)) {
      orphanedAgentOwnedSessions += 1;
    }
  }

  return {
    widgetId,
    config: {
      RECONCILE_SESSIONS,
      RECONCILE_TEAM_MEMBERS,
    },
    run1,
    run1ElapsedMs,
    run2,
    run2ElapsedMs,
    expectedAgentOwners: expectedByAgent.size,
    seenMembers: seenMembers.size,
    mismatchedMembers: mismatchedMembers.length,
    mismatchedMembersSample: mismatchedMembers.slice(0, 10),
    missingMembers: missingMembers.length,
    missingMembersSample: missingMembers.slice(0, 10),
    orphanedAgentOwnedSessions,
  };
}

async function run() {
  console.log('Running lifecycle backlog stress tests');
  console.log(`FIRESTORE_EMULATOR_HOST=${firestoreHost}`);
  console.log(`FIREBASE_DATABASE_EMULATOR_HOST=${rtdbHost}`);
  console.log(`GCLOUD_PROJECT=${projectId}`);
  console.log(`CONFIG STALE_SESSIONS=${STALE_SESSIONS} RECOVERY_RUNS=${RECOVERY_RUNS} RECONCILE_SESSIONS=${RECONCILE_SESSIONS} RECONCILE_TEAM_MEMBERS=${RECONCILE_TEAM_MEMBERS}`);

  const stale = await runStaleStress();
  const reconcile = await runReconcileStress();

  console.log(JSON.stringify({ stale, reconcile }, null, 2));
}

run().catch((error) => {
  console.error('lifecycle-backlog-stress failed');
  console.error(error);
  process.exit(1);
});

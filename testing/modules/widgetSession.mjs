import { ref, set } from 'firebase/database';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';
import { createClientApp, signInAnon } from '../utils/firebaseClient.mjs';
import { sleep } from '../utils/http.mjs';

const waitFor = async (fn, { timeoutMs = 20000, intervalMs = 500 } = {}) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await sleep(intervalMs);
  }
  return null;
};

const createSession = async ({ widgetId, teamId, visitor }) => {
  const sessionId = `session_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const path = `widget_sessions/${widgetId}/${sessionId}`;
  const sessionRef = ref(visitor.client.rtdb, path);

  await set(sessionRef, {
    createdAt: { '.sv': 'timestamp' },
    teamId,
    status: 'active',
    visitorUid: visitor.uid,
    visitor: {
      firstSeen: { '.sv': 'timestamp' },
      url: 'https://example.com',
      referrer: '',
      userAgent: 'certifier'
    }
  });

  return { sessionId, path };
};

export const run = async (context) => {
  const { firestore, rtdb } = getAdminServices();
  const checks = [];

  const visitorA = context.sessions.visitor;
  const visitorBClient = createClientApp(`visitor-b-${Date.now()}`);
  const visitorB = await signInAnon(visitorBClient);
  const visitorBSession = { ...visitorB, client: visitorBClient };

  const widgetA = context.widgets.widgetA;
  const widgetB = context.widgets.widgetB;

  const sessionA = await createSession({ widgetId: widgetA.widgetId, teamId: widgetA.teamId, visitor: visitorA });
  const sessionB = await createSession({ widgetId: widgetB.widgetId, teamId: widgetB.teamId, visitor: visitorBSession });
  context.created.rtdbPaths.push(sessionA.path, sessionB.path);

  const tokenA = await waitFor(async () => {
    const snap = await rtdb.ref(sessionA.path).get();
    return snap.exists() && snap.val()?.sessionToken ? snap.val().sessionToken : null;
  });

  const tokenB = await waitFor(async () => {
    const snap = await rtdb.ref(sessionB.path).get();
    return snap.exists() && snap.val()?.sessionToken ? snap.val().sessionToken : null;
  });

  const ownerA = await waitFor(async () => {
    const doc = await firestore.collection('widgetSessionOwners').doc(`${widgetA.widgetId}_${sessionA.sessionId}`).get();
    return doc.exists ? doc.data() : null;
  });

  checks.push({ name: 'sessionToken A generated', ok: Boolean(tokenA), details: sessionA.sessionId });
  checks.push({ name: 'sessionToken B generated', ok: Boolean(tokenB), details: sessionB.sessionId });
  checks.push({ name: 'widgetSessionOwner A', ok: Boolean(ownerA), details: ownerA?.visitorUid || 'missing' });

  context.sessions.widgetA = { ...sessionA, widgetId: widgetA.widgetId, teamId: widgetA.teamId, token: tokenA, visitor: visitorA };
  context.sessions.widgetB = { ...sessionB, widgetId: widgetB.widgetId, teamId: widgetB.teamId, token: tokenB, visitor: visitorBSession };

  return { name: 'widgetSession', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

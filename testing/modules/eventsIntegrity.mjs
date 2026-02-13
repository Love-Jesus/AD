import { httpRequest, sleep } from '../utils/http.mjs';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';

const rtdbUrl = (base, path) => `${base.replace(/\/$/, '')}/${path}.json`;

const waitForEvent = async ({ firestore, teamId, eventId, timeoutMs = 20000 }) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const doc = await firestore
      .collection('teams')
      .doc(teamId)
      .collection('conversation_events')
      .doc(eventId)
      .get();
    if (doc.exists) return 1;
    await sleep(500);
  }
  return 0;
};

export const run = async (context) => {
  const { firestore } = getAdminServices();
  const checks = [];

  const sessionA = context.sessions.widgetA;
  const base = context.env.databaseURL;

  const messageId = `cert-msg-${Date.now()}`;
  const messagePath = `widget_sessions/${sessionA.widgetId}/${sessionA.sessionId}/messages/${messageId}`;

  const messagePayload = {
    text: 'certifier idempotency test',
    timestampClient: Date.now(),
    timestamp: { '.sv': 'timestamp' },
    isUser: true,
    sender: 'visitor',
    visitorUid: sessionA.visitor.uid
  };

  // create message
  const createRes = await httpRequest({
    method: 'PUT',
    url: rtdbUrl(base, messagePath) + `?auth=${sessionA.visitor.idToken}`,
    json: true,
    body: messagePayload
  });
  checks.push({ name: 'message create (RTDB)', ok: createRes.status === 200, details: `status ${createRes.status}` });

  const eventId = `message.created:${sessionA.sessionId}:${messageId}`;
  const firstCount = await waitForEvent({ firestore, teamId: sessionA.teamId, eventId });
  checks.push({ name: 'conversation_event created', ok: firstCount === 1, details: `count ${firstCount}` });

  // update same message to ensure no duplicate event
  const updateRes = await httpRequest({
    method: 'PATCH',
    url: rtdbUrl(base, messagePath) + `?auth=${sessionA.visitor.idToken}`,
    json: true,
    body: { text: 'updated text' }
  });
  checks.push({ name: 'message update (RTDB)', ok: updateRes.status === 200, details: `status ${updateRes.status}` });

  const secondCount = await waitForEvent({ firestore, teamId: sessionA.teamId, eventId });
  checks.push({ name: 'event idempotency (no duplicates)', ok: secondCount === 1, details: `count ${secondCount}` });

  return { name: 'eventsIntegrity', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

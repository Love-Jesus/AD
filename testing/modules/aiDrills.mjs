import { httpRequest, sleep } from '../utils/http.mjs';

const rtdbUrl = (base, path) => `${base.replace(/\/$/, '')}/${path}.json`;

export const run = async (context) => {
  const checks = [];
  const base = context.env.databaseURL;
  const sessionA = context.sessions.widgetA;

  const messageId = `ai-test-${Date.now()}`;
  const messagePath = `widget_sessions/${sessionA.widgetId}/${sessionA.sessionId}/messages/${messageId}`;
  const payload = {
    text: 'ai drill test',
    timestampClient: Date.now(),
    timestamp: { '.sv': 'timestamp' },
    isUser: true,
    sender: 'visitor',
    visitorUid: sessionA.visitor.uid
  };

  const createRes = await httpRequest({
    method: 'PUT',
    url: rtdbUrl(base, messagePath) + `?auth=${sessionA.visitor.idToken}`,
    json: true,
    body: payload
  });
  checks.push({ name: 'aiDrill message create', ok: createRes.status === 200, details: `status ${createRes.status}` });

  await sleep(8000);
  const messagesRes = await httpRequest({
    method: 'GET',
    url: rtdbUrl(base, `widget_sessions/${sessionA.widgetId}/${sessionA.sessionId}/messages`) + `?auth=${sessionA.visitor.idToken}`
  });

  let hasAiMessage = false;
  if (messagesRes.status === 200 && messagesRes.json) {
    const messages = messagesRes.json;
    hasAiMessage = Object.values(messages).some((msg) => msg && msg.sender === 'ai_agent');
  }
  checks.push({ name: 'aiState off should not respond', ok: !hasAiMessage, details: hasAiMessage ? 'AI response found' : 'no AI response' });

  return { name: 'aiDrills', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

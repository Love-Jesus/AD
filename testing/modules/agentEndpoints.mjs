import crypto from 'node:crypto';
import { httpRequest } from '../utils/http.mjs';

const sign = ({ secret, timestamp, method, path, body }) => {
  const payload = `${timestamp}.${method}.${path}.${body}`;
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
};

const isAuthRejected = (status) => status === 401 || status === 403;

export const run = async (context) => {
  const checks = [];
  const base = context.env.agentBaseUrl.replace(/\/$/, '');
  const apiSecret = context.env.apiSecret;

  const payload = {
    widget_id: context.sessions.widgetA.widgetId,
    session_id: context.sessions.widgetA.sessionId,
    message_id: `cert-${Date.now()}`,
    message: 'hello',
    user_id: context.sessions.widgetA.visitor.uid,
    conversation_id: `${context.sessions.widgetA.widgetId}_${context.sessions.widgetA.sessionId}`
  };
  const rawBody = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = sign({ secret: apiSecret, timestamp, method: 'POST', path: '/process-message', body: rawBody });

  const noSig = await httpRequest({
    method: 'POST',
    url: `${base}/process-message`,
    json: true,
    body: payload
  });
  checks.push({ name: 'agent /process-message requires hmac', ok: isAuthRejected(noSig.status), details: `status ${noSig.status} ${noSig.text ? noSig.text.slice(0, 200) : ''}`.trim() });

  const badSig = await httpRequest({
    method: 'POST',
    url: `${base}/process-message`,
    headers: { 'x-timestamp': String(timestamp), 'x-hmac-signature': 'bad' },
    json: true,
    body: payload
  });
  checks.push({ name: 'agent /process-message rejects bad hmac', ok: isAuthRejected(badSig.status), details: `status ${badSig.status} ${badSig.text ? badSig.text.slice(0, 200) : ''}`.trim() });

  const okSig = await httpRequest({
    method: 'POST',
    url: `${base}/process-message`,
    headers: { 'x-timestamp': String(timestamp), 'x-hmac-signature': signature },
    json: true,
    body: payload
  });
  checks.push({ name: 'agent /process-message accepts good hmac', ok: !isAuthRejected(okSig.status), details: `status ${okSig.status} ${okSig.text ? okSig.text.slice(0, 200) : ''}`.trim() });

  // realtime webrtc
  const sdpBody = 'v=0\n';
  const ts2 = Math.floor(Date.now() / 1000);
  const sig2 = sign({ secret: apiSecret, timestamp: ts2, method: 'POST', path: '/api/realtime/webrtc', body: sdpBody });

  const noSig2 = await httpRequest({
    method: 'POST',
    url: `${base}/api/realtime/webrtc`,
    headers: { 'Content-Type': 'application/sdp' },
    body: sdpBody
  });
  checks.push({ name: 'agent /api/realtime/webrtc requires hmac', ok: isAuthRejected(noSig2.status), details: `status ${noSig2.status} ${noSig2.text ? noSig2.text.slice(0, 200) : ''}`.trim() });

  const badSig2 = await httpRequest({
    method: 'POST',
    url: `${base}/api/realtime/webrtc`,
    headers: { 'Content-Type': 'application/sdp', 'x-timestamp': String(ts2), 'x-hmac-signature': 'bad' },
    body: sdpBody
  });
  checks.push({ name: 'agent /api/realtime/webrtc rejects bad hmac', ok: isAuthRejected(badSig2.status), details: `status ${badSig2.status} ${badSig2.text ? badSig2.text.slice(0, 200) : ''}`.trim() });

  const okSig2 = await httpRequest({
    method: 'POST',
    url: `${base}/api/realtime/webrtc`,
    headers: { 'Content-Type': 'application/sdp', 'x-timestamp': String(ts2), 'x-hmac-signature': sig2 },
    body: sdpBody
  });
  checks.push({ name: 'agent /api/realtime/webrtc accepts good hmac', ok: !isAuthRejected(okSig2.status), details: `status ${okSig2.status} ${okSig2.text ? okSig2.text.slice(0, 200) : ''}`.trim() });

  return { name: 'agentEndpoints', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

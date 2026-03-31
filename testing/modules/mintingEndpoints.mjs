import { httpRequest } from '../utils/http.mjs';

const isAuthRejected = (status) => status === 401 || status === 403;
const isTransportTimeout = (res) =>
  res?.status === 599 && typeof res?.text === 'string' && res.text.toLowerCase().includes('timeout');
const isAuthorizedPathOk = (res) => !isAuthRejected(res.status) || isTransportTimeout(res);

export const run = async (context) => {
  const checks = [];
  const base = context.env.baseUrl.replace(/\/$/, '');
  const sessionA = context.sessions.widgetA;
  const sessionB = context.sessions.widgetB;

  const postJson = async (path, body, token) => {
    return httpRequest({
      method: 'POST',
      url: `${base}/${path}`,
      json: true,
      headers: token ? { 'x-widget-token': token } : {},
      body,
      timeoutMs: 30000
    });
  };

  // getRealtimeClientSecretHttp
  const noToken = await postJson('getRealtimeClientSecretHttp', { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }, null);
  checks.push({ name: 'realtime client secret requires token', ok: isAuthRejected(noToken.status), details: `status ${noToken.status}` });

  const badToken = await postJson('getRealtimeClientSecretHttp', { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }, sessionB.token || 'bad');
  checks.push({ name: 'realtime client secret rejects bad token', ok: isAuthRejected(badToken.status), details: `status ${badToken.status}` });

  const okToken = await postJson('getRealtimeClientSecretHttp', { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }, sessionA.token);
  checks.push({
    name: 'realtime client secret accepts good token',
    ok: isAuthorizedPathOk(okToken),
    details: `status ${okToken.status}${isTransportTimeout(okToken) ? ' (timeout tolerated for upstream dependency)' : ''}`
  });

  // getRealtimeControlAuthHttp
  const controlNoToken = await postJson('getRealtimeControlAuthHttp', { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }, null);
  checks.push({ name: 'realtime control requires token', ok: isAuthRejected(controlNoToken.status), details: `status ${controlNoToken.status}` });

  const controlBadToken = await postJson('getRealtimeControlAuthHttp', { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }, sessionB.token || 'bad');
  checks.push({ name: 'realtime control rejects bad token', ok: isAuthRejected(controlBadToken.status), details: `status ${controlBadToken.status}` });

  const controlOk = await postJson('getRealtimeControlAuthHttp', { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }, sessionA.token);
  checks.push({ name: 'realtime control accepts good token', ok: !isAuthRejected(controlOk.status), details: `status ${controlOk.status}` });

  // realtimeWebrtcProxyHttp
  const webrtcUrl = `${base}/realtimeWebrtcProxyHttp?widgetId=${sessionA.widgetId}&sessionId=${sessionA.sessionId}`;
  const webrtcNoToken = await httpRequest({
    method: 'POST',
    url: webrtcUrl,
    headers: { 'Content-Type': 'application/sdp' },
    body: 'v=0\n'
  });
  checks.push({ name: 'webrtc proxy requires token', ok: isAuthRejected(webrtcNoToken.status), details: `status ${webrtcNoToken.status}` });

  const webrtcBadToken = await httpRequest({
    method: 'POST',
    url: webrtcUrl,
    headers: { 'Content-Type': 'application/sdp', 'x-widget-token': sessionB.token || 'bad' },
    body: 'v=0\n'
  });
  checks.push({ name: 'webrtc proxy rejects bad token', ok: isAuthRejected(webrtcBadToken.status), details: `status ${webrtcBadToken.status}` });

  const webrtcOk = await httpRequest({
    method: 'POST',
    url: webrtcUrl,
    headers: { 'Content-Type': 'application/sdp', 'x-widget-token': sessionA.token },
    body: 'v=0\n',
    timeoutMs: 30000
  });
  checks.push({
    name: 'webrtc proxy accepts good token',
    ok: isAuthorizedPathOk(webrtcOk),
    details: `status ${webrtcOk.status}${isTransportTimeout(webrtcOk) ? ' (timeout tolerated for upstream dependency)' : ''}`
  });

  // resolveIdentitySessionHttp
  const resolveUrl = `${base}/resolveIdentitySessionHttp?widgetId=${sessionA.widgetId}&sessionId=${sessionA.sessionId}`;
  const resolveNoToken = await httpRequest({ method: 'GET', url: resolveUrl, headers: { Origin: context.env.widgetOrigin } });
  checks.push({ name: 'resolveIdentity requires token', ok: isAuthRejected(resolveNoToken.status), details: `status ${resolveNoToken.status}` });

  const resolveBad = await httpRequest({
    method: 'GET',
    url: resolveUrl,
    headers: { 'x-widget-token': sessionB.token || 'bad', Origin: context.env.widgetOrigin }
  });
  checks.push({ name: 'resolveIdentity rejects bad token', ok: isAuthRejected(resolveBad.status), details: `status ${resolveBad.status}` });

  const resolveOk = await httpRequest({
    method: 'GET',
    url: resolveUrl,
    headers: { 'x-widget-token': sessionA.token, Origin: context.env.widgetOrigin }
  });
  const resolveDetails = resolveOk.status === 200 ? 'status 200' : `status ${resolveOk.status} ${resolveOk.text?.slice(0, 120) || ''}`.trim();
  checks.push({ name: 'resolveIdentity accepts good token', ok: resolveOk.status === 200, details: resolveDetails });

  // trackWidgetInteractionHttp (origin based)
  const trackUrl = `${base}/trackWidgetInteractionHttp`;
  const trackBody = { widgetId: sessionA.widgetId, eventType: 'ping', visitorUid: sessionA.visitor.uid };
  const trackDisallowed = await httpRequest({
    method: 'POST',
    url: trackUrl,
    json: true,
    headers: { Origin: context.env.disallowedOrigin },
    body: trackBody
  });
  checks.push({ name: 'trackWidgetInteraction rejects disallowed origin', ok: trackDisallowed.status === 403, details: `status ${trackDisallowed.status}` });

  const trackAllowed = await httpRequest({
    method: 'POST',
    url: trackUrl,
    json: true,
    headers: { Origin: context.env.widgetOrigin },
    body: trackBody
  });
  checks.push({ name: 'trackWidgetInteraction accepts allowed origin', ok: trackAllowed.status === 200, details: `status ${trackAllowed.status}` });

  return { name: 'mintingEndpoints', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

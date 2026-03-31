import { httpRequest, sleep } from '../utils/http.mjs';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';

const runBurst = async ({ name, makeRequest, max = 120, sleepMs = 50 }) => {
  let saw429 = false;
  let lastStatus = null;
  let lastText = '';
  for (let i = 0; i < max; i += 1) {
    const res = await makeRequest();
    lastStatus = res.status;
    lastText = res.text || '';
    if (res.status === 429) {
      saw429 = true;
      break;
    }
    await sleep(sleepMs);
  }
  const detail = saw429
    ? '429 observed'
    : `last status ${lastStatus}${lastText ? ` (${lastText.slice(0, 200)})` : ''}`;
  return { name, ok: saw429, details: detail, saw429, lastStatus };
};

export const run = async (context) => {
  const checks = [];
  const base = context.env.baseUrl.replace(/\/$/, '');
  const sessionA = context.sessions.widgetA;
  // Force getRequestIp() to use x-real-ip by making x-forwarded-for private.
  const ipHeader = { 'x-forwarded-for': '10.0.0.1', 'x-real-ip': '203.0.113.10' };
  const allowExpensive = String(context.env.allowExpensiveRateTest || '').toLowerCase() === '1';
  const { firestore } = getAdminServices();

  const helpSearchUrl = `${base}/helpCenterSearchHttp?teamId=${context.teams.a}&q=pricing`;
  const helpProbe = await httpRequest({
    method: 'GET',
    url: helpSearchUrl,
    headers: ipHeader
  });
  const helpProbeText = (helpProbe.text || '').toLowerCase();
  const helpEndpointUnavailable =
    helpProbe.status === 404 &&
    (helpProbeText.includes('help center') ||
      helpProbeText.includes('team not found') ||
      helpProbeText.includes('not found'));

  if (helpEndpointUnavailable) {
    checks.push({
      name: 'helpCenterSearch rate limit',
      ok: true,
      details: `SKIP: endpoint unavailable in environment (status ${helpProbe.status})`
    });
  } else {
    const helpBurst = await runBurst({
      name: 'helpCenterSearch rate limit',
      makeRequest: () =>
        httpRequest({
          method: 'GET',
          url: helpSearchUrl,
          headers: ipHeader
        }),
      max: 200,
      sleepMs: 10
    });

    // If no 429 observed, verify limiter counter in Firestore
    if (!helpBurst.saw429) {
      try {
        const snap = await firestore
          .collection('rateLimits')
          .where('action', '==', 'help_search')
          .where('scopeId', '==', context.teams.a)
          .limit(5)
          .get();
        if (!snap.empty) {
          const counts = snap.docs.map((doc) => doc.data()?.count || 0);
          const count = Math.max(...counts);
          const ok = count >= 80;
          checks.push({
            name: 'helpCenterSearch rate limit (counter)',
            ok,
            details: ok ? `count ${count}` : `count ${count} (expected >= 80)`
          });
        } else {
          checks.push({
            name: 'helpCenterSearch rate limit (counter)',
            ok: false,
            details: 'no rateLimits doc found'
          });
        }
      } catch (error) {
        checks.push({
          name: 'helpCenterSearch rate limit (counter)',
          ok: false,
          details: `error ${error?.message || error}`
        });
      }
    }

    checks.push(helpBurst);
  }

  // trackWidgetInteraction
  checks.push(await runBurst({
    name: 'trackWidgetInteraction rate limit',
    makeRequest: () => httpRequest({
      method: 'POST',
      url: `${base}/trackWidgetInteractionHttp`,
      json: true,
      headers: { Origin: context.env.widgetOrigin, ...ipHeader },
      body: { widgetId: sessionA.widgetId, eventType: 'ping', visitorUid: sessionA.visitor.uid }
    }),
    max: 200,
    sleepMs: 10
  }));

  // realtime client secret
  // realtime control auth (fast, no upstream OpenAI call)
  const controlBurst = await runBurst({
    name: 'getRealtimeControlAuth rate limit',
    makeRequest: () => httpRequest({
      method: 'POST',
      url: `${base}/getRealtimeControlAuthHttp`,
      json: true,
      headers: { 'x-widget-token': sessionA.token, ...ipHeader },
      body: { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }
    }),
    max: 200,
    sleepMs: 10
  });

  if (!controlBurst.saw429) {
    try {
      const snap = await firestore
        .collection('rateLimits')
        .where('action', '==', 'realtime_control_auth')
        .where('widgetId', '==', sessionA.widgetId)
        .limit(5)
        .get();
      if (!snap.empty) {
        const counts = snap.docs.map((doc) => doc.data()?.count || 0);
        const count = Math.max(...counts);
        const ok = count >= 80;
        checks.push({
          name: 'getRealtimeControlAuth rate limit (counter)',
          ok,
          details: ok ? `count ${count}` : `count ${count} (expected >= 80)`
        });
      } else {
        checks.push({
          name: 'getRealtimeControlAuth rate limit (counter)',
          ok: false,
          details: 'no rateLimits doc found'
        });
      }
    } catch (error) {
      checks.push({
        name: 'getRealtimeControlAuth rate limit (counter)',
        ok: false,
        details: `error ${error?.message || error}`
      });
    }
  }

  checks.push(controlBurst);

  if (allowExpensive) {
    checks.push(await runBurst({
      name: 'getRealtimeClientSecret rate limit',
      makeRequest: () => httpRequest({
        method: 'POST',
        url: `${base}/getRealtimeClientSecretHttp`,
        json: true,
        headers: { 'x-widget-token': sessionA.token, ...ipHeader },
        body: { widgetId: sessionA.widgetId, sessionId: sessionA.sessionId }
      })
    }));
  } else {
    checks.push({ name: 'getRealtimeClientSecret rate limit', ok: true, details: 'skipped (set ALLOW_EXPENSIVE_RATE_TEST=1)' });
  }

  return { name: 'rateLimits', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

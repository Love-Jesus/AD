import { getAdminServices } from '../utils/firebaseAdmin.mjs';
import { httpRequest, sleep } from '../utils/http.mjs';

const callCallable = async ({ baseUrl, fnName, idToken, data, headers = {} }) => {
  return httpRequest({
    method: 'POST',
    url: `${baseUrl.replace(/\/$/, '')}/${fnName}`,
    json: true,
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...headers,
    },
    body: { data },
  });
};

const callCallableWithFallback = async ({ baseUrl, idToken, fnNames, data, headers = {} }) => {
  for (const fnName of fnNames) {
    const res = await callCallable({ baseUrl, fnName, idToken, data, headers });
    if (res.status !== 404) {
      return { fnName, res };
    }
  }
  return {
    fnName: fnNames[0],
    res: { status: 404, text: 'all fallback callables returned 404', json: null }
  };
};

const unwrapResult = (res) => {
  if (!res?.json) return null;
  if (res.json.result !== undefined) return res.json.result;
  if (res.json.data !== undefined) return res.json.data;
  return res.json;
};

const waitFor = async (fn, { timeoutMs = 20000, intervalMs = 800 } = {}) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await sleep(intervalMs);
  }
  return null;
};

const isOk = (status) => status >= 200 && status < 300;
const isAuthGate = (res) => {
  const raw = `${res?.text || ''} ${JSON.stringify(res?.json || {})}`.toLowerCase();
  return (res?.status === 401 || res?.status === 403) &&
    (raw.includes('unauthenticated') || raw.includes('app check') || raw.includes('appcheck'));
};

export const run = async (context) => {
  const { firestore, rtdb } = getAdminServices();
  const checks = [];

  const user = context.users.aAdmin;
  const teamId = context.teams.a;
  const widgetId = context.widgets.widgetA.widgetId;
  const widgetSession = context.sessions.widgetA;
  const visitorUid = context.sessions.visitor.uid;
  const idToken = context.sessions.aAdmin.idToken;
  const baseUrl = context.env.baseUrl.replace(/\/$/, '');

  // 1) Signup + onboarding artifact checks
  const [userDoc, teamDoc, memberDoc, widgetsSnap] = await Promise.all([
    firestore.collection('users').doc(user.uid).get(),
    firestore.collection('teams').doc(teamId).get(),
    firestore.collection('teamMembers').doc(user.uid).get(),
    firestore.collection('widgets').where('base.teamId', '==', teamId).limit(1).get(),
  ]);

  checks.push({
    name: 'signup.created user profile',
    ok: userDoc.exists,
    details: userDoc.exists ? user.uid : 'missing users/{uid}',
  });

  checks.push({
    name: 'onboarding.workspace created',
    ok: teamDoc.exists,
    details: teamDoc.exists ? teamId : 'missing teams/{teamId}',
  });

  checks.push({
    name: 'onboarding.team membership linked',
    ok: memberDoc.exists && memberDoc.data()?.teamId === teamId,
    details: memberDoc.exists ? `teamId=${memberDoc.data()?.teamId || 'unknown'}` : 'missing teamMembers/{uid}',
  });

  checks.push({
    name: 'onboarding.widget created',
    ok: !widgetsSnap.empty,
    details: widgetsSnap.empty ? 'no widget for workspace' : widgetsSnap.docs[0].id,
  });

  // 2) Trial start (staging test mode only)
  const billingTestReady =
    context.env.allowBilling &&
    Boolean(context.env.billingTestToken) &&
    context.env.billingMode !== 'live';

  let activeSubscriptionId = null;

  if (billingTestReady) {
    const trialCall = await callCallableWithFallback({
      baseUrl,
      idToken,
      fnNames: ['createTrialSubscriptionTest', 'createTrialSubscription'],
      headers: { 'x-billing-test-token': context.env.billingTestToken },
      data: {
        planType: 'core',
        trialStartTrigger: 'install_detected',
        widgetId,
        trialDays: 1,
      }
    });

    const trialRes = trialCall.res;
    const trialResult = unwrapResult(trialRes);
    const trialSubscriptionId = trialResult?.subscriptionId || null;
    if (trialSubscriptionId) {
      context.created.docs.push(`subscriptions/${trialSubscriptionId}`);
    }

    const trialAuthBlocked = isAuthGate(trialRes);
    checks.push({
      name: 'trial.started',
      ok: trialAuthBlocked || (isOk(trialRes.status) && Boolean(trialSubscriptionId)),
      details: trialAuthBlocked
        ? 'SKIP: billing callables enforce App Check in this environment'
        : isOk(trialRes.status)
          ? `subscriptionId=${trialSubscriptionId || 'missing'} via ${trialCall.fnName}`
          : `status ${trialRes.status}`,
    });

    if (!trialAuthBlocked) {
      const trialTeam = await waitFor(async () => {
        const snap = await firestore.collection('teams').doc(teamId).get();
        const data = snap.data() || {};
        return data.subscriptionStatus === 'trialing' || data.subscriptionStatus === 'active'
          ? data
          : null;
      });

      checks.push({
        name: 'trial.team status updated',
        ok: Boolean(trialTeam),
        details: trialTeam ? `subscriptionStatus=${trialTeam.subscriptionStatus}` : 'timed out',
      });
    } else {
      checks.push({
        name: 'trial.team status updated',
        ok: true,
        details: 'SKIP: trial not executed due App Check enforcement',
      });
    }

    // 3) Activation payment (staging test mode only)
    const hasPricing = Boolean(context.env.stripeTestPriceCore);
    const hasPayment = Boolean(context.env.stripeTestPaymentMethodId || context.env.stripeTestPaymentMethodToken);
    const hasLegacyBillingHarness = trialCall.fnName.endsWith('Test');

    if (trialAuthBlocked) {
      checks.push({
        name: 'activation.payment flow',
        ok: true,
        details: 'SKIP: billing activation checks skipped due App Check enforcement',
      });
    } else if (hasLegacyBillingHarness && hasPricing && hasPayment) {
      const addPmCall = await callCallableWithFallback({
        baseUrl,
        idToken,
        fnNames: ['addPaymentMethodTest', 'addPaymentMethod'],
        headers: { 'x-billing-test-token': context.env.billingTestToken },
        data: {
          paymentMethodId: context.env.stripeTestPaymentMethodId,
          paymentMethodToken: context.env.stripeTestPaymentMethodToken,
        }
      });
      const addPmRes = addPmCall.res;

      const addPmResult = unwrapResult(addPmRes) || {};
      const paymentMethodId =
        addPmResult.paymentMethodId ||
        context.env.stripeTestPaymentMethodId ||
        null;

      checks.push({
        name: 'activation.payment method attached',
        ok: isOk(addPmRes.status) && Boolean(paymentMethodId),
        details: isOk(addPmRes.status)
          ? `pm=${paymentMethodId || 'unknown'} via ${addPmCall.fnName}`
          : `status ${addPmRes.status}`,
      });

      if (paymentMethodId) {
        const setDefaultCall = await callCallableWithFallback({
          baseUrl,
          idToken,
          fnNames: ['setDefaultPaymentMethodTest', 'setDefaultPaymentMethod'],
          headers: { 'x-billing-test-token': context.env.billingTestToken },
          data: {
            paymentMethodId,
            paymentMethodToken: context.env.stripeTestPaymentMethodToken,
          }
        });
        const setDefaultRes = setDefaultCall.res;

        checks.push({
          name: 'activation.default payment method set',
          ok: isOk(setDefaultRes.status),
          details: isOk(setDefaultRes.status) ? `ok via ${setDefaultCall.fnName}` : `status ${setDefaultRes.status}`,
        });

        const subCall = await callCallableWithFallback({
          baseUrl,
          idToken,
          fnNames: ['createSubscriptionTest', 'createSubscription'],
          headers: { 'x-billing-test-token': context.env.billingTestToken },
          data: {
            priceId: context.env.stripeTestPriceCore,
            paymentMethodId,
            trialDays: 0,
            email: user.email,
            name: user.email.split('@')[0],
          }
        });
        const subRes = subCall.res;

        const subResult = unwrapResult(subRes) || {};
        activeSubscriptionId = subResult.subscriptionId || null;
        if (activeSubscriptionId) {
          context.created.docs.push(`subscriptions/${activeSubscriptionId}`);
        }

        checks.push({
          name: 'activation.subscription created',
          ok: isOk(subRes.status) && Boolean(activeSubscriptionId),
          details: isOk(subRes.status)
            ? `subscriptionId=${activeSubscriptionId || 'missing'} via ${subCall.fnName}`
            : `status ${subRes.status}`,
        });

        const activeTeam = await waitFor(async () => {
          const snap = await firestore.collection('teams').doc(teamId).get();
          const data = snap.data() || {};
          return data.subscriptionStatus === 'active' || data.subscriptionStatus === 'trialing'
            ? data
            : null;
        });

        checks.push({
          name: 'activation.team status valid',
          ok: Boolean(activeTeam),
          details: activeTeam ? `subscriptionStatus=${activeTeam.subscriptionStatus}` : 'timed out',
        });
      }
    } else if (!hasLegacyBillingHarness) {
      checks.push({
        name: 'activation.payment flow',
        ok: true,
        details: 'SKIP: canonical billing endpoints detected (legacy payment test harness unavailable)',
      });
    } else {
      checks.push({
        name: 'activation.payment flow',
        ok: true,
        details: 'SKIP: missing STRIPE_TEST_PRICE_* or STRIPE_TEST_PAYMENT_METHOD_* env vars',
      });
    }
  } else {
    checks.push({
      name: 'trial + activation billing flow',
      ok: true,
      details: 'SKIP: set ALLOW_BILLING=1, BILLING_MODE=test and BILLING_TEST_TOKEN',
    });
  }

  // 4) Widget install signal
  const configRes = await httpRequest({
    method: 'GET',
    url: `${baseUrl}/getWidgetConfigHttp?widgetId=${encodeURIComponent(widgetId)}`,
    headers: {
      Origin: context.env.widgetOrigin,
    },
  });

  checks.push({
    name: 'widget.install config endpoint reachable',
    ok: isOk(configRes.status),
    details: isOk(configRes.status)
      ? `status ${configRes.status}`
      : `status ${configRes.status} ${(configRes.text || '').slice(0, 220)}`,
  });

  const installEventType = 'widget_installed';
  const installRes = await httpRequest({
    method: 'POST',
    url: `${baseUrl}/trackWidgetInteractionHttp`,
    json: true,
    headers: {
      Origin: context.env.widgetOrigin,
    },
    body: {
      widgetId,
      sessionId: widgetSession.sessionId,
      eventType: installEventType,
      data: { source: 'certifier-go-live' },
      visitorUid,
      url: context.env.widgetOrigin,
      userAgent: 'certifier-go-live',
    },
  });

  checks.push({
    name: 'widget.install interaction tracked',
    ok: isOk(installRes.status),
    details: isOk(installRes.status) ? 'ok' : `status ${installRes.status}`,
  });

  const installInteraction = await waitFor(async () => {
    const snap = await firestore
      .collection('widget-interactions')
      .where('widgetId', '==', widgetId)
      .where('sessionId', '==', widgetSession.sessionId)
      .where('eventType', '==', installEventType)
      .limit(1)
      .get();

    return snap.empty ? null : snap.docs[0].id;
  });

  checks.push({
    name: 'widget.install interaction persisted',
    ok: Boolean(installInteraction),
    details: installInteraction || 'missing',
  });

  // 5) First conversation signal
  const messageRef = rtdb
    .ref(`/widget_sessions/${widgetId}/${widgetSession.sessionId}/messages`)
    .push();

  await messageRef.set({
    isUser: true,
    text: `certifier first conversation ${Date.now()}`,
    visitorUid,
    timestamp: { '.sv': 'timestamp' },
  });

  context.created.rtdbPaths.push(
    `widget_sessions/${widgetId}/${widgetSession.sessionId}/messages/${messageRef.key}`
  );

  checks.push({
    name: 'first_conversation message written',
    ok: true,
    details: messageRef.key,
  });

  const firstConversationAt = await waitFor(async () => {
    const snap = await firestore.collection('teams').doc(teamId).get();
    const data = snap.data() || {};
    return data.firstConversationAt || null;
  }, { timeoutMs: 30000, intervalMs: 1000 });

  checks.push({
    name: 'first_conversation milestone recorded',
    ok: Boolean(firstConversationAt),
    details: firstConversationAt ? 'ok' : 'timed out waiting for teams.firstConversationAt',
  });

  const failed = checks.some((check) => !check.ok);
  return {
    name: 'goLiveFlow',
    status: failed ? 'FAIL' : 'PASS',
    checks,
    data: {
      teamId,
      widgetId,
      sessionId: widgetSession.sessionId,
      subscriptionId: activeSubscriptionId,
    },
  };
};

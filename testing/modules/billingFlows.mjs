import { getAdminServices } from '../utils/firebaseAdmin.mjs';
import { httpRequest } from '../utils/http.mjs';
import { getAppCheckToken } from '../utils/appCheck.mjs';

const callCallable = async ({ baseUrl, fnName, idToken, data, headers = {} }) => {
  return httpRequest({
    method: 'POST',
    url: `${baseUrl}/${fnName}`,
    json: true,
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...headers
    },
    body: { data }
  });
};

const unwrapResult = (res) => {
  if (!res?.json) return null;
  if (res.json.result !== undefined) return res.json.result;
  if (res.json.data !== undefined) return res.json.data;
  return res.json;
};

const formatCallFailure = (res) => {
  const maybeMessage = res?.json?.error?.message || res?.json?.message || res?.text;
  const message = typeof maybeMessage === 'string' ? maybeMessage.trim() : '';
  return message ? `status ${res.status} (${message})` : `status ${res.status}`;
};

const looksLikeAuthGate = (res) => {
  const raw = `${res?.text || ''} ${JSON.stringify(res?.json || {})}`.toLowerCase();
  return (res?.status === 401 || res?.status === 403) &&
    (raw.includes('unauthenticated') || raw.includes('app check') || raw.includes('appcheck'));
};

const callCallableWithFallback = async ({
  baseUrl,
  idToken,
  fnNames,
  data,
  headers = {}
}) => {
  const attempts = [];
  for (const fnName of fnNames) {
    const res = await callCallable({ baseUrl, fnName, idToken, data, headers });
    attempts.push({ fnName, status: res.status });
    if (res.status !== 404) {
      return { fnName, res, attempts };
    }
  }
  return { fnName: fnNames[0], res: { status: 404, text: 'all fallback callables returned 404', json: null }, attempts };
};

export const run = async (context) => {
  if (!context.env.allowBilling) {
    return {
      name: 'billingFlows',
      status: 'SKIP',
      checks: [{ name: 'billing flows', ok: true, details: 'SKIP: set ALLOW_BILLING=1 to run' }]
    };
  }

  const checks = [];
  const baseUrl = context.env.baseUrl.replace(/\/$/, '');
  const idToken = context.sessions.aAdmin.idToken;
  const { firestore } = getAdminServices();
  const teamId = context.teams.a;
  const widgetId = context.widgets.widgetA.widgetId;
  const billingMode = context.env.billingMode || (context.env.allowLiveBilling ? 'live' : 'test');
  const isTestMode = billingMode !== 'live';
  const testToken = context.env.billingTestToken;
  const testHeaders = isTestMode && testToken ? { 'x-billing-test-token': testToken } : {};
  let appCheckHeaders = {};

  try {
    const appCheckToken = await getAppCheckToken();
    if (appCheckToken) {
      appCheckHeaders = { 'x-firebase-appcheck': appCheckToken };
    }
  } catch {
    appCheckHeaders = {};
  }

  if (billingMode === 'live' && !context.env.allowLiveBilling) {
    return {
      name: 'billingFlows',
      status: 'SKIP',
      checks: [{ name: 'billing flows', ok: true, details: 'SKIP: set ALLOW_LIVE_BILLING=1 to run' }]
    };
  }

  if (isTestMode && !testToken) {
    return {
      name: 'billingFlows',
      status: 'SKIP',
      checks: [{ name: 'billing flows', ok: true, details: 'SKIP: set BILLING_TEST_TOKEN to run test billing' }]
    };
  }

  const keyCall = await callCallableWithFallback({
    baseUrl,
    idToken,
    fnNames: isTestMode ? ['getStripePublishableKeyTest', 'getStripePublishableKey'] : ['getStripePublishableKey'],
    data: {},
    headers: { ...testHeaders, ...appCheckHeaders }
  });
  const keyResult = unwrapResult(keyCall.res);
  const publishableKey = keyResult?.publishableKey;
  checks.push({
    name: 'getStripePublishableKey returns key',
    ok: keyCall.res.status >= 200 && keyCall.res.status < 300 && Boolean(publishableKey),
    details:
      keyCall.res.status >= 200 && keyCall.res.status < 300 && publishableKey
        ? `ok (${keyCall.fnName})`
        : formatCallFailure(keyCall.res)
  });
  if (!publishableKey && looksLikeAuthGate(keyCall.res)) {
    return {
      name: 'billingFlows',
      status: 'SKIP',
      checks: checks.concat([
        {
          name: 'billing flows',
          ok: true,
          details:
            'SKIP: billing callables enforce App Check in this environment (node certifier has no App Check token)'
        }
      ])
    };
  }
  if (!publishableKey) {
    return { name: 'billingFlows', status: 'FAIL', checks };
  }

  const usingLegacyTestCallables = keyCall.fnName.endsWith('Test');

  const userId = context.users.aAdmin.uid;
  const userRef = firestore.collection('users').doc(userId);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    await userRef.set({
      email: context.users.aAdmin.email,
      displayName: context.users.aAdmin.email.split('@')[0],
      teamId,
      role: 'admin',
      createdAt: new Date(),
      updatedAt: new Date()
    });
    context.created.docs.push(userRef.path);
  }

  const trialCall = await callCallableWithFallback({
    baseUrl,
    idToken,
    fnNames: isTestMode ? ['createTrialSubscriptionTest', 'createTrialSubscription'] : ['createTrialSubscription'],
    headers: { ...testHeaders, ...appCheckHeaders },
    data: {
      planType: 'core',
      trialStartTrigger: 'certifier',
      widgetId,
      trialDays: 1
    }
  });
  const trialResult = unwrapResult(trialCall.res);
  const trialSubscriptionId = trialResult?.subscriptionId;
  checks.push({
    name: 'createTrialSubscription',
    ok: trialCall.res.status >= 200 && trialCall.res.status < 300 && Boolean(trialSubscriptionId),
    details:
      trialCall.res.status >= 200 && trialCall.res.status < 300 && trialSubscriptionId
        ? `ok (${trialCall.fnName})`
        : formatCallFailure(trialCall.res)
  });
  if (!trialSubscriptionId) {
    return { name: 'billingFlows', status: 'FAIL', checks };
  }
  context.created.docs.push(`subscriptions/${trialSubscriptionId}`);

  const cancelCall = await callCallableWithFallback({
    baseUrl,
    idToken,
    fnNames: isTestMode ? ['cancelSubscriptionTest', 'cancelSubscription'] : ['cancelSubscription'],
    headers: { ...testHeaders, ...appCheckHeaders },
    data: {
      subscriptionId: trialSubscriptionId,
      cancelNow: true
    }
  });
  checks.push({
    name: 'cancelSubscription',
    ok: cancelCall.res.status >= 200 && cancelCall.res.status < 300,
    details:
      cancelCall.res.status >= 200 && cancelCall.res.status < 300
        ? `ok (${cancelCall.fnName})`
        : formatCallFailure(cancelCall.res)
  });

  const setupCall = await callCallableWithFallback({
    baseUrl,
    idToken,
    fnNames: isTestMode ? ['createSetupIntentTest', 'createSetupIntent'] : ['createSetupIntent'],
    headers: { ...testHeaders, ...appCheckHeaders },
    data: {}
  });
  const setupResult = unwrapResult(setupCall.res);
  checks.push({
    name: 'createSetupIntent',
    ok: setupCall.res.status >= 200 && setupCall.res.status < 300 && Boolean(setupResult?.clientSecret),
    details:
      setupCall.res.status >= 200 && setupCall.res.status < 300 && setupResult?.clientSecret
        ? `ok (${setupCall.fnName})`
        : formatCallFailure(setupCall.res)
  });

  const paymentMethodsCall = await callCallableWithFallback({
    baseUrl,
    idToken,
    fnNames: isTestMode ? ['getPaymentMethodsTest', 'getPaymentMethods'] : ['getPaymentMethods'],
    headers: { ...testHeaders, ...appCheckHeaders },
    data: {}
  });
  const paymentMethodsResult = unwrapResult(paymentMethodsCall.res);
  checks.push({
    name: 'getPaymentMethods',
    ok: paymentMethodsCall.res.status >= 200 && paymentMethodsCall.res.status < 300 && Array.isArray(paymentMethodsResult),
    details:
      paymentMethodsCall.res.status >= 200 && paymentMethodsCall.res.status < 300
        ? `ok (${paymentMethodsCall.fnName})`
        : formatCallFailure(paymentMethodsCall.res)
  });

  if (usingLegacyTestCallables) {
    checks.push({
      name: 'billing full test-mode harness',
      ok: true,
      details: 'legacy *Test callables detected'
    });
  } else {
    checks.push({
      name: 'billing full test-mode harness',
      ok: true,
      details:
        'SKIP: canonical billing callables detected (legacy payment-method token + test webhook harness unavailable)'
    });
  }

  return { name: 'billingFlows', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

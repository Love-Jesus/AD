import crypto from 'node:crypto';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';
import { httpRequest, sleep } from '../utils/http.mjs';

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
  const maybeMessage =
    res?.json?.error?.message ||
    res?.json?.message ||
    res?.text;
  const message = typeof maybeMessage === 'string' ? maybeMessage.trim() : '';
  return message ? `status ${res.status} (${message})` : `status ${res.status}`;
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
  const testHeaders = isTestMode ? { 'x-billing-test-token': testToken || '' } : {};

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

  // Verify publishable key exists and avoid live keys unless explicitly allowed.
  const keyFn = isTestMode ? 'getStripePublishableKeyTest' : 'getStripePublishableKey';
  const keyRes = await callCallable({
    baseUrl,
    fnName: keyFn,
    idToken,
    data: {},
    headers: testHeaders
  });
  const keyOk = keyRes.status >= 200 && keyRes.status < 300;
  const keyResult = unwrapResult(keyRes);
  const publishableKey = keyResult?.publishableKey;
  checks.push({
    name: 'getStripePublishableKey returns key',
    ok: keyOk && Boolean(publishableKey),
    details: keyOk && publishableKey ? 'ok' : `status ${keyRes.status}`
  });

  if (!publishableKey) {
    return { name: 'billingFlows', status: 'FAIL', checks };
  }

  if (!isTestMode && publishableKey.startsWith('pk_live') && !context.env.allowLiveBilling) {
    return {
      name: 'billingFlows',
      status: 'SKIP',
      checks: checks.concat([
        {
          name: 'billing flows',
          ok: true,
          details: 'SKIP: live Stripe key detected (set ALLOW_LIVE_BILLING=1 to run)'
        }
      ])
    };
  }

  // Ensure users/{uid} exists (stripe functions require it).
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

  if (isTestMode) {
    const priceTeam = context.env.stripeTestPriceTeamSupport;
    const priceAssist = context.env.stripeTestPriceAssistAutomate;
    const paymentMethodId = context.env.stripeTestPaymentMethodId;
    const paymentMethodToken = context.env.stripeTestPaymentMethodToken;

    if (!priceTeam || !priceAssist) {
      return {
        name: 'billingFlows',
        status: 'SKIP',
        checks: checks.concat([
          {
            name: 'billing flows',
            ok: true,
            details: 'SKIP: set STRIPE_TEST_PRICE_TEAM_SUPPORT and STRIPE_TEST_PRICE_ASSIST_AUTOMATE'
          }
        ])
      };
    }

    if (!paymentMethodId && !paymentMethodToken) {
      return {
        name: 'billingFlows',
        status: 'SKIP',
        checks: checks.concat([
          {
            name: 'billing flows',
            ok: true,
            details: 'SKIP: set STRIPE_TEST_PAYMENT_METHOD_ID or STRIPE_TEST_PAYMENT_METHOD_TOKEN'
          }
        ])
      };
    }

    // Trial flow
    const trialRes = await callCallable({
      baseUrl,
      fnName: 'createTrialSubscriptionTest',
      idToken,
      headers: testHeaders,
      data: {
        planType: 'team_support',
        trialStartTrigger: 'certifier',
        widgetId,
        trialDays: 1
      }
    });
    const trialOk = trialRes.status >= 200 && trialRes.status < 300;
    const trialResult = unwrapResult(trialRes);
    const trialSubscriptionId = trialResult?.subscriptionId;
    checks.push({
      name: 'createTrialSubscriptionTest',
      ok: trialOk && Boolean(trialSubscriptionId),
      details: trialOk && trialSubscriptionId ? 'ok' : `status ${trialRes.status}`
    });

    if (!trialSubscriptionId) {
      return { name: 'billingFlows', status: 'FAIL', checks };
    }

    context.created.docs.push(`subscriptions/${trialSubscriptionId}`);

    // Cancel trial immediately (test-only) to allow paid flow
    const cancelTrialRes = await callCallable({
      baseUrl,
      fnName: 'cancelSubscriptionTest',
      idToken,
      headers: testHeaders,
      data: { subscriptionId: trialSubscriptionId, cancelNow: true }
    });
    checks.push({
      name: 'cancel trial subscription (test)',
      ok: cancelTrialRes.status >= 200 && cancelTrialRes.status < 300,
      details: cancelTrialRes.status >= 200 && cancelTrialRes.status < 300 ? 'ok' : `status ${cancelTrialRes.status}`
    });

    // Setup intent
    const setupRes = await callCallable({
      baseUrl,
      fnName: 'createSetupIntentTest',
      idToken,
      headers: testHeaders,
      data: {}
    });
    const setupResult = unwrapResult(setupRes);
    checks.push({
      name: 'createSetupIntentTest',
      ok: setupRes.status >= 200 && setupRes.status < 300 && Boolean(setupResult?.clientSecret),
      details: setupRes.status >= 200 && setupRes.status < 300 ? 'ok' : `status ${setupRes.status}`
    });

    // Attach payment method
    const addPmRes = await callCallable({
      baseUrl,
      fnName: 'addPaymentMethodTest',
      idToken,
      headers: testHeaders,
      data: { paymentMethodId, paymentMethodToken }
    });
    const addPmResult = unwrapResult(addPmRes);
    const attachedPaymentMethodId = addPmResult?.paymentMethodId || paymentMethodId;
    checks.push({
      name: 'addPaymentMethodTest',
      ok: addPmRes.status >= 200 && addPmRes.status < 300,
      details: addPmRes.status >= 200 && addPmRes.status < 300 ? 'ok' : `status ${addPmRes.status}`
    });

    const setDefaultRes = await callCallable({
      baseUrl,
      fnName: 'setDefaultPaymentMethodTest',
      idToken,
      headers: testHeaders,
      data: { paymentMethodId: attachedPaymentMethodId, paymentMethodToken }
    });
    const setDefaultResult = unwrapResult(setDefaultRes);
    const defaultPaymentMethodId =
      setDefaultResult?.paymentMethodId || attachedPaymentMethodId || paymentMethodId;
    checks.push({
      name: 'setDefaultPaymentMethodTest',
      ok: setDefaultRes.status >= 200 && setDefaultRes.status < 300,
      details: setDefaultRes.status >= 200 && setDefaultRes.status < 300 ? 'ok' : `status ${setDefaultRes.status}`
    });

    // Paid subscription
    const paidRes = await callCallable({
      baseUrl,
      fnName: 'createSubscriptionTest',
      idToken,
      headers: testHeaders,
      data: {
        priceId: priceTeam,
        paymentMethodId: defaultPaymentMethodId,
        trialDays: 0,
        name: context.users.aAdmin.email.split('@')[0],
        email: context.users.aAdmin.email
      }
    });
    const paidOk = paidRes.status >= 200 && paidRes.status < 300;
    const paidResult = unwrapResult(paidRes);
    const subscriptionId = paidResult?.subscriptionId;
    checks.push({
      name: 'createSubscriptionTest',
      ok: paidOk && Boolean(subscriptionId),
      details: paidOk && subscriptionId ? 'ok' : `status ${paidRes.status}`
    });

    if (!subscriptionId) {
      return { name: 'billingFlows', status: 'FAIL', checks };
    }

    context.created.docs.push(`subscriptions/${subscriptionId}`);

    // Update subscription plan
    const updateRes = await callCallable({
      baseUrl,
      fnName: 'updateSubscriptionTest',
      idToken,
      headers: testHeaders,
      data: { subscriptionId, newPriceId: priceAssist }
    });
    checks.push({
      name: 'updateSubscriptionTest',
      ok: updateRes.status >= 200 && updateRes.status < 300,
      details: updateRes.status >= 200 && updateRes.status < 300 ? 'ok' : formatCallFailure(updateRes)
    });

    // Fetch payment methods
    const pmRes = await callCallable({
      baseUrl,
      fnName: 'getPaymentMethodsTest',
      idToken,
      headers: testHeaders,
      data: {}
    });
    const pmOk = pmRes.status >= 200 && pmRes.status < 300 && Array.isArray(unwrapResult(pmRes));
    checks.push({
      name: 'getPaymentMethodsTest',
      ok: pmOk,
      details: pmOk ? 'ok' : `status ${pmRes.status}`
    });

    // Webhook smoke test (signed) if secret provided
    if (context.env.stripeTestWebhookSecret) {
      const event = {
        id: `evt_${Date.now()}`,
        object: 'event',
        api_version: '2023-10-16',
        created: Math.floor(Date.now() / 1000),
        type: 'invoice.payment_succeeded',
        data: {
          object: {
            id: `in_${Date.now()}`,
            object: 'invoice',
            subscription: subscriptionId,
            billing_reason: 'subscription_cycle',
            amount_paid: 1000,
            currency: 'usd',
            status: 'paid',
            created: Math.floor(Date.now() / 1000)
          }
        }
      };

      const payload = JSON.stringify(event);
      const timestamp = Math.floor(Date.now() / 1000);
      const signedPayload = `${timestamp}.${payload}`;
      const signature = crypto
        .createHmac('sha256', context.env.stripeTestWebhookSecret)
        .update(signedPayload, 'utf8')
        .digest('hex');
      const sigHeader = `t=${timestamp},v1=${signature}`;

      const webhookRes = await httpRequest({
        method: 'POST',
        url: `${baseUrl}/stripeWebhookTestHttp`,
        headers: {
          'Content-Type': 'application/json',
          'Stripe-Signature': sigHeader
        },
        body: payload
      });
      checks.push({
        name: 'stripeWebhookTestHttp (invoice.payment_succeeded)',
        ok: webhookRes.status >= 200 && webhookRes.status < 300,
        details: webhookRes.status >= 200 && webhookRes.status < 300 ? 'ok' : `status ${webhookRes.status}`
      });

      await sleep(1500);
      const invoiceSnap = await firestore
        .collection('invoices')
        .where('subscriptionId', '==', subscriptionId)
        .limit(1)
        .get();
      checks.push({
        name: 'invoice doc created via webhook',
        ok: !invoiceSnap.empty,
        details: invoiceSnap.empty ? 'missing' : 'ok'
      });
    } else {
      checks.push({
        name: 'stripeWebhookTestHttp (invoice.payment_succeeded)',
        ok: true,
        details: 'SKIP: set STRIPE_TEST_WEBHOOK_SECRET to enable webhook verification'
      });
    }

    // Cancel subscription now to avoid lingering test charges
    const cancelRes = await callCallable({
      baseUrl,
      fnName: 'cancelSubscriptionTest',
      idToken,
      headers: testHeaders,
      data: { subscriptionId, cancelNow: true }
    });
    checks.push({
      name: 'cancelSubscriptionTest',
      ok: cancelRes.status >= 200 && cancelRes.status < 300,
      details: cancelRes.status >= 200 && cancelRes.status < 300 ? 'ok' : `status ${cancelRes.status}`
    });
  } else {
    // Live mode (existing flow)
    const trialRes = await callCallable({
      baseUrl,
      fnName: 'createTrialSubscription',
      idToken,
      data: {
        planType: 'team_support',
        trialStartTrigger: 'certifier',
        widgetId
      }
    });
    const trialOk = trialRes.status >= 200 && trialRes.status < 300;
    const trialResult = unwrapResult(trialRes);
    const subscriptionId = trialResult?.subscriptionId;
    checks.push({
      name: 'createTrialSubscription',
      ok: trialOk && Boolean(subscriptionId),
      details: trialOk && subscriptionId ? 'ok' : `status ${trialRes.status}`
    });

    if (!subscriptionId) {
      return { name: 'billingFlows', status: 'FAIL', checks };
    }

    context.created.docs.push(`subscriptions/${subscriptionId}`);

    const teamSnap = await firestore.collection('teams').doc(teamId).get();
    const teamData = teamSnap.exists ? teamSnap.data() || {} : {};
    checks.push({
      name: 'team subscription linked',
      ok: teamData.subscriptionId === subscriptionId,
      details: teamData.subscriptionId ? 'ok' : 'missing'
    });
    checks.push({
      name: 'team planType set',
      ok: teamData.planType === 'team_support' || teamData.planType === 'assist_automate',
      details: teamData.planType || 'missing'
    });

    const subSnap = await firestore.collection('subscriptions').doc(subscriptionId).get();
    checks.push({
      name: 'subscription doc created',
      ok: subSnap.exists,
      details: subSnap.exists ? 'ok' : 'missing'
    });

    const cancelRes = await callCallable({
      baseUrl,
      fnName: 'cancelSubscription',
      idToken,
      data: { subscriptionId }
    });
    const cancelOk = cancelRes.status >= 200 && cancelRes.status < 300;
    checks.push({
      name: 'cancelSubscription',
      ok: cancelOk,
      details: cancelOk ? 'ok' : `status ${cancelRes.status}`
    });

    const subSnapAfter = await firestore.collection('subscriptions').doc(subscriptionId).get();
    const cancelAtPeriodEnd = subSnapAfter.exists && subSnapAfter.data()?.cancelAtPeriodEnd === true;
    checks.push({
      name: 'subscription cancelAtPeriodEnd set',
      ok: cancelAtPeriodEnd,
      details: cancelAtPeriodEnd ? 'ok' : 'missing'
    });

    const auditSnap = await firestore
      .collection('teams')
      .doc(teamId)
      .collection('audit_events')
      .where('type', '==', 'billing.subscription.cancel_requested')
      .limit(1)
      .get();
    checks.push({
      name: 'audit event cancel_requested',
      ok: !auditSnap.empty,
      details: auditSnap.empty ? 'missing' : 'ok'
    });
  }

  return { name: 'billingFlows', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};

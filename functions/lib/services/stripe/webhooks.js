"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.trialLifecycleEmailSweep = exports.stripeWebhookHttp = void 0;
const admin = __importStar(require("firebase-admin"));
const stripe_1 = require("./stripe");
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const params_1 = require("firebase-functions/params");
const teamCredits_1 = require("../teamCredits");
const emails_1 = require("../../emails");
const plan_normalization_1 = require("../../utils/plan-normalization");
const stripeWebhookSecret = (0, params_1.defineSecret)('STRIPE_WEBHOOK_SECRET');
const stripeSecretKey = (0, params_1.defineSecret)('STRIPE_SECRET_KEY');
const stripePriceAiResolutionMetered = (0, params_1.defineSecret)('STRIPE_PRICE_AI_RESOLUTION_METERED');
const PRICE_ID_TO_PLAN = {
    // Core
    'price_1SwmW4EBIUk1LmiVIlQPRYRd': {
        planId: 'core',
        planName: 'Core',
        isYearly: false
    },
    'price_1SwmW4EBIUk1LmiVFgdQcFW5': {
        planId: 'core',
        planName: 'Core',
        isYearly: true
    },
    // Autonomous
    'price_1SwmZoEBIUk1LmiVgqj30UTb': {
        planId: 'autonomous',
        planName: 'Autonomous',
        isYearly: false
    },
    'price_1SwmZoEBIUk1LmiVzghekL5I': {
        planId: 'autonomous',
        planName: 'Autonomous',
        isYearly: true
    }
};
const getPlanInfoFromPrice = (priceId) => {
    if (PRICE_ID_TO_PLAN[priceId])
        return PRICE_ID_TO_PLAN[priceId];
    const agencyMonthly = process.env.STRIPE_PRICE_AGENCY || '';
    const agencyYearly = process.env.STRIPE_PRICE_AGENCY_YEARLY || '';
    if (agencyMonthly && priceId === agencyMonthly) {
        return { planId: 'agency', planName: 'Agency', isYearly: false };
    }
    if (agencyYearly && priceId === agencyYearly) {
        return { planId: 'agency', planName: 'Agency', isYearly: true };
    }
    return null;
};
const planIncludesMeteredUsage = (planId) => (0, plan_normalization_1.hasAiIncludedPlan)(planId);
const getMeteredPriceId = () => stripePriceAiResolutionMetered.value() || process.env.STRIPE_PRICE_AI_RESOLUTION_METERED || '';
const resolveSubscriptionItems = (subscription, meteredPriceId) => {
    const items = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
    const metered = meteredPriceId
        ? items.find((item) => item?.price?.id === meteredPriceId) || null
        : null;
    const planItem = items.find((item) => {
        const itemPriceId = item?.price?.id;
        return Boolean(itemPriceId && getPlanInfoFromPrice(itemPriceId));
    }) ||
        (items.length > 0 ? items[0] : null);
    const planPriceId = planItem?.price?.id || null;
    const planInfo = planPriceId ? getPlanInfoFromPrice(planPriceId) : null;
    const currentPeriodStart = planItem?.current_period_start ??
        subscription?.current_period_start ??
        subscription?.start_date ??
        subscription?.created ??
        null;
    const currentPeriodEnd = planItem?.current_period_end ??
        subscription?.current_period_end ??
        subscription?.trial_end ??
        subscription?.created ??
        null;
    return {
        planPriceId,
        planItemId: planItem?.id || null,
        meteredItemId: metered?.id || null,
        currentPeriodStart,
        currentPeriodEnd,
        planInfo
    };
};
const deactivateAiRoutingForTeam = async (teamId) => {
    const db = admin.firestore();
    const widgetsSnap = await db.collection('widgets').where('teamId', '==', teamId).get();
    if (widgetsSnap.empty)
        return;
    const widgetIds = widgetsSnap.docs.map(doc => doc.id);
    const chunks = [];
    for (let i = 0; i < widgetIds.length; i += 25) {
        chunks.push(widgetIds.slice(i, i + 25));
    }
    for (const chunk of chunks) {
        await Promise.all(chunk.map((id) => db.collection('widgets').doc(id).update({
            'routing.firstResponder': 'human',
            'routing.aiState': 'off',
            'routing.talkToHumanEnabled': false,
            'routing.handoffPolicy.onRequest': false,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        })));
    }
};
/**
 * Handle Stripe webhook events
 * Using onRequest for proper webhook handling with HTTP endpoints
 */
exports.stripeWebhookHttp = (0, https_1.onRequest)({
    region: 'us-central1',
    secrets: [stripeWebhookSecret, stripeSecretKey, emails_1.resendApiKey, stripePriceAiResolutionMetered]
}, async (req, res) => {
    try {
        const stripe = (0, stripe_1.getStripe)();
        const signature = req.get('stripe-signature');
        const webhookSecret = stripeWebhookSecret.value();
        if (!webhookSecret) {
            console.error('Missing STRIPE_WEBHOOK_SECRET.');
            return res.status(500).send('Webhook secret not configured');
        }
        if (!signature) {
            console.error('Missing stripe-signature header.');
            return res.status(400).send('Missing Stripe signature');
        }
        let event;
        try {
            event = stripe.webhooks.constructEvent(req.rawBody, signature, webhookSecret);
        }
        catch (error) {
            console.error('Webhook signature verification failed:', error.message);
            return res.status(400).send(`Webhook Error: ${error.message}`);
        }
        if (!event || !event.type || !event.data || !event.data.object) {
            console.error('Invalid event data received');
            return res.status(400).send('Invalid event data');
        }
        // Handle the event based on its type
        switch (event.type) {
            case 'customer.subscription.created':
                await handleSubscriptionCreated(event.data.object, event.created);
                break;
            case 'customer.subscription.updated':
                await handleSubscriptionUpdated(event.data.object, event.created);
                break;
            case 'customer.subscription.trial_will_end':
                await handleTrialWillEnd(event.data.object);
                break;
            case 'customer.subscription.deleted':
                await handleSubscriptionDeleted(event.data.object, event.created);
                break;
            case 'invoice.payment_succeeded':
                await handleInvoicePaymentSucceeded(event.data.object);
                break;
            case 'invoice.payment_failed':
                await handleInvoicePaymentFailed(event.data.object);
                break;
            case 'payment_intent.succeeded':
                await handlePaymentIntentSucceeded(event.data.object);
                break;
            case 'payment_intent.payment_failed':
                await handlePaymentIntentFailed(event.data.object);
                break;
            case 'customer.created':
                await handleCustomerCreated(event.data.object);
                break;
            case 'checkout.session.completed':
                await handleCheckoutSessionCompleted(event.data.object);
                break;
            default:
                console.info(`Unhandled event type: ${event.type}`);
        }
        return res.status(200).send('Webhook received successfully');
    }
    catch (err) {
        console.error(`Error handling webhook event:`, err);
        return res.status(500).send('Internal server error');
    }
});
const userDashboardUrl = () => `${(0, emails_1.getEmailContext)().appBaseUrl}/dashboard/strategic-overview`;
const widgetSetupUrl = () => `${(0, emails_1.getEmailContext)().appBaseUrl}/widgets`;
const centsToMajor = (amount) => {
    if (typeof amount !== 'number' || !Number.isFinite(amount))
        return Number.NaN;
    return amount / 100;
};
async function getUserContact(userId) {
    try {
        const userDoc = await admin.firestore().collection('users').doc(userId).get();
        if (!userDoc.exists)
            return null;
        const data = userDoc.data() || {};
        const email = typeof data.email === 'string' ? data.email.trim() : '';
        if (!email)
            return null;
        return {
            email,
            displayName: typeof data.displayName === 'string' ? data.displayName : ''
        };
    }
    catch (error) {
        console.error(`Failed to load user contact for ${userId}:`, error);
        return null;
    }
}
async function sendTemplateEmailForUser(userId, template, payload, teamId) {
    const contact = await getUserContact(userId);
    if (!contact?.email)
        return;
    const apiKey = emails_1.resendApiKey.value();
    if (!apiKey) {
        console.warn('RESEND_API_KEY is not configured; skipping transactional email send');
        return;
    }
    try {
        await (0, emails_1.sendTransactionalEmail)({
            apiKey,
            to: contact.email,
            template,
            tags: [
                { name: 'user_id', value: userId },
                ...(teamId ? [{ name: 'team_id', value: teamId }] : [])
            ],
            payload: {
                userName: contact.displayName || contact.email,
                ...payload
            }
        });
    }
    catch (error) {
        console.error(`Failed to send ${template} email to user ${userId}:`, error);
    }
}
async function resolveCardLast4FromInvoice(invoice, stripe) {
    try {
        const chargeRef = invoice.charge;
        if (chargeRef) {
            const charge = typeof chargeRef === 'string'
                ? await stripe.charges.retrieve(chargeRef)
                : chargeRef;
            const fromCharge = charge?.payment_method_details?.card?.last4;
            if (typeof fromCharge === 'string' && fromCharge)
                return fromCharge;
        }
    }
    catch (error) {
        console.warn('Failed to resolve card last4 from charge', error);
    }
    try {
        const paymentIntentRef = invoice.payment_intent;
        if (!paymentIntentRef)
            return '';
        const paymentIntent = typeof paymentIntentRef === 'string'
            ? await stripe.paymentIntents.retrieve(paymentIntentRef)
            : paymentIntentRef;
        const paymentMethodRef = paymentIntent?.payment_method;
        if (!paymentMethodRef)
            return '';
        const paymentMethod = typeof paymentMethodRef === 'string'
            ? await stripe.paymentMethods.retrieve(paymentMethodRef)
            : paymentMethodRef;
        const fromPaymentMethod = paymentMethod?.card?.last4;
        if (typeof fromPaymentMethod === 'string' && fromPaymentMethod)
            return fromPaymentMethod;
    }
    catch (error) {
        console.warn('Failed to resolve card last4 from payment method', error);
    }
    return '';
}
/**
 * Handle subscription created event
 */
async function handleSubscriptionCreated(subscription, eventCreated) {
    try {
        // Get the customer ID
        const customerId = subscription.customer;
        // Find the user with this customer ID
        const querySnapshot = await admin.firestore()
            .collection('users')
            .where('stripeCustomerId', '==', customerId)
            .get();
        if (querySnapshot.empty) {
            console.error(`No user found for customer ${customerId}`);
            return;
        }
        const userId = querySnapshot.docs[0].id;
        const teamId = subscription.metadata?.teamId;
        const meteredPriceId = getMeteredPriceId();
        const itemRefs = resolveSubscriptionItems(subscription, meteredPriceId || null);
        const planInfo = itemRefs.planInfo;
        const planType = (0, plan_normalization_1.normalizePlanType)(subscription.metadata?.planType) || planInfo?.planId || null;
        // Update the subscription in Firestore
        await admin.firestore().collection('subscriptions').doc(subscription.id).set({
            id: subscription.id,
            userId,
            teamId: teamId || null,
            customerId,
            status: subscription.status,
            planId: planType || itemRefs.planPriceId || null,
            planType: planType || null,
            subscriptionItemId: itemRefs.planItemId,
            aiUsageSubscriptionItemId: itemRefs.meteredItemId,
            currentPeriodStart: itemRefs.currentPeriodStart,
            currentPeriodEnd: itemRefs.currentPeriodEnd,
            includedResolutions: planIncludesMeteredUsage(planType) ? 500 : 0,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            trialEnd: subscription.trial_end,
            createdAt: subscription.created,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Update the user document
        await admin.firestore().collection('users').doc(userId).update({
            subscriptionId: subscription.id,
            subscriptionStatus: subscription.status,
            subscriptionPlan: planType || itemRefs.planPriceId || null,
            trialEnd: subscription.trial_end,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        if (teamId) {
            await updateTeamFromStripeEvent(teamId, eventCreated, {
                subscriptionId: subscription.id,
                subscriptionStatus: subscription.status,
                stripeCustomerId: customerId,
                subscriptionItemId: itemRefs.planItemId,
                aiUsageSubscriptionItemId: itemRefs.meteredItemId,
                trialEnd: subscription.trial_end,
                trialStatus: subscription.status === 'trialing' ? 'active' : 'ended',
                planType,
                trialGateCompleted: ['trialing', 'active'].includes(subscription.status),
                currentPeriodStart: itemRefs.currentPeriodStart,
                currentPeriodEnd: itemRefs.currentPeriodEnd,
                includedResolutions: planIncludesMeteredUsage(planType) ? 500 : 0,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        // If this is a new subscription, provision credits based on the plan
        if (itemRefs.planPriceId) {
            await provisionCredits(userId, itemRefs.planPriceId);
        }
        if (subscription.status === 'trialing' && subscription.trial_end) {
            await sendTemplateEmailForUser(userId, 'trial-started', {
                trialEndsAt: new Date(subscription.trial_end * 1000).toISOString(),
                loginUrl: userDashboardUrl(),
                installUrl: widgetSetupUrl()
            }, teamId || null);
        }
    }
    catch (error) {
        console.error('Error handling subscription created:', error);
        throw error;
    }
}
/**
 * Handle subscription updated event
 */
async function handleSubscriptionUpdated(subscription, eventCreated) {
    try {
        // Get the subscription from Firestore
        const subscriptionDoc = await admin.firestore()
            .collection('subscriptions')
            .doc(subscription.id)
            .get();
        if (!subscriptionDoc.exists) {
            console.error(`Subscription ${subscription.id} not found in Firestore`);
            return;
        }
        const subscriptionData = subscriptionDoc.data();
        const userId = subscriptionData?.userId;
        const teamId = subscription.metadata?.teamId || subscriptionData?.teamId;
        const subscriptionCustomerId = typeof subscription.customer === 'string'
            ? subscription.customer
            : subscription.customer && typeof subscription.customer === 'object'
                ? subscription.customer.id || null
                : null;
        if (!userId) {
            console.error(`No user ID found for subscription ${subscription.id}`);
            return;
        }
        const meteredPriceId = getMeteredPriceId();
        const itemRefs = resolveSubscriptionItems(subscription, meteredPriceId || null);
        const updatedPlanInfo = itemRefs.planInfo;
        const planType = (0, plan_normalization_1.normalizePlanType)(subscription.metadata?.planType) ||
            (0, plan_normalization_1.normalizePlanType)(subscriptionData?.planType) ||
            updatedPlanInfo?.planId ||
            null;
        // Update the subscription in Firestore
        await admin.firestore().collection('subscriptions').doc(subscription.id).update({
            status: subscription.status,
            planId: planType || itemRefs.planPriceId || null,
            planType: planType || null,
            customerId: subscriptionCustomerId || subscriptionData?.customerId || null,
            subscriptionItemId: itemRefs.planItemId,
            aiUsageSubscriptionItemId: itemRefs.meteredItemId,
            currentPeriodStart: itemRefs.currentPeriodStart,
            currentPeriodEnd: itemRefs.currentPeriodEnd,
            includedResolutions: planIncludesMeteredUsage(planType) ? 500 : 0,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            trialEnd: subscription.trial_end,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Update the user document
        await admin.firestore().collection('users').doc(userId).update({
            subscriptionStatus: subscription.status,
            subscriptionPlan: planType || itemRefs.planPriceId || null,
            trialEnd: subscription.trial_end,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        if (teamId) {
            await updateTeamFromStripeEvent(teamId, eventCreated, {
                subscriptionStatus: subscription.status,
                stripeCustomerId: subscriptionCustomerId || null,
                subscriptionItemId: itemRefs.planItemId,
                aiUsageSubscriptionItemId: itemRefs.meteredItemId,
                trialEnd: subscription.trial_end,
                trialStatus: subscription.status === 'trialing' ? 'active' : 'ended',
                planType,
                trialGateCompleted: ['trialing', 'active'].includes(subscription.status),
                currentPeriodStart: itemRefs.currentPeriodStart,
                currentPeriodEnd: itemRefs.currentPeriodEnd,
                includedResolutions: planIncludesMeteredUsage(planType) ? 500 : 0,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            if (!['trialing', 'active'].includes(subscription.status)) {
                await deactivateAiRoutingForTeam(teamId);
            }
        }
        // If the plan changed, provision new credits
        const oldPlanId = subscriptionData?.planId;
        const newPriceId = itemRefs.planPriceId;
        const newPlanInfo = newPriceId ? getPlanInfoFromPrice(newPriceId) : null;
        const newPlanId = planType || newPlanInfo?.planId || newPriceId;
        if (oldPlanId !== newPlanId) {
            if (newPriceId) {
                await provisionCredits(userId, newPriceId);
            }
            await sendTemplateEmailForUser(userId, 'plan-upgraded', {
                planName: newPlanInfo?.planName || 'your selected plan',
                loginUrl: userDashboardUrl()
            }, teamId || null);
        }
    }
    catch (error) {
        console.error('Error handling subscription updated:', error);
        throw error;
    }
}
/**
 * Handle trial will end event
 */
async function handleTrialWillEnd(subscription) {
    try {
        // Get the subscription from Firestore
        const subscriptionDoc = await admin.firestore()
            .collection('subscriptions')
            .doc(subscription.id)
            .get();
        if (!subscriptionDoc.exists) {
            console.error(`Subscription ${subscription.id} not found in Firestore`);
            return;
        }
        const subscriptionData = subscriptionDoc.data();
        const userId = subscriptionData?.userId;
        const teamId = subscription.metadata?.teamId || subscriptionData?.teamId;
        if (!userId) {
            console.error(`No user ID found for subscription ${subscription.id}`);
            return;
        }
        // Update the user document to indicate trial is ending
        await admin.firestore().collection('users').doc(userId).update({
            trialEndingSoon: true,
            trialEndDate: subscription.trial_end,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Create a notification for the user about trial ending
        await admin.firestore().collection('notifications').add({
            userId,
            type: 'trial_ending',
            title: 'Your trial is ending soon',
            message: 'Your 14-day trial will end in 3 days. Upgrade now to continue using all features.',
            read: false,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            data: {
                subscriptionId: subscription.id,
                trialEnd: subscription.trial_end,
                planId: resolveSubscriptionItems(subscription, getMeteredPriceId() || null).planPriceId
            }
        });
        console.info(`Trial ending notification created for user ${userId}, subscription ${subscription.id}`);
        if (subscription.trial_end) {
            await sendTemplateEmailForUser(userId, 'trial-ending-3d', {
                trialEndsAt: new Date(subscription.trial_end * 1000).toISOString(),
                upgradeUrl: `${(0, emails_1.getEmailContext)().appBaseUrl}/checkout`
            }, teamId || null);
        }
    }
    catch (error) {
        console.error('Error handling trial will end:', error);
        throw error;
    }
}
/**
 * Handle subscription deleted event
 */
async function handleSubscriptionDeleted(subscription, eventCreated) {
    try {
        // Get the subscription from Firestore
        const subscriptionDoc = await admin.firestore()
            .collection('subscriptions')
            .doc(subscription.id)
            .get();
        if (!subscriptionDoc.exists) {
            console.error(`Subscription ${subscription.id} not found in Firestore`);
            return;
        }
        const subscriptionData = subscriptionDoc.data();
        const userId = subscriptionData?.userId;
        const teamId = subscription.metadata?.teamId || subscriptionData?.teamId;
        if (!userId) {
            console.error(`No user ID found for subscription ${subscription.id}`);
            return;
        }
        // Update the subscription in Firestore
        await admin.firestore().collection('subscriptions').doc(subscription.id).update({
            status: 'canceled',
            subscriptionItemId: null,
            aiUsageSubscriptionItemId: null,
            currentPeriodStart: null,
            currentPeriodEnd: null,
            cancelAtPeriodEnd: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Update the user document
        await admin.firestore().collection('users').doc(userId).update({
            subscriptionStatus: 'canceled',
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        if (teamId) {
            await updateTeamFromStripeEvent(teamId, eventCreated, {
                subscriptionStatus: 'canceled',
                subscriptionItemId: null,
                aiUsageSubscriptionItemId: null,
                trialStatus: 'ended',
                planType: null,
                subscriptionPlan: null,
                subscriptionPlanName: null,
                isYearlyBilling: false,
                currentPeriodStart: null,
                currentPeriodEnd: null,
                includedResolutions: 0,
                trialGateCompleted: false,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            await deactivateAiRoutingForTeam(teamId);
        }
        await admin.firestore().collection('users').doc(userId).update({
            currentPlan: null,
            currentPlanName: null,
            isYearlyBilling: false,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        const accessEndsAtTs = subscription.current_period_end ||
            subscription.cancel_at ||
            subscription.canceled_at ||
            null;
        await sendTemplateEmailForUser(userId, 'subscription-canceled', {
            accessEndsAt: accessEndsAtTs ? new Date(accessEndsAtTs * 1000).toISOString() : '',
            reactivateUrl: `${(0, emails_1.getEmailContext)().appBaseUrl}/checkout`
        }, teamId || null);
    }
    catch (error) {
        console.error('Error handling subscription deleted:', error);
        throw error;
    }
}
/**
 * Handle invoice payment succeeded event
 */
async function handleInvoicePaymentSucceeded(invoice, stripeClient = (0, stripe_1.getStripe)()) {
    try {
        const stripe = stripeClient;
        // Only process subscription invoices
        if (!invoice.subscription) {
            return;
        }
        // Get the subscription
        const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
        // Get the subscription from Firestore
        const subscriptionDoc = await admin.firestore()
            .collection('subscriptions')
            .doc(subscription.id)
            .get();
        if (!subscriptionDoc.exists) {
            console.error(`Subscription ${subscription.id} not found in Firestore`);
            return;
        }
        const subscriptionData = subscriptionDoc.data();
        const userId = subscriptionData?.userId;
        if (!userId) {
            console.error(`No user ID found for subscription ${subscription.id}`);
            return;
        }
        // Store the invoice in Firestore
        await admin.firestore().collection('invoices').doc(invoice.id).set({
            id: invoice.id,
            userId,
            subscriptionId: subscription.id,
            amount: invoice.amount_paid,
            currency: invoice.currency,
            status: invoice.status,
            paidAt: invoice.status === 'paid' ? admin.firestore.FieldValue.serverTimestamp() : null,
            createdAt: invoice.created,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // If this is a renewal, refresh the credits
        if (invoice.billing_reason === 'subscription_cycle') {
            const planPriceId = resolveSubscriptionItems(subscription, getMeteredPriceId() || null).planPriceId;
            if (planPriceId) {
                await provisionCredits(userId, planPriceId);
            }
        }
        const planPriceId = resolveSubscriptionItems(subscription, getMeteredPriceId() || null).planPriceId;
        const planInfo = planPriceId ? getPlanInfoFromPrice(planPriceId) : null;
        await sendTemplateEmailForUser(userId, 'payment-success', {
            planName: planInfo?.planName || subscriptionData?.planId || 'Adealo subscription',
            amount: centsToMajor(invoice.amount_paid ?? invoice.amount_due),
            currency: (invoice.currency || 'usd').toUpperCase(),
            invoiceNumber: invoice.number || invoice.id,
            billingUrl: (0, emails_1.getEmailContext)().settingsUrl,
            invoiceUrl: invoice.hosted_invoice_url || invoice.invoice_pdf || (0, emails_1.getEmailContext)().settingsUrl
        }, subscriptionData?.teamId || null);
    }
    catch (error) {
        console.error('Error handling invoice payment succeeded:', error);
        throw error;
    }
}
/**
 * Handle invoice payment failed event
 */
async function handleInvoicePaymentFailed(invoice, stripeClient = (0, stripe_1.getStripe)()) {
    try {
        const stripe = stripeClient;
        // Only process subscription invoices
        if (!invoice.subscription) {
            return;
        }
        // Get the subscription
        const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
        // Get the subscription from Firestore
        const subscriptionDoc = await admin.firestore()
            .collection('subscriptions')
            .doc(subscription.id)
            .get();
        if (!subscriptionDoc.exists) {
            console.error(`Subscription ${subscription.id} not found in Firestore`);
            return;
        }
        const subscriptionData = subscriptionDoc.data();
        const userId = subscriptionData?.userId;
        if (!userId) {
            console.error(`No user ID found for subscription ${subscription.id}`);
            return;
        }
        // Store the invoice in Firestore
        await admin.firestore().collection('invoices').doc(invoice.id).set({
            id: invoice.id,
            userId,
            subscriptionId: subscription.id,
            amount: invoice.amount_due,
            currency: invoice.currency,
            status: invoice.status,
            paidAt: null,
            createdAt: invoice.created,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Update the user document to reflect the payment failure
        await admin.firestore().collection('users').doc(userId).update({
            paymentFailed: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        const planPriceId = resolveSubscriptionItems(subscription, getMeteredPriceId() || null).planPriceId;
        const planInfo = planPriceId ? getPlanInfoFromPrice(planPriceId) : null;
        const last4 = await resolveCardLast4FromInvoice(invoice, stripe);
        await sendTemplateEmailForUser(userId, 'payment-failed', {
            planName: planInfo?.planName || subscriptionData?.planId || 'Adealo subscription',
            amount: centsToMajor(invoice.amount_due ?? invoice.amount_paid),
            currency: (invoice.currency || 'usd').toUpperCase(),
            last4,
            billingUrl: (0, emails_1.getEmailContext)().settingsUrl
        }, subscriptionData?.teamId || null);
    }
    catch (error) {
        console.error('Error handling invoice payment failed:', error);
        throw error;
    }
}
/**
 * Handle payment intent succeeded event
 */
async function handlePaymentIntentSucceeded(paymentIntent) {
    try {
        console.info(`Payment intent succeeded: ${paymentIntent.id}`);
        // If this payment intent is not associated with a customer, we can't do much with it
        if (!paymentIntent.customer) {
            console.info(`Payment intent ${paymentIntent.id} not associated with a customer`);
            return;
        }
        // Find the user with this customer ID
        const querySnapshot = await admin.firestore()
            .collection('users')
            .where('stripeCustomerId', '==', paymentIntent.customer)
            .get();
        if (querySnapshot.empty) {
            console.error(`No user found for customer ${paymentIntent.customer}`);
            return;
        }
        const userId = querySnapshot.docs[0].id;
        // Store the payment intent in Firestore
        await admin.firestore().collection('payments').doc(paymentIntent.id).set({
            id: paymentIntent.id,
            userId,
            customerId: paymentIntent.customer,
            amount: paymentIntent.amount,
            currency: paymentIntent.currency,
            status: paymentIntent.status,
            paymentMethod: paymentIntent.payment_method,
            createdAt: paymentIntent.created,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Update the user document to reflect the successful payment
        await admin.firestore().collection('users').doc(userId).update({
            paymentFailed: false,
            lastPaymentDate: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    }
    catch (error) {
        console.error('Error handling payment intent succeeded:', error);
        throw error;
    }
}
/**
 * Handle payment intent failed event
 */
async function handlePaymentIntentFailed(paymentIntent) {
    try {
        console.info(`Payment intent failed: ${paymentIntent.id}`);
        // If this payment intent is not associated with a customer, we can't do much with it
        if (!paymentIntent.customer) {
            console.info(`Payment intent ${paymentIntent.id} not associated with a customer`);
            return;
        }
        // Find the user with this customer ID
        const querySnapshot = await admin.firestore()
            .collection('users')
            .where('stripeCustomerId', '==', paymentIntent.customer)
            .get();
        if (querySnapshot.empty) {
            console.error(`No user found for customer ${paymentIntent.customer}`);
            return;
        }
        const userId = querySnapshot.docs[0].id;
        // Store the payment intent in Firestore
        await admin.firestore().collection('payments').doc(paymentIntent.id).set({
            id: paymentIntent.id,
            userId,
            customerId: paymentIntent.customer,
            amount: paymentIntent.amount,
            currency: paymentIntent.currency,
            status: paymentIntent.status,
            paymentMethod: paymentIntent.payment_method,
            error: paymentIntent.last_payment_error,
            createdAt: paymentIntent.created,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Update the user document to reflect the failed payment
        await admin.firestore().collection('users').doc(userId).update({
            paymentFailed: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    }
    catch (error) {
        console.error('Error handling payment intent failed:', error);
        throw error;
    }
}
/**
 * Handle customer created event
 */
async function handleCustomerCreated(customer) {
    try {
        console.info(`Customer created: ${customer.id}`);
        // Check if this customer is already associated with a user
        const querySnapshot = await admin.firestore()
            .collection('users')
            .where('stripeCustomerId', '==', customer.id)
            .get();
        if (!querySnapshot.empty) {
            console.info(`Customer ${customer.id} already associated with a user`);
            return;
        }
        // If the customer has an email, try to find a user with that email
        if (customer.email) {
            const userQuerySnapshot = await admin.firestore()
                .collection('users')
                .where('email', '==', customer.email)
                .get();
            if (!userQuerySnapshot.empty) {
                const userId = userQuerySnapshot.docs[0].id;
                // Update the user document with the customer ID
                await admin.firestore().collection('users').doc(userId).update({
                    stripeCustomerId: customer.id,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                });
                console.info(`Associated customer ${customer.id} with user ${userId}`);
            }
            else {
                console.info(`No user found with email ${customer.email}`);
            }
        }
    }
    catch (error) {
        console.error('Error handling customer created:', error);
        throw error;
    }
}
/**
 * Handle checkout session completed event
 */
async function handleCheckoutSessionCompleted(session) {
    try {
        console.info(`Checkout session completed: ${session.id}`);
        // If this is a subscription checkout, the subscription will be handled by the subscription created event
        if (session.mode === 'subscription') {
            console.info(`Checkout session ${session.id} is for a subscription`);
            return;
        }
        // If this is a one-time payment, we need to handle it here
        if (session.mode === 'payment') {
            // Get the customer ID
            const customerId = session.customer;
            // Find the user with this customer ID
            const querySnapshot = await admin.firestore()
                .collection('users')
                .where('stripeCustomerId', '==', customerId)
                .get();
            if (querySnapshot.empty) {
                console.error(`No user found for customer ${customerId}`);
                return;
            }
            const userId = querySnapshot.docs[0].id;
            // Store the payment in Firestore
            await admin.firestore().collection('payments').doc(session.id).set({
                id: session.id,
                userId,
                customerId,
                amount: session.amount_total,
                currency: session.currency,
                status: 'succeeded',
                paymentMethod: session.payment_method,
                createdAt: Math.floor(Date.now() / 1000),
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            // Update the user document to reflect the successful payment
            await admin.firestore().collection('users').doc(userId).update({
                paymentFailed: false,
                lastPaymentDate: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
    }
    catch (error) {
        console.error('Error handling checkout session completed:', error);
        throw error;
    }
}
exports.trialLifecycleEmailSweep = (0, scheduler_1.onSchedule)({
    schedule: 'every 1 hours',
    region: 'us-central1',
    secrets: [emails_1.resendApiKey]
}, async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const within24hStart = nowSec + (23 * 60 * 60);
    const within24hEnd = nowSec + (25 * 60 * 60);
    const subscriptionsSnap = await admin.firestore()
        .collection('subscriptions')
        .where('status', '==', 'trialing')
        .get();
    for (const docSnap of subscriptionsSnap.docs) {
        const data = docSnap.data() || {};
        const userId = data.userId;
        const trialEnd = data.trialEnd;
        if (!userId || typeof trialEnd !== 'number')
            continue;
        const updates = {};
        if (trialEnd >= within24hStart && trialEnd <= within24hEnd && !data.trialEnding24hEmailSentAt) {
            await sendTemplateEmailForUser(userId, 'trial-ending-24h', {
                trialEndsAt: new Date(trialEnd * 1000).toISOString(),
                upgradeUrl: `${(0, emails_1.getEmailContext)().appBaseUrl}/checkout`
            }, data.teamId || null);
            updates.trialEnding24hEmailSentAt = admin.firestore.FieldValue.serverTimestamp();
        }
        if (trialEnd <= nowSec && !data.trialExpiredEmailSentAt) {
            await sendTemplateEmailForUser(userId, 'trial-expired', {
                upgradeUrl: `${(0, emails_1.getEmailContext)().appBaseUrl}/checkout`
            }, data.teamId || null);
            updates.trialExpiredEmailSentAt = admin.firestore.FieldValue.serverTimestamp();
        }
        if (Object.keys(updates).length > 0) {
            await docSnap.ref.set(updates, { merge: true });
        }
    }
});
async function updateTeamFromStripeEvent(teamId, eventCreated, updates) {
    const teamRef = admin.firestore().collection('teams').doc(teamId);
    if (!eventCreated) {
        await teamRef.set(updates, { merge: true });
        return;
    }
    const teamDoc = await teamRef.get();
    const teamData = teamDoc.data();
    const lastEventCreated = teamData?.stripeEventCreatedAt;
    if (lastEventCreated && lastEventCreated >= eventCreated) {
        return;
    }
    await teamRef.set({
        ...updates,
        stripeEventCreatedAt: eventCreated
    }, { merge: true });
}
/**
 * Update subscription and team data based on the subscription plan
 * Workspace-based plans with credit provisioning
 */
async function provisionCredits(userId, priceId) {
    try {
        // Map Stripe price IDs to plan information
        const planInfo = getPlanInfoFromPrice(priceId);
        if (!planInfo) {
            console.error(`Unknown price ID: ${priceId}`);
            return;
        }
        // Get the user's team ID
        const teamId = await (0, teamCredits_1.getUserTeamId)(userId);
        if (teamId) {
            // Update team subscription information
            await admin.firestore().collection('teams').doc(teamId).update({
                subscriptionPlan: planInfo.planId,
                subscriptionPlanName: planInfo.planName,
                isYearlyBilling: planInfo.isYearly,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            console.info(`Updated team ${teamId} with plan ${planInfo.planName} (${planInfo.isYearly ? 'yearly' : 'monthly'})`);
        }
        // Update user subscription information
        await admin.firestore().collection('users').doc(userId).update({
            currentPlan: planInfo.planId,
            currentPlanName: planInfo.planName,
            isYearlyBilling: planInfo.isYearly,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.info(`Updated user ${userId} with plan ${planInfo.planName} (${planInfo.isYearly ? 'yearly' : 'monthly'})`);
    }
    catch (error) {
        console.error('Error updating subscription data:', error);
        throw error;
    }
}
//# sourceMappingURL=webhooks.js.map
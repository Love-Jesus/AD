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
exports.getPaymentMethods = exports.updateSubscription = exports.cancelSubscription = exports.createPaymentIntent = exports.createTrialSubscription = exports.createSubscription = exports.getStripePublishableKey = void 0;
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const stripe_1 = require("./stripe");
const billing_auth_1 = require("./billing-auth");
const audit_1 = require("../../audit");
const plan_normalization_1 = require("../../utils/plan-normalization");
const stripePublishableKey = (0, params_1.defineSecret)('STRIPE_PUBLISHABLE_KEY');
const stripePriceCore = (0, params_1.defineSecret)('STRIPE_PRICE_CORE');
const stripePriceAutonomous = (0, params_1.defineSecret)('STRIPE_PRICE_AUTONOMOUS');
const stripePriceAiResolutionMetered = (0, params_1.defineSecret)('STRIPE_PRICE_AI_RESOLUTION_METERED');
const stripeSecretKey = (0, params_1.defineSecret)('STRIPE_SECRET_KEY');
const PLAN_BY_PRICE_ID = {
    // Core
    'price_1SwmW4EBIUk1LmiVIlQPRYRd': { planId: 'core', planName: 'Core', isYearly: false },
    'price_1SwmW4EBIUk1LmiVFgdQcFW5': { planId: 'core', planName: 'Core', isYearly: true },
    // Autonomous
    'price_1SwmZoEBIUk1LmiVgqj30UTb': { planId: 'autonomous', planName: 'Autonomous', isYearly: false },
    'price_1SwmZoEBIUk1LmiVzghekL5I': { planId: 'autonomous', planName: 'Autonomous', isYearly: true }
};
const resolvePlanInfoFromPrice = (priceId) => {
    if (PLAN_BY_PRICE_ID[priceId])
        return PLAN_BY_PRICE_ID[priceId];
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
const toHttpsError = (error, fallbackMessage) => {
    if (error instanceof https_1.HttpsError)
        return error;
    const message = error?.message;
    return new https_1.HttpsError('internal', message || fallbackMessage);
};
const planIncludesMeteredUsage = (planId) => (0, plan_normalization_1.hasAiIncludedPlan)(planId);
const resolveStripeItemIds = (subscription, meteredPriceId) => {
    const items = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
    const metered = meteredPriceId
        ? items.find((item) => item?.price?.id === meteredPriceId) || null
        : null;
    const planItem = items.find((item) => {
        const itemPriceId = item?.price?.id;
        return Boolean(itemPriceId && resolvePlanInfoFromPrice(itemPriceId));
    }) ||
        (items.length > 0 ? items[0] : null);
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
        planPriceId: planItem?.price?.id || null,
        planItemId: planItem?.id || null,
        meteredItemId: metered?.id || null,
        currentPeriodStart,
        currentPeriodEnd
    };
};
exports.getStripePublishableKey = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripePublishableKey] }, async () => {
    const key = stripePublishableKey.value();
    if (!key) {
        throw new https_1.HttpsError('failed-precondition', 'Stripe publishable key is not configured.');
    }
    return { publishableKey: key };
});
/**
 * Create a subscription for a user
 */
exports.createSubscription = (0, https_1.onCall)({
    enforceAppCheck: true,
    secrets: [stripePriceCore, stripePriceAutonomous, stripePriceAiResolutionMetered, stripeSecretKey]
}, async (request) => {
    const stripe = (0, stripe_1.getStripe)();
    // Check if the user is authenticated
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { priceId, paymentMethodId, isYearly, trialDays = 14, 
    // Additional billing information
    name, email, companyName, invoiceEmail, taxId, billingAddress } = request.data;
    if (!priceId) {
        throw new https_1.HttpsError('invalid-argument', 'The function must be called with priceId.');
    }
    try {
        const db = admin.firestore();
        // Resolve team context and enforce billing admin permissions
        const userId = request.auth.uid;
        const { teamId, teamData } = await (0, billing_auth_1.getBillingContext)(userId);
        const existingStatus = teamData.subscriptionStatus;
        if (teamData.subscriptionId &&
            ['trialing', 'active', 'past_due', 'unpaid', 'incomplete'].includes(existingStatus)) {
            throw new https_1.HttpsError('failed-precondition', 'This workspace already has an active subscription.');
        }
        // Get the user from Firestore
        const userDoc = await db
            .collection('users')
            .doc(userId)
            .get();
        if (!userDoc.exists) {
            throw new https_1.HttpsError('not-found', 'User not found.');
        }
        const userData = userDoc.data();
        let customerId = userData?.stripeCustomerId;
        const planInfo = resolvePlanInfoFromPrice(priceId);
        if (!planInfo) {
            throw new https_1.HttpsError('invalid-argument', 'Unknown Stripe price ID.');
        }
        // Prepare customer data with additional information
        const customerData = {
            email: email || request.auth.token?.email || undefined,
            name: name,
            metadata: {
                firebaseUID: userId,
                teamId,
                planType: planInfo.planId
            }
        };
        // Add company information if provided
        if (companyName) {
            customerData.metadata.company_name = companyName;
        }
        // Add tax ID if provided
        if (taxId) {
            customerData.tax_id_data = [
                {
                    type: 'eu_vat', // Default to EU VAT, can be expanded based on country
                    value: taxId
                }
            ];
        }
        // Add billing address if provided
        if (billingAddress) {
            customerData.address = {
                line1: billingAddress.line1,
                line2: billingAddress.line2 || undefined,
                city: billingAddress.city,
                state: billingAddress.state,
                postal_code: billingAddress.postalCode,
                country: billingAddress.country
            };
        }
        // If the user doesn't have a Stripe customer ID, create one
        if (!customerId) {
            const customer = await stripe.customers.create(customerData);
            customerId = customer.id;
            // Update the user document with the Stripe customer ID
            await db
                .collection('users')
                .doc(userId)
                .update({
                stripeCustomerId: customerId
            });
        }
        else {
            // Update existing customer with new information
            await stripe.customers.update(customerId, customerData);
        }
        // Handle payment method if provided (for immediate payment)
        if (paymentMethodId) {
            // Attach the payment method to the customer
            await stripe.paymentMethods.attach(paymentMethodId, {
                customer: customerId
            });
            // Set the payment method as the default
            await stripe.customers.update(customerId, {
                invoice_settings: {
                    default_payment_method: paymentMethodId
                }
            });
        }
        // Set invoice email if provided
        if (invoiceEmail) {
            await stripe.customers.update(customerId, {
                email: invoiceEmail, // This will be used for invoices
                metadata: {
                    ...customerData.metadata,
                    account_email: email || request.auth.token?.email, // Keep original email in metadata
                    invoice_email: invoiceEmail
                }
            });
        }
        // Prepare subscription creation parameters
        const meteredPriceId = stripePriceAiResolutionMetered.value() || process.env.STRIPE_PRICE_AI_RESOLUTION_METERED || '';
        const shouldAttachMetered = planIncludesMeteredUsage(planInfo.planId) && Boolean(meteredPriceId);
        const subscriptionItems = [
            {
                price: priceId,
                quantity: 1
            },
            ...(shouldAttachMetered
                ? [
                    {
                        price: meteredPriceId,
                        quantity: 1
                    }
                ]
                : [])
        ];
        const subscriptionParams = {
            customer: customerId,
            items: subscriptionItems,
            metadata: {
                firebaseUID: userId,
                teamId,
                planType: planInfo.planId,
                planName: planInfo.planName,
                billing_cycle: planInfo.isYearly ? 'yearly' : 'monthly',
                ai_usage_metered_price_id: shouldAttachMetered ? meteredPriceId : ''
            }
        };
        // Add trial period for paid plans (14-day trial)
        if (trialDays > 0) {
            subscriptionParams.trial_period_days = trialDays;
        }
        // Configure payment behavior based on whether we have a payment method
        if (paymentMethodId) {
            subscriptionParams.payment_settings = {
                save_default_payment_method: 'on_subscription',
                payment_method_types: ['card']
            };
            if (trialDays > 0) {
                // Trial with card on file (no immediate charge)
                subscriptionParams.payment_behavior = 'allow_incomplete';
            }
            else {
                // Immediate charge
                subscriptionParams.payment_behavior = 'default_incomplete';
                subscriptionParams.expand = ['latest_invoice.payment_intent'];
            }
        }
        else {
            subscriptionParams.payment_behavior = 'allow_incomplete';
        }
        // Create the subscription
        const subscription = await stripe.subscriptions.create(subscriptionParams);
        // Store additional billing information in Firestore
        await db
            .collection('billingProfiles')
            .doc(userId)
            .set({
            name,
            email: email || request.auth.token?.email,
            companyName: companyName || null,
            invoiceEmail: invoiceEmail || null,
            taxId: taxId || null,
            billingAddress: billingAddress || null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        const itemRefs = resolveStripeItemIds(subscription, shouldAttachMetered ? meteredPriceId : null);
        await db.collection('teams').doc(teamId).set({
            subscriptionId: subscription.id,
            subscriptionStatus: subscription.status,
            stripeCustomerId: customerId,
            subscriptionItemId: itemRefs.planItemId,
            aiUsageSubscriptionItemId: itemRefs.meteredItemId,
            trialEnd: subscription.trial_end,
            trialStatus: subscription.status === 'trialing' ? 'active' : 'ended',
            trialGateCompleted: true,
            planType: planInfo.planId,
            isYearlyBilling: planInfo.isYearly,
            currentPeriodStart: itemRefs.currentPeriodStart,
            currentPeriodEnd: itemRefs.currentPeriodEnd,
            includedResolutions: planIncludesMeteredUsage(planInfo.planId) ? 500 : 0,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        await (0, audit_1.writeAuditEvent)({
            teamId,
            type: 'billing.subscription.created',
            actorUserId: userId,
            targetId: subscription.id,
            diffSummary: `plan=${planInfo.planId}, yearly=${planInfo.isYearly ? 'true' : 'false'}`
        });
        // Return the subscription ID and client secret
        const latestInvoice = subscription.latest_invoice;
        const paymentIntent = latestInvoice?.payment_intent;
        return {
            subscriptionId: subscription.id,
            clientSecret: paymentIntent?.client_secret || null
        };
    }
    catch (error) {
        console.error('Error creating subscription:', error);
        throw toHttpsError(error, 'An error occurred while creating the subscription');
    }
});
/**
 * Create a trial subscription for new users (14-day trial)
 */
exports.createTrialSubscription = (0, https_1.onCall)({
    enforceAppCheck: true,
    secrets: [stripePriceCore, stripePriceAutonomous, stripePriceAiResolutionMetered, stripeSecretKey]
}, async (request) => {
    const stripe = (0, stripe_1.getStripe)();
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { planType, trialStartTrigger, widgetId } = request.data || {};
    try {
        const userId = request.auth.uid;
        const db = admin.firestore();
        const { teamId, teamData } = await (0, billing_auth_1.getBillingContext)(userId);
        const teamRef = db.collection('teams').doc(teamId);
        const existingStatus = teamData.subscriptionStatus;
        if (teamData.subscriptionId &&
            ['trialing', 'active', 'past_due', 'unpaid', 'incomplete'].includes(existingStatus)) {
            throw new https_1.HttpsError('failed-precondition', 'This workspace already has an active subscription.');
        }
        if (teamData.subscriptionId) {
            // Stale/canceled subscriptions should not block creating a fresh trial.
            await teamRef.update({
                subscriptionId: null,
                subscriptionItemId: null,
                aiUsageSubscriptionItemId: null,
                subscriptionStatus: 'inactive',
                trialStatus: 'ended',
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        const normalizedTeamPlan = (0, plan_normalization_1.normalizePlanType)(teamData.planType);
        const normalizedRequestedPlan = (0, plan_normalization_1.normalizePlanType)(typeof planType === 'string' ? planType : null);
        const resolvedPlanType = normalizedTeamPlan || normalizedRequestedPlan || 'core';
        const corePriceId = stripePriceCore.value() || process.env.STRIPE_PRICE_CORE || 'price_1SwmW4EBIUk1LmiVIlQPRYRd';
        const autonomousPriceId = stripePriceAutonomous.value() || process.env.STRIPE_PRICE_AUTONOMOUS || 'price_1SwmZoEBIUk1LmiVgqj30UTb';
        const agencyPriceId = process.env.STRIPE_PRICE_AGENCY || autonomousPriceId;
        const meteredPriceId = stripePriceAiResolutionMetered.value() || process.env.STRIPE_PRICE_AI_RESOLUTION_METERED || '';
        const priceId = resolvedPlanType === 'core'
            ? corePriceId
            : resolvedPlanType === 'agency'
                ? agencyPriceId
                : autonomousPriceId;
        const shouldAttachMetered = planIncludesMeteredUsage(resolvedPlanType) && Boolean(meteredPriceId);
        const userDoc = await db.collection('users').doc(userId).get();
        if (!userDoc.exists) {
            throw new https_1.HttpsError('not-found', 'User not found.');
        }
        const userData = userDoc.data() || {};
        let customerId = teamData.stripeCustomerId || userData.stripeCustomerId;
        const customerData = {
            email: request.auth.token?.email || userData.email || undefined,
            name: userData.displayName,
            metadata: {
                firebaseUID: userId,
                teamId,
                trial_user: 'true'
            }
        };
        if (teamData.companyName) {
            customerData.metadata.company_name = teamData.companyName;
        }
        if (!customerId) {
            const customer = await stripe.customers.create(customerData);
            customerId = customer.id;
            await Promise.all([
                teamRef.update({
                    stripeCustomerId: customerId,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                }),
                db.collection('users').doc(userId).update({
                    stripeCustomerId: customerId,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                })
            ]);
        }
        else {
            await stripe.customers.update(customerId, customerData);
        }
        await teamRef.update({
            planType: resolvedPlanType,
            trialStatus: 'pending',
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        const idempotencyKey = `trial_${teamId}`;
        const subscription = await stripe.subscriptions.create({
            customer: customerId,
            items: [
                {
                    price: priceId,
                    quantity: 1
                },
                ...(shouldAttachMetered
                    ? [
                        {
                            price: meteredPriceId,
                            quantity: 1
                        }
                    ]
                    : [])
            ],
            trial_period_days: 14,
            payment_behavior: 'allow_incomplete',
            metadata: {
                firebaseUID: userId,
                teamId,
                planType: resolvedPlanType,
                widgetId: widgetId || '',
                trial_start_trigger: trialStartTrigger || '',
                ai_usage_metered_price_id: shouldAttachMetered ? meteredPriceId : ''
            }
        }, { idempotencyKey });
        const itemRefs = resolveStripeItemIds(subscription, shouldAttachMetered ? meteredPriceId : null);
        const currentPeriodStart = itemRefs.currentPeriodStart;
        const currentPeriodEnd = itemRefs.currentPeriodEnd;
        await db.collection('subscriptions').doc(subscription.id).set({
            id: subscription.id,
            teamId,
            userId,
            customerId,
            status: subscription.status,
            planId: resolvedPlanType,
            priceId,
            planType: resolvedPlanType,
            widgetId: widgetId || null,
            subscriptionItemId: itemRefs.planItemId,
            aiUsageSubscriptionItemId: itemRefs.meteredItemId,
            currentPeriodStart,
            currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            trialEnd: subscription.trial_end,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        await teamRef.update({
            subscriptionId: subscription.id,
            subscriptionStatus: subscription.status,
            subscriptionItemId: itemRefs.planItemId,
            aiUsageSubscriptionItemId: itemRefs.meteredItemId,
            trialEnd: subscription.trial_end,
            trialGateCompleted: true,
            planType: resolvedPlanType,
            stripeCustomerId: customerId,
            trialStatus: subscription.status === 'trialing' ? 'active' : 'pending',
            currentPeriodStart,
            currentPeriodEnd,
            includedResolutions: planIncludesMeteredUsage(resolvedPlanType) ? 500 : 0,
            trialStartTrigger: trialStartTrigger || teamData.trialStartTrigger || null,
            trialStartedAt: trialStartTrigger
                ? admin.firestore.FieldValue.serverTimestamp()
                : teamData.trialStartedAt || null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return {
            subscriptionId: subscription.id,
            trialEnd: subscription.trial_end,
            status: subscription.status
        };
    }
    catch (error) {
        console.error('Error creating trial subscription:', error);
        throw toHttpsError(error, 'An error occurred while creating the trial subscription');
    }
});
/**
 * Create a payment intent
 */
exports.createPaymentIntent = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey] }, async (request) => {
    const stripe = (0, stripe_1.getStripe)();
    // Check if the user is authenticated
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { amount, currency = 'usd' } = request.data;
    if (!amount) {
        throw new https_1.HttpsError('invalid-argument', 'The function must be called with an amount.');
    }
    try {
        const { teamId } = await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new https_1.HttpsError('not-found', 'User not found.');
        }
        const userData = userDoc.data();
        let customerId = userData?.stripeCustomerId;
        // If the user doesn't have a Stripe customer ID, create one
        if (!customerId) {
            const customer = await stripe.customers.create({
                email: request.auth.token?.email || undefined,
                metadata: {
                    firebaseUID: request.auth.uid
                }
            });
            customerId = customer.id;
            // Update the user document with the Stripe customer ID
            await admin.firestore()
                .collection('users')
                .doc(request.auth.uid)
                .update({
                stripeCustomerId: customerId
            });
        }
        // Create the payment intent
        const paymentIntent = await stripe.paymentIntents.create({
            amount,
            currency,
            customer: customerId,
            payment_method_types: ['card']
        });
        // Return the client secret
        return {
            clientSecret: paymentIntent.client_secret
        };
    }
    catch (error) {
        console.error('Error creating payment intent:', error);
        throw toHttpsError(error, 'An error occurred while creating the payment intent');
    }
});
/**
 * Cancel a subscription
 */
exports.cancelSubscription = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey] }, async (request) => {
    const stripe = (0, stripe_1.getStripe)();
    // Check if the user is authenticated
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { subscriptionId } = request.data;
    if (!subscriptionId) {
        throw new https_1.HttpsError('invalid-argument', 'The function must be called with a subscriptionId.');
    }
    try {
        const { teamId } = await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the subscription from Stripe
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new https_1.HttpsError('not-found', 'User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        // Check if the subscription belongs to the user
        if (subscription.customer !== customerId) {
            throw new https_1.HttpsError('permission-denied', 'The subscription does not belong to the authenticated user.');
        }
        // Cancel the subscription at the end of the current period
        await stripe.subscriptions.update(subscriptionId, {
            cancel_at_period_end: true
        });
        // Update the subscription in Firestore
        await admin.firestore()
            .collection('subscriptions')
            .doc(subscriptionId)
            .update({
            cancelAtPeriodEnd: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        await (0, audit_1.writeAuditEvent)({
            teamId,
            type: 'billing.subscription.cancel_requested',
            actorUserId: request.auth.uid,
            targetId: subscriptionId,
            diffSummary: 'cancel_at_period_end=true'
        });
        return { success: true };
    }
    catch (error) {
        console.error('Error canceling subscription:', error);
        throw toHttpsError(error, 'An error occurred while canceling the subscription');
    }
});
/**
 * Update a subscription
 */
exports.updateSubscription = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey, stripePriceAiResolutionMetered] }, async (request) => {
    const stripe = (0, stripe_1.getStripe)();
    // Check if the user is authenticated
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { subscriptionId, newPriceId } = request.data;
    if (!subscriptionId || !newPriceId) {
        throw new https_1.HttpsError('invalid-argument', 'The function must be called with subscriptionId and newPriceId.');
    }
    try {
        const { teamId } = await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the subscription from Stripe
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const planInfo = resolvePlanInfoFromPrice(newPriceId);
        if (!planInfo) {
            throw new https_1.HttpsError('invalid-argument', 'Unknown Stripe price ID.');
        }
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new https_1.HttpsError('not-found', 'User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        // Check if the subscription belongs to the user
        if (subscription.customer !== customerId) {
            throw new https_1.HttpsError('permission-denied', 'The subscription does not belong to the authenticated user.');
        }
        const meteredPriceId = stripePriceAiResolutionMetered.value() || process.env.STRIPE_PRICE_AI_RESOLUTION_METERED || '';
        const itemRefs = resolveStripeItemIds(subscription, meteredPriceId || null);
        const shouldUseMetered = planIncludesMeteredUsage(planInfo.planId) && Boolean(meteredPriceId);
        const itemUpdates = [];
        if (itemRefs.planItemId) {
            itemUpdates.push({
                id: itemRefs.planItemId,
                price: newPriceId
            });
        }
        else {
            itemUpdates.push({
                price: newPriceId,
                quantity: 1
            });
        }
        if (shouldUseMetered) {
            if (itemRefs.meteredItemId) {
                itemUpdates.push({
                    id: itemRefs.meteredItemId,
                    price: meteredPriceId,
                    quantity: 1
                });
            }
            else {
                itemUpdates.push({
                    price: meteredPriceId,
                    quantity: 1
                });
            }
        }
        else if (itemRefs.meteredItemId) {
            itemUpdates.push({
                id: itemRefs.meteredItemId,
                deleted: true
            });
        }
        const updatedSubscription = await stripe.subscriptions.update(subscriptionId, {
            items: itemUpdates,
            metadata: {
                ...subscription.metadata,
                planType: planInfo.planId,
                planName: planInfo.planName,
                billing_cycle: planInfo.isYearly ? 'yearly' : 'monthly',
                ai_usage_metered_price_id: shouldUseMetered ? meteredPriceId : ''
            }
        });
        const updatedItems = resolveStripeItemIds(updatedSubscription, shouldUseMetered ? meteredPriceId : null);
        await admin.firestore().collection('teams').doc(teamId).set({
            planType: planInfo.planId,
            subscriptionItemId: updatedItems.planItemId,
            aiUsageSubscriptionItemId: updatedItems.meteredItemId,
            currentPeriodStart: updatedItems.currentPeriodStart,
            currentPeriodEnd: updatedItems.currentPeriodEnd,
            includedResolutions: planIncludesMeteredUsage(planInfo.planId) ? 500 : 0,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        await admin.firestore().collection('subscriptions').doc(subscriptionId).set({
            planId: planInfo.planId,
            planType: planInfo.planId,
            priceId: newPriceId,
            subscriptionItemId: updatedItems.planItemId,
            aiUsageSubscriptionItemId: updatedItems.meteredItemId,
            currentPeriodStart: updatedItems.currentPeriodStart,
            currentPeriodEnd: updatedItems.currentPeriodEnd,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        await (0, audit_1.writeAuditEvent)({
            teamId,
            type: 'billing.subscription.updated',
            actorUserId: request.auth.uid,
            targetId: subscriptionId,
            diffSummary: `plan=${planInfo.planId}, yearly=${planInfo.isYearly ? 'true' : 'false'}`
        });
        return { success: true };
    }
    catch (error) {
        console.error('Error updating subscription:', error);
        throw toHttpsError(error, 'An error occurred while updating the subscription');
    }
});
/**
 * Get payment methods for a user
 */
exports.getPaymentMethods = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey] }, async (request) => {
    const stripe = (0, stripe_1.getStripe)();
    // Check if the user is authenticated
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    try {
        await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new https_1.HttpsError('not-found', 'User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        if (!customerId) {
            return [];
        }
        // Get the payment methods from Stripe
        const paymentMethods = await stripe.paymentMethods.list({
            customer: customerId,
            type: 'card'
        });
        return paymentMethods.data;
    }
    catch (error) {
        console.error('Error getting payment methods:', error);
        throw toHttpsError(error, 'An error occurred while getting payment methods');
    }
});
//# sourceMappingURL=functions.js.map
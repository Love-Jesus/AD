"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendAiUsageThresholdAlerts = exports.processAiResolutionUsageReporting = exports.recordAiResolutionUsageFromTransitionAudit = void 0;
const database_1 = require("firebase-functions/v2/database");
const v2_1 = require("firebase-functions/v2");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const params_1 = require("firebase-functions/params");
const app_1 = require("firebase-admin/app");
const database_2 = require("firebase-admin/database");
const firestore_1 = require("firebase-admin/firestore");
const crypto_1 = require("crypto");
const stripe_1 = require("./services/stripe/stripe");
const emails_1 = require("./emails");
const plan_normalization_1 = require("./utils/plan-normalization");
const stripeSecretKey = (0, params_1.defineSecret)('STRIPE_SECRET_KEY');
try {
    (0, app_1.initializeApp)();
}
catch {
    // already initialized
}
const db = (0, firestore_1.getFirestore)();
let databaseInstance = null;
const getRtdb = () => {
    if (!databaseInstance) {
        databaseInstance = (0, database_2.getDatabase)();
    }
    return databaseInstance;
};
const AI_USAGE_EVENTS_COLLECTION = 'aiResolutionUsageEvents';
const AI_USAGE_PERIODS_COLLECTION = 'teamAiUsagePeriods';
const ALERTS_SWEEP_BATCH = 120;
const USAGE_REPORT_BATCH = 200;
const INCLUDED_RESOLUTIONS_DEFAULT = 500;
const OVERAGE_EUR_PER_RESOLUTION = 0.49;
const METER_EVENT_NAME = 'ai_resolution';
const METER_EVENT_CUSTOMER_KEY = 'stripe_customer_id';
const METER_EVENT_VALUE_KEY = 'value';
const toNumberOrNull = (value) => {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        if (Number.isFinite(parsed))
            return parsed;
    }
    return null;
};
const planIncludesMeteredUsage = (planType) => (0, plan_normalization_1.hasAiIncludedPlan)(planType);
const isActiveMemberStatus = (status) => {
    if (!status)
        return true;
    return status !== 'removed' && status !== 'invited';
};
const hashKey = (value) => (0, crypto_1.createHash)('sha256').update(value).digest('hex');
const planLabel = (planType) => {
    if (planType === 'agency')
        return 'Agency';
    if (planType === 'autonomous')
        return 'Autonomous';
    if (planType === 'core')
        return 'Core';
    return 'Autonomous';
};
const loadTeamBillingState = async (teamId) => {
    const teamSnap = await db.collection('teams').doc(teamId).get();
    if (!teamSnap.exists)
        return null;
    const data = teamSnap.data() || {};
    const planType = (0, plan_normalization_1.normalizePlanType)(typeof data.planType === 'string' ? data.planType : null);
    const includedResolutionsRaw = toNumberOrNull(data.includedResolutions);
    const includedResolutions = planIncludesMeteredUsage(planType)
        ? includedResolutionsRaw ?? INCLUDED_RESOLUTIONS_DEFAULT
        : 0;
    return {
        teamId,
        planType,
        subscriptionStatus: typeof data.subscriptionStatus === 'string' ? data.subscriptionStatus : null,
        subscriptionId: typeof data.subscriptionId === 'string' ? data.subscriptionId : null,
        stripeCustomerId: typeof data.stripeCustomerId === 'string' ? data.stripeCustomerId : null,
        aiUsageSubscriptionItemId: typeof data.aiUsageSubscriptionItemId === 'string' ? data.aiUsageSubscriptionItemId : null,
        currentPeriodStart: toNumberOrNull(data.currentPeriodStart),
        currentPeriodEnd: toNumberOrNull(data.currentPeriodEnd),
        includedResolutions,
        ownerId: typeof data.ownerId === 'string' ? data.ownerId : null
    };
};
const resolveOverageEligibility = (billing) => {
    if (!planIncludesMeteredUsage(billing.planType)) {
        return { kind: 'non_billable', reason: 'plan_without_ai_overage' };
    }
    const status = billing.subscriptionStatus || 'unknown';
    if (status === 'trialing') {
        return { kind: 'non_billable', reason: 'trialing_non_billable' };
    }
    if (status === 'active') {
        if (billing.aiUsageSubscriptionItemId) {
            return { kind: 'eligible', reason: 'active_with_metered_item' };
        }
        return { kind: 'retryable', reason: 'missing_metered_subscription_item' };
    }
    if (status === 'past_due' || status === 'unpaid' || status === 'incomplete') {
        return { kind: 'retryable', reason: `subscription_${status}` };
    }
    if (status === 'canceled' || status === 'incomplete_expired' || status === 'paused') {
        return { kind: 'terminal', reason: `subscription_${status}` };
    }
    return { kind: 'retryable', reason: `subscription_${status}` };
};
const usagePeriodDocId = (teamId, periodStart, periodEnd) => `${teamId}_${periodStart}_${periodEnd}`;
const buildResolutionEventIdempotencyKey = (params) => `${params.teamId}:${params.conversationId}:${params.resolutionEventId}`;
const attachUsagePeriodAndCounters = async (eventRef, eventData, options = {}) => {
    const teamId = String(eventData.teamId || '').trim();
    if (!teamId)
        return eventData;
    const billing = await loadTeamBillingState(teamId);
    if (!billing) {
        await eventRef.set({
            status: 'failed_terminal',
            usageCounted: false,
            errorCode: 'team_not_found',
            errorMessage: 'Workspace not found for usage event.',
            updatedAt: firestore_1.FieldValue.serverTimestamp()
        }, { merge: true });
        const updated = await eventRef.get();
        return (updated.data() || eventData);
    }
    const hasEligibilitySnapshot = typeof eventData.billingEligibleAtEvent === 'boolean';
    const billingEligibleAtEvent = eventData.billingEligibleAtEvent === true;
    const billingEligibilityReasonAtEvent = typeof eventData.billingEligibilityReasonAtEvent === 'string' && eventData.billingEligibilityReasonAtEvent.trim()
        ? eventData.billingEligibilityReasonAtEvent.trim()
        : null;
    const snapshotSubscriptionId = typeof eventData.subscriptionIdAtEvent === 'string' && eventData.subscriptionIdAtEvent.trim()
        ? eventData.subscriptionIdAtEvent.trim()
        : null;
    const snapshotPeriodStart = toNumberOrNull(eventData.periodStartAtEvent);
    const snapshotPeriodEnd = toNumberOrNull(eventData.periodEndAtEvent);
    const snapshotPlanType = typeof eventData.planTypeAtEvent === 'string' ? eventData.planTypeAtEvent : null;
    const snapshotIncludedResolutions = toNumberOrNull(eventData.includedResolutionsAtEvent);
    const effectiveSubscriptionId = snapshotSubscriptionId || billing.subscriptionId;
    const effectivePeriodStart = snapshotPeriodStart ?? billing.currentPeriodStart;
    const effectivePeriodEnd = snapshotPeriodEnd ?? billing.currentPeriodEnd;
    const effectivePlanType = snapshotPlanType || billing.planType;
    const defaultIncludedResolutions = Number(snapshotIncludedResolutions ??
        billing.includedResolutions ??
        (planIncludesMeteredUsage(effectivePlanType) ? INCLUDED_RESOLUTIONS_DEFAULT : 0));
    if (!effectiveSubscriptionId || !effectivePeriodStart || !effectivePeriodEnd) {
        if (hasEligibilitySnapshot && !billingEligibleAtEvent) {
            await eventRef.set({
                status: 'reported',
                usageCounted: false,
                reportedQuantity: 0,
                reportSkipReason: billingEligibilityReasonAtEvent || 'non_billable_event_snapshot',
                reportedAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
                errorCode: firestore_1.FieldValue.delete(),
                errorMessage: firestore_1.FieldValue.delete()
            }, { merge: true });
            const updated = await eventRef.get();
            return (updated.data() || eventData);
        }
        const nextStatus = options.markRetryableOnMissingPeriod === false ? eventData.status : 'failed_retryable';
        await eventRef.set({
            status: nextStatus,
            usageCounted: false,
            errorCode: 'missing_billing_period',
            errorMessage: 'Stripe billing period is not available yet for this workspace.',
            updatedAt: firestore_1.FieldValue.serverTimestamp()
        }, { merge: true });
        const updated = await eventRef.get();
        return (updated.data() || eventData);
    }
    const periodId = usagePeriodDocId(teamId, effectivePeriodStart, effectivePeriodEnd);
    const periodRef = db.collection(AI_USAGE_PERIODS_COLLECTION).doc(periodId);
    await db.runTransaction(async (tx) => {
        const currentEventSnap = await tx.get(eventRef);
        if (!currentEventSnap.exists)
            return;
        const currentEvent = currentEventSnap.data() || {};
        if (currentEvent.usageCounted === true)
            return;
        const periodSnap = await tx.get(periodRef);
        const period = periodSnap.data() || {};
        const prevTotal = Number(period.totalResolutions || 0);
        const nextTotal = prevTotal + 1;
        const included = Number(period.includedResolutions ??
            defaultIncludedResolutions);
        const nextBillable = Math.max(nextTotal - included, 0);
        const billableQuantity = nextTotal > included ? 1 : 0;
        const eligibility = resolveOverageEligibility(billing);
        const snapshotBillingEligible = typeof currentEvent.billingEligibleAtEvent === 'boolean'
            ? currentEvent.billingEligibleAtEvent === true
            : hasEligibilitySnapshot
                ? billingEligibleAtEvent
                : null;
        const snapshotEligibilityReason = (typeof currentEvent.billingEligibilityReasonAtEvent === 'string' &&
            currentEvent.billingEligibilityReasonAtEvent.trim()) ||
            billingEligibilityReasonAtEvent ||
            'non_billable_event_snapshot';
        let status = 'reported';
        let skipReason = null;
        let errorCode = null;
        if (billableQuantity > 0) {
            if (snapshotBillingEligible === false) {
                status = 'reported';
                skipReason = snapshotEligibilityReason;
            }
            else if (eligibility.kind === 'eligible') {
                status = 'pending';
            }
            else if (eligibility.kind === 'retryable') {
                status = 'failed_retryable';
                errorCode = eligibility.reason;
            }
            else if (eligibility.kind === 'terminal') {
                status = 'failed_terminal';
                errorCode = eligibility.reason;
            }
            else {
                status = 'reported';
                skipReason = eligibility.reason;
            }
        }
        else {
            status = 'reported';
            skipReason = 'included_allowance';
        }
        tx.set(periodRef, {
            teamId,
            subscriptionId: effectiveSubscriptionId,
            planType: effectivePlanType,
            periodStart: effectivePeriodStart,
            periodEnd: effectivePeriodEnd,
            totalResolutions: nextTotal,
            includedResolutions: included,
            billableResolutions: nextBillable,
            reportedBillableResolutions: Number(period.reportedBillableResolutions || 0),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            lastResolutionAt: currentEvent.resolvedAtMs || Date.now()
        }, { merge: true });
        tx.set(eventRef, {
            usageCounted: true,
            usagePeriodId: periodId,
            periodStart: effectivePeriodStart,
            periodEnd: effectivePeriodEnd,
            includedResolutions: included,
            totalResolutionsAfterEvent: nextTotal,
            billableResolutionsAfterEvent: nextBillable,
            billableQuantity,
            stripeSubscriptionId: effectiveSubscriptionId,
            stripeSubscriptionItemId: (typeof currentEvent.stripeSubscriptionItemIdAtEvent === 'string' &&
                currentEvent.stripeSubscriptionItemIdAtEvent.trim()) ||
                billing.aiUsageSubscriptionItemId,
            planType: effectivePlanType,
            subscriptionStatus: billing.subscriptionStatus,
            status,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            ...(status === 'reported'
                ? {
                    reportedAt: firestore_1.FieldValue.serverTimestamp(),
                    reportedQuantity: 0,
                    reportSkipReason: skipReason || 'included_allowance',
                    errorCode: firestore_1.FieldValue.delete(),
                    errorMessage: firestore_1.FieldValue.delete()
                }
                : {}),
            ...(status === 'failed_retryable' || status === 'failed_terminal'
                ? {
                    errorCode: errorCode || 'overage_not_eligible',
                    errorMessage: `Usage event cannot be billed yet: ${errorCode || 'overage_not_eligible'}`
                }
                : {})
        }, { merge: true });
    });
    const updated = await eventRef.get();
    return (updated.data() || eventData);
};
const upsertAiResolutionUsageEvent = async (input) => {
    const billingAtEvent = await loadTeamBillingState(input.teamId);
    const eligibilityAtEvent = billingAtEvent
        ? resolveOverageEligibility(billingAtEvent)
        : { kind: 'non_billable', reason: 'missing_team_billing_snapshot' };
    const billingEligibleAtEvent = eligibilityAtEvent.kind === 'eligible';
    const trialingAtEvent = (billingAtEvent?.subscriptionStatus || null) === 'trialing';
    const idempotencyKey = buildResolutionEventIdempotencyKey({
        teamId: input.teamId,
        conversationId: input.conversationId,
        resolutionEventId: input.resolutionEventId
    });
    const eventDocId = hashKey(idempotencyKey);
    const eventRef = db.collection(AI_USAGE_EVENTS_COLLECTION).doc(eventDocId);
    const created = await db.runTransaction(async (tx) => {
        const existing = await tx.get(eventRef);
        if (existing.exists)
            return false;
        tx.set(eventRef, {
            idempotencyKey,
            teamId: input.teamId,
            widgetId: input.widgetId,
            sessionId: input.sessionId,
            conversationId: input.conversationId,
            resolutionEventId: input.resolutionEventId,
            transitionId: input.transitionId,
            resolvedAtMs: input.resolvedAtMs,
            resolvedAtSec: Math.floor(input.resolvedAtMs / 1000),
            occurredAtMs: input.resolvedAtMs,
            occurredAtSec: Math.floor(input.resolvedAtMs / 1000),
            subscriptionStatusAtEvent: billingAtEvent?.subscriptionStatus || null,
            trialingAtEvent,
            billingEligibleAtEvent,
            billingEligibilityKindAtEvent: eligibilityAtEvent.kind,
            billingEligibilityReasonAtEvent: eligibilityAtEvent.reason,
            subscriptionIdAtEvent: billingAtEvent?.subscriptionId || null,
            stripeCustomerIdAtEvent: billingAtEvent?.stripeCustomerId || null,
            stripeSubscriptionItemIdAtEvent: billingAtEvent?.aiUsageSubscriptionItemId || null,
            planTypeAtEvent: billingAtEvent?.planType || null,
            includedResolutionsAtEvent: Number(billingAtEvent?.includedResolutions ?? INCLUDED_RESOLUTIONS_DEFAULT),
            periodStartAtEvent: billingAtEvent?.currentPeriodStart || null,
            periodEndAtEvent: billingAtEvent?.currentPeriodEnd || null,
            usageCounted: false,
            billableQuantity: 0,
            reportAttempts: 0,
            status: 'pending',
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp()
        });
        return true;
    });
    if (!created)
        return;
    const snap = await eventRef.get();
    const eventData = (snap.data() || {});
    await attachUsagePeriodAndCounters(eventRef, eventData);
};
const isAiOnlyResolutionTransition = (audit) => {
    if (!audit || typeof audit !== 'object')
        return false;
    if (audit.action !== 'resolve')
        return false;
    if (audit.resultType !== 'applied')
        return false;
    const before = audit.before || {};
    const after = audit.after || {};
    if (after.status !== 'resolved')
        return false;
    if (before.status === 'resolved')
        return false;
    if (before.ownerType !== 'ai')
        return false;
    if (before.handoverState && before.handoverState !== 'none')
        return false;
    if (before.humanFollowUpRequired === true)
        return false;
    const resolutionReason = String(audit.reason || after.resolvedReason || '').trim().toLowerCase();
    if (resolutionReason === 'auto_abandoned_ai_idle' || resolutionReason === 'abandoned')
        return false;
    if (audit.actorType === 'agent' || audit.actorType === 'dashboard')
        return false;
    return true;
};
exports.recordAiResolutionUsageFromTransitionAudit = (0, database_1.onValueCreated)('widget_sessions/{widgetId}/{sessionId}/transitionAudit/{transitionId}', async (event) => {
    const { widgetId, sessionId, transitionId } = event.params;
    const audit = event.data?.after?.val
        ? event.data.after.val()
        : (event.data?.after?._data ?? null);
    if (!isAiOnlyResolutionTransition(audit))
        return;
    const sessionSnap = await getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`).get();
    if (!sessionSnap.exists())
        return;
    const sessionData = sessionSnap.val() || {};
    const teamId = typeof sessionData.teamId === 'string' ? sessionData.teamId.trim() : '';
    if (!teamId)
        return;
    const hadHumanIntervention = Boolean(sessionData.agentConnectedAt ||
        sessionData.handoffRequestedAt ||
        sessionData.assignedUserId ||
        sessionData.escalatedFromAI ||
        sessionData.humanFollowUpRequired === true ||
        sessionData.handoverState === 'human_engaged' ||
        sessionData.handoverState === 'queued_for_human');
    if (hadHumanIntervention)
        return;
    const conversationIdRaw = sessionData.conversationId || sessionData.conversation_id || `${widgetId}_${sessionId}`;
    const conversationId = String(conversationIdRaw || `${widgetId}_${sessionId}`).trim();
    const resolvedAtMs = (typeof audit?.createdAt === 'number' && Number.isFinite(audit.createdAt) ? audit.createdAt : null) ||
        Date.now();
    await upsertAiResolutionUsageEvent({
        teamId,
        widgetId,
        sessionId,
        conversationId,
        resolutionEventId: transitionId,
        transitionId,
        resolvedAtMs
    }).catch((error) => {
        v2_1.logger.error('Failed to upsert AI resolution usage event', {
            widgetId,
            sessionId,
            transitionId,
            error: error?.message || error
        });
    });
});
const markEventAsReported = async (eventRef, reason) => {
    await eventRef.set({
        status: 'reported',
        reportedQuantity: 0,
        reportSkipReason: reason,
        reportedAt: firestore_1.FieldValue.serverTimestamp(),
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
        errorCode: firestore_1.FieldValue.delete(),
        errorMessage: firestore_1.FieldValue.delete()
    }, { merge: true });
};
const markEventFailure = async (eventRef, failure) => {
    await eventRef.set({
        status: failure.retryable ? 'failed_retryable' : 'failed_terminal',
        errorCode: failure.code,
        errorMessage: failure.message,
        reportAttempts: firestore_1.FieldValue.increment(1),
        lastAttemptAt: firestore_1.FieldValue.serverTimestamp(),
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
};
const classifyStripeFailure = (error) => {
    const code = String(error?.code || error?.type || 'stripe_usage_report_failed');
    const message = String(error?.message || 'Stripe usage reporting failed');
    const statusCode = Number(error?.statusCode || error?.status || 0);
    if (code.includes('rate_limit') ||
        code.includes('api_connection') ||
        code.includes('lock_timeout') ||
        statusCode >= 500 ||
        statusCode === 429) {
        return { retryable: true, code, message };
    }
    if (code.includes('resource_missing') || statusCode === 404 || statusCode === 400) {
        return { retryable: false, code, message };
    }
    return { retryable: true, code, message };
};
const processUsageEvent = async (eventDoc) => {
    const eventRef = eventDoc.ref;
    let eventData = (eventDoc.data() || {});
    let status = String(eventData.status || '');
    if (status !== 'pending' && status !== 'failed_retryable')
        return;
    if (eventData.usageCounted !== true) {
        eventData = await attachUsagePeriodAndCounters(eventRef, eventData);
        status = String(eventData.status || '');
        if (status !== 'pending' && status !== 'failed_retryable')
            return;
    }
    const teamId = String(eventData.teamId || '').trim();
    if (!teamId) {
        await markEventFailure(eventRef, {
            retryable: false,
            code: 'missing_team_id',
            message: 'Usage event is missing teamId'
        });
        return;
    }
    const billing = await loadTeamBillingState(teamId);
    if (!billing) {
        await markEventFailure(eventRef, {
            retryable: false,
            code: 'team_not_found',
            message: 'Workspace not found while processing usage event'
        });
        return;
    }
    const hasEligibilitySnapshot = typeof eventData.billingEligibleAtEvent === 'boolean';
    if (hasEligibilitySnapshot && eventData.billingEligibleAtEvent !== true) {
        const snapshotReason = typeof eventData.billingEligibilityReasonAtEvent === 'string' && eventData.billingEligibilityReasonAtEvent.trim()
            ? eventData.billingEligibilityReasonAtEvent.trim()
            : 'non_billable_event_snapshot';
        await markEventAsReported(eventRef, snapshotReason);
        return;
    }
    if (!hasEligibilitySnapshot) {
        const eligibility = resolveOverageEligibility(billing);
        if (eligibility.kind === 'non_billable') {
            await markEventAsReported(eventRef, eligibility.reason);
            return;
        }
        if (eligibility.kind === 'terminal') {
            await markEventFailure(eventRef, {
                retryable: false,
                code: eligibility.reason,
                message: `Event is not billable in current subscription state (${eligibility.reason})`
            });
            return;
        }
        if (eligibility.kind === 'retryable') {
            await markEventFailure(eventRef, {
                retryable: true,
                code: eligibility.reason,
                message: `Event is not billable yet (${eligibility.reason})`
            });
            return;
        }
    }
    const billableQuantity = Number(eventData.billableQuantity || 0);
    if (billableQuantity <= 0) {
        await markEventAsReported(eventRef, 'included_allowance');
        return;
    }
    const usagePeriodId = typeof eventData.usagePeriodId === 'string' ? eventData.usagePeriodId : '';
    if (!usagePeriodId) {
        await markEventFailure(eventRef, {
            retryable: true,
            code: 'missing_usage_period',
            message: 'Usage period not attached to event'
        });
        return;
    }
    const periodRef = db.collection(AI_USAGE_PERIODS_COLLECTION).doc(usagePeriodId);
    const periodSnap = await periodRef.get();
    if (!periodSnap.exists) {
        await markEventFailure(eventRef, {
            retryable: true,
            code: 'usage_period_not_found',
            message: 'Usage period document not found'
        });
        return;
    }
    const period = periodSnap.data() || {};
    const currentBillable = Math.max(Number(period.billableResolutions ?? Number(period.totalResolutions || 0) - Number(period.includedResolutions || 0)), 0);
    const alreadyReported = Number(period.reportedBillableResolutions || 0);
    const availableToReport = Math.max(currentBillable - alreadyReported, 0);
    const quantityToReport = Math.min(billableQuantity, availableToReport);
    if (quantityToReport <= 0) {
        await markEventAsReported(eventRef, 'already_reported_by_delta');
        return;
    }
    const stripeItemId = (typeof eventData.stripeSubscriptionItemIdAtEvent === 'string' && eventData.stripeSubscriptionItemIdAtEvent.trim()) ||
        billing.aiUsageSubscriptionItemId;
    if (!stripeItemId) {
        await markEventFailure(eventRef, {
            retryable: true,
            code: 'missing_metered_subscription_item',
            message: 'Metered subscription item is missing'
        });
        return;
    }
    const stripe = (0, stripe_1.getStripe)();
    const resolvedAtSec = Number(eventData.resolvedAtSec || Math.floor(Date.now() / 1000));
    const idempotencyKey = `ai_resolution_usage_${eventDoc.id}`;
    let stripeCustomerId = (typeof eventData.stripeCustomerIdAtEvent === 'string' && eventData.stripeCustomerIdAtEvent.trim()) ||
        billing.stripeCustomerId;
    const subscriptionIdForLookup = (typeof eventData.subscriptionIdAtEvent === 'string' && eventData.subscriptionIdAtEvent.trim()) ||
        billing.subscriptionId;
    if (!stripeCustomerId && subscriptionIdForLookup) {
        try {
            const subscriptionSnap = await db.collection('subscriptions').doc(subscriptionIdForLookup).get();
            if (subscriptionSnap.exists) {
                const subscriptionData = subscriptionSnap.data() || {};
                if (typeof subscriptionData.customerId === 'string' && subscriptionData.customerId.trim()) {
                    stripeCustomerId = subscriptionData.customerId.trim();
                }
            }
        }
        catch (error) {
            v2_1.logger.warn('Failed resolving Stripe customer from cached subscription doc', {
                teamId,
                subscriptionId: subscriptionIdForLookup,
                error: error?.message || error
            });
        }
    }
    if (!stripeCustomerId && subscriptionIdForLookup) {
        try {
            const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionIdForLookup);
            if (typeof stripeSubscription.customer === 'string' && stripeSubscription.customer.trim()) {
                stripeCustomerId = stripeSubscription.customer.trim();
            }
            else if (stripeSubscription.customer &&
                typeof stripeSubscription.customer === 'object' &&
                typeof stripeSubscription.customer.id === 'string') {
                stripeCustomerId = (stripeSubscription.customer.id || '').trim() || null;
            }
            if (stripeCustomerId) {
                await db.collection('teams').doc(teamId).set({
                    stripeCustomerId,
                    updatedAt: firestore_1.FieldValue.serverTimestamp()
                }, { merge: true });
            }
        }
        catch (error) {
            v2_1.logger.warn('Failed resolving Stripe customer from subscription API', {
                teamId,
                subscriptionId: subscriptionIdForLookup,
                error: error?.message || error
            });
        }
    }
    if (!stripeCustomerId) {
        await markEventFailure(eventRef, {
            retryable: true,
            code: 'missing_stripe_customer_id',
            message: 'Cannot report meter event without stripeCustomerId'
        });
        return;
    }
    const finalizeReportedUsage = async () => {
        await db.runTransaction(async (tx) => {
            const latestEventSnap = await tx.get(eventRef);
            const latestPeriodSnap = await tx.get(periodRef);
            if (!latestEventSnap.exists || !latestPeriodSnap.exists)
                return;
            const latestEvent = latestEventSnap.data() || {};
            const latestStatus = String(latestEvent.status || '');
            if (latestStatus === 'reported')
                return;
            const latestPeriod = latestPeriodSnap.data() || {};
            const latestCurrentBillable = Math.max(Number(latestPeriod.billableResolutions ??
                Number(latestPeriod.totalResolutions || 0) - Number(latestPeriod.includedResolutions || 0)), 0);
            const latestAlreadyReported = Number(latestPeriod.reportedBillableResolutions || 0);
            const latestAvailable = Math.max(latestCurrentBillable - latestAlreadyReported, 0);
            const applyQuantity = Math.min(quantityToReport, latestAvailable);
            tx.set(eventRef, {
                status: 'reported',
                reportedQuantity: applyQuantity,
                reportSkipReason: firestore_1.FieldValue.delete(),
                stripeReportedAtSec: resolvedAtSec,
                stripeMeteredItemId: stripeItemId,
                stripeCustomerId,
                stripeMeterEventName: METER_EVENT_NAME,
                stripeMeterEventIdentifier: idempotencyKey,
                reportedAt: firestore_1.FieldValue.serverTimestamp(),
                reportAttempts: firestore_1.FieldValue.increment(1),
                lastAttemptAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
                errorCode: firestore_1.FieldValue.delete(),
                errorMessage: firestore_1.FieldValue.delete()
            }, { merge: true });
            tx.set(periodRef, {
                reportedBillableResolutions: firestore_1.FieldValue.increment(applyQuantity),
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            }, { merge: true });
        });
    };
    try {
        await stripe.billing.meterEvents.create({
            event_name: METER_EVENT_NAME,
            timestamp: resolvedAtSec,
            identifier: idempotencyKey,
            payload: {
                [METER_EVENT_CUSTOMER_KEY]: stripeCustomerId,
                [METER_EVENT_VALUE_KEY]: String(quantityToReport)
            }
        }, {
            idempotencyKey
        });
        await finalizeReportedUsage();
    }
    catch (error) {
        const errorMessage = String(error?.message || '');
        if (errorMessage.includes('already exists with identifier')) {
            // Stripe already accepted this logical usage event; finalize Firestore state idempotently.
            await finalizeReportedUsage();
            return;
        }
        await markEventFailure(eventRef, classifyStripeFailure(error));
    }
};
exports.processAiResolutionUsageReporting = (0, scheduler_1.onSchedule)({
    schedule: 'every 5 minutes',
    region: 'us-central1',
    secrets: [stripeSecretKey]
}, async () => {
    const snap = await db
        .collection(AI_USAGE_EVENTS_COLLECTION)
        .where('status', 'in', ['pending', 'failed_retryable'])
        .limit(USAGE_REPORT_BATCH)
        .get();
    for (const docSnap of snap.docs) {
        await processUsageEvent(docSnap).catch((error) => {
            v2_1.logger.error('Failed processing AI usage event', {
                eventId: docSnap.id,
                error: error?.message || error
            });
        });
    }
});
const collectUsageAlertRecipients = async (teamId, ownerId) => {
    const recipientIds = new Set();
    if (ownerId)
        recipientIds.add(ownerId);
    const membersSnap = await db.collection('teamMembers').where('teamId', '==', teamId).get();
    for (const memberDoc of membersSnap.docs) {
        const member = memberDoc.data() || {};
        if (member.role !== 'admin')
            continue;
        if (!isActiveMemberStatus(member.status))
            continue;
        recipientIds.add(memberDoc.id);
    }
    const contacts = await Promise.all(Array.from(recipientIds).map(async (userId) => {
        const userSnap = await db.collection('users').doc(userId).get();
        if (!userSnap.exists)
            return null;
        const user = userSnap.data() || {};
        const email = typeof user.email === 'string' ? user.email.trim() : '';
        if (!email)
            return null;
        return {
            userId,
            email,
            displayName: typeof user.displayName === 'string' ? user.displayName : ''
        };
    }));
    return contacts.filter(Boolean);
};
const writeUsageAlertNotification = async (userId, dedupeKey, payload) => {
    try {
        await db
            .collection('users')
            .doc(userId)
            .collection('notifications')
            .doc(dedupeKey)
            .create({
            type: 'ai_usage_threshold',
            severity: payload.threshold >= 100 ? 'urgent' : 'info',
            title: payload.title,
            body: payload.body,
            teamId: payload.teamId,
            threshold: payload.threshold,
            dedupeKey,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            readAt: null
        });
    }
    catch (error) {
        const code = error?.code || error?.details;
        if (code === 6 || code === 'already-exists')
            return;
        throw error;
    }
};
const sendUsageThresholdAlert = async (params) => {
    const { periodRef, periodData, threshold } = params;
    const alertField = threshold === 80 ? 'alert80SentAt' : 'alert100SentAt';
    if (periodData[alertField])
        return;
    const teamId = String(periodData.teamId || '').trim();
    if (!teamId)
        return;
    const team = await loadTeamBillingState(teamId);
    if (!team)
        return;
    const totalResolutions = Number(periodData.totalResolutions || 0);
    const includedResolutions = Number(periodData.includedResolutions ??
        (planIncludesMeteredUsage(team.planType) ? INCLUDED_RESOLUTIONS_DEFAULT : 0));
    if (includedResolutions <= 0)
        return;
    const recipients = await collectUsageAlertRecipients(teamId, team.ownerId);
    if (recipients.length === 0)
        return;
    const periodStart = Number(periodData.periodStart || team.currentPeriodStart || 0);
    const periodEnd = Number(periodData.periodEnd || team.currentPeriodEnd || 0);
    const dedupeKey = `ai_usage_${teamId}_${periodStart}_${threshold}`;
    const title = threshold === 100
        ? `AI usage reached ${threshold}% of included resolutions`
        : `AI usage is at ${threshold}% of included resolutions`;
    const body = threshold === 100
        ? `${totalResolutions} of ${includedResolutions} included AI resolutions used. Overage is now billed at €0.49 per resolution.`
        : `${totalResolutions} of ${includedResolutions} included AI resolutions used this billing period.`;
    await Promise.all(recipients.map((recipient) => writeUsageAlertNotification(recipient.userId, `${dedupeKey}_${recipient.userId}`, {
        title,
        body,
        teamId,
        threshold
    })));
    const apiKey = emails_1.resendApiKey.value();
    if (apiKey) {
        await Promise.all(recipients.map((recipient) => (0, emails_1.sendTransactionalEmail)({
            apiKey,
            to: recipient.email,
            template: 'usage-threshold',
            tags: [
                { name: 'team_id', value: teamId },
                { name: 'threshold', value: String(threshold) }
            ],
            payload: {
                userName: recipient.displayName || recipient.email,
                planName: planLabel(team.planType),
                thresholdPercent: threshold,
                usedResolutions: totalResolutions,
                includedResolutions,
                overageRateEuro: OVERAGE_EUR_PER_RESOLUTION,
                periodEndsAt: periodEnd > 0 ? new Date(periodEnd * 1000).toISOString() : '',
                billingUrl: `${(0, emails_1.getEmailContext)().appBaseUrl}/settings?section=billing`
            }
        })));
    }
    await periodRef.set({
        [alertField]: firestore_1.FieldValue.serverTimestamp(),
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
};
exports.sendAiUsageThresholdAlerts = (0, scheduler_1.onSchedule)({
    schedule: 'every 30 minutes',
    region: 'us-central1',
    secrets: [emails_1.resendApiKey]
}, async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const snap = await db
        .collection(AI_USAGE_PERIODS_COLLECTION)
        .where('periodEnd', '>=', nowSec - 60 * 60 * 24 * 2)
        .limit(ALERTS_SWEEP_BATCH)
        .get();
    for (const docSnap of snap.docs) {
        const period = (docSnap.data() || {});
        const includedResolutions = Number(period.includedResolutions || 0);
        const totalResolutions = Number(period.totalResolutions || 0);
        if (includedResolutions <= 0)
            continue;
        const ratio = totalResolutions / includedResolutions;
        if (ratio >= 0.8 && !period.alert80SentAt) {
            await sendUsageThresholdAlert({
                periodRef: docSnap.ref,
                periodData: period,
                threshold: 80
            }).catch((error) => {
                v2_1.logger.error('Failed sending 80% AI usage alert', {
                    periodId: docSnap.id,
                    error: error?.message || error
                });
            });
        }
        if (ratio >= 1 && !period.alert100SentAt) {
            await sendUsageThresholdAlert({
                periodRef: docSnap.ref,
                periodData: period,
                threshold: 100
            }).catch((error) => {
                v2_1.logger.error('Failed sending 100% AI usage alert', {
                    periodId: docSnap.id,
                    error: error?.message || error
                });
            });
        }
    }
});
//# sourceMappingURL=ai-resolution-metering.js.map
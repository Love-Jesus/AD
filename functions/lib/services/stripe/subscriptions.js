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
exports.SUBSCRIPTION_PLANS = void 0;
exports.createSubscription = createSubscription;
exports.getUserSubscription = getUserSubscription;
exports.cancelSubscription = cancelSubscription;
exports.cancelSubscriptionImmediately = cancelSubscriptionImmediately;
exports.changePlan = changePlan;
exports.getSubscriptionPlans = getSubscriptionPlans;
const admin = __importStar(require("firebase-admin"));
const stripe_1 = require("./stripe");
const v2_1 = require("firebase-functions/v2");
const customers_1 = require("./customers");
// Subscription plan IDs - these would be created in the Stripe dashboard
exports.SUBSCRIPTION_PLANS = {
    CORE: 'core',
    AUTONOMOUS: 'autonomous',
    AGENCY: 'agency'
};
/**
 * Create a subscription for a user
 * @param userId Firebase user ID
 * @param planId Stripe price ID for the plan
 * @param trialDays Number of trial days (default: 14)
 * @returns Subscription ID
 */
async function createSubscription(userId, planId, trialDays = 14) {
    try {
        const stripe = (0, stripe_1.getStripe)();
        // Get the customer ID for this user
        const customerId = await (0, customers_1.getCustomerByUserId)(userId);
        if (!customerId) {
            throw new Error(`No Stripe customer found for user ${userId}`);
        }
        // Calculate trial end date
        const trialEnd = Math.floor(Date.now() / 1000) + (trialDays * 24 * 60 * 60);
        // Create the subscription
        const subscription = await stripe.subscriptions.create({
            customer: customerId,
            items: [{ price: planId }],
            trial_end: trialEnd,
            expand: ['latest_invoice.payment_intent']
        });
        const primaryItem = subscription.items?.data?.[0];
        const currentPeriodStart = primaryItem?.current_period_start ?? subscription.start_date ?? subscription.created;
        const currentPeriodEnd = primaryItem?.current_period_end ?? subscription.trial_end ?? subscription.created;
        // Store subscription data in Firestore
        await admin.firestore().collection('subscriptions').doc(subscription.id).set({
            id: subscription.id,
            userId,
            customerId,
            status: subscription.status,
            planId,
            currentPeriodStart,
            currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            trialEnd: subscription.trial_end,
            createdAt: subscription.created,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Update user document with subscription info
        await admin.firestore().collection('users').doc(userId).update({
            subscriptionId: subscription.id,
            subscriptionStatus: subscription.status,
            subscriptionPlan: planId,
            trialEnd: subscription.trial_end,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return subscription.id;
    }
    catch (error) {
        v2_1.logger.error('Error creating subscription:', error);
        throw new Error('Failed to create subscription');
    }
}
/**
 * Get a user's active subscription
 * @param userId Firebase user ID
 * @returns Subscription data or null if no active subscription
 */
async function getUserSubscription(userId) {
    try {
        const userDoc = await admin.firestore().collection('users').doc(userId).get();
        if (!userDoc.exists) {
            return null;
        }
        const userData = userDoc.data();
        const subscriptionId = userData?.subscriptionId;
        if (!subscriptionId) {
            return null;
        }
        const subscriptionDoc = await admin.firestore().collection('subscriptions').doc(subscriptionId).get();
        if (!subscriptionDoc.exists) {
            return null;
        }
        return subscriptionDoc.data();
    }
    catch (error) {
        v2_1.logger.error('Error getting user subscription:', error);
        throw new Error('Failed to get subscription');
    }
}
/**
 * Cancel a subscription at the end of the current billing period
 * @param subscriptionId Stripe subscription ID
 */
async function cancelSubscription(subscriptionId) {
    try {
        const stripe = (0, stripe_1.getStripe)();
        // Cancel the subscription at period end
        await stripe.subscriptions.update(subscriptionId, {
            cancel_at_period_end: true
        });
        // Update subscription in Firestore
        await admin.firestore().collection('subscriptions').doc(subscriptionId).update({
            cancelAtPeriodEnd: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Find the user with this subscription and update their document
        const querySnapshot = await admin.firestore()
            .collection('users')
            .where('subscriptionId', '==', subscriptionId)
            .get();
        if (!querySnapshot.empty) {
            const userId = querySnapshot.docs[0].id;
            await admin.firestore().collection('users').doc(userId).update({
                subscriptionStatus: 'canceled',
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
    }
    catch (error) {
        v2_1.logger.error('Error canceling subscription:', error);
        throw new Error('Failed to cancel subscription');
    }
}
/**
 * Immediately cancel a subscription
 * @param subscriptionId Stripe subscription ID
 */
async function cancelSubscriptionImmediately(subscriptionId) {
    try {
        const stripe = (0, stripe_1.getStripe)();
        // Cancel the subscription immediately
        await stripe.subscriptions.cancel(subscriptionId);
        // Update subscription in Firestore
        await admin.firestore().collection('subscriptions').doc(subscriptionId).update({
            status: 'canceled',
            cancelAtPeriodEnd: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Find the user with this subscription and update their document
        const querySnapshot = await admin.firestore()
            .collection('users')
            .where('subscriptionId', '==', subscriptionId)
            .get();
        if (!querySnapshot.empty) {
            const userId = querySnapshot.docs[0].id;
            await admin.firestore().collection('users').doc(userId).update({
                subscriptionStatus: 'canceled',
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
    }
    catch (error) {
        v2_1.logger.error('Error canceling subscription immediately:', error);
        throw new Error('Failed to cancel subscription');
    }
}
/**
 * Change a subscription's plan
 * @param subscriptionId Stripe subscription ID
 * @param newPlanId New Stripe price ID
 */
async function changePlan(subscriptionId, newPlanId) {
    try {
        const stripe = (0, stripe_1.getStripe)();
        // Get the subscription to find the subscription item ID
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        if (!subscription.items.data.length) {
            throw new Error('Subscription has no items');
        }
        const subscriptionItemId = subscription.items.data[0].id;
        // Update the subscription with the new plan
        await stripe.subscriptions.update(subscriptionId, {
            items: [{
                    id: subscriptionItemId,
                    price: newPlanId
                }],
            proration_behavior: 'create_prorations'
        });
        // Update subscription in Firestore
        await admin.firestore().collection('subscriptions').doc(subscriptionId).update({
            planId: newPlanId,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        // Find the user with this subscription and update their document
        const querySnapshot = await admin.firestore()
            .collection('users')
            .where('subscriptionId', '==', subscriptionId)
            .get();
        if (!querySnapshot.empty) {
            const userId = querySnapshot.docs[0].id;
            await admin.firestore().collection('users').doc(userId).update({
                subscriptionPlan: newPlanId,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
    }
    catch (error) {
        v2_1.logger.error('Error changing subscription plan:', error);
        throw new Error('Failed to change subscription plan');
    }
}
/**
 * Get all available subscription plans
 * @returns Array of Stripe price objects
 */
async function getSubscriptionPlans() {
    try {
        const stripe = (0, stripe_1.getStripe)();
        const prices = await stripe.prices.list({
            active: true,
            type: 'recurring',
            expand: ['data.product']
        });
        return prices.data;
    }
    catch (error) {
        v2_1.logger.error('Error getting subscription plans:', error);
        throw new Error('Failed to get subscription plans');
    }
}
//# sourceMappingURL=subscriptions.js.map
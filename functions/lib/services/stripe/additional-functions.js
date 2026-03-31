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
exports.createTrialSubscription = exports.createSetupIntent = exports.downloadInvoice = exports.getInvoices = exports.setDefaultPaymentMethod = exports.removePaymentMethod = exports.addPaymentMethod = void 0;
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const stripe_1 = require("./stripe");
const billing_auth_1 = require("./billing-auth");
const stripeSecretKey = (0, params_1.defineSecret)('STRIPE_SECRET_KEY');
/**
 * Add a payment method to a customer
 */
exports.addPaymentMethod = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey] }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const stripe = (0, stripe_1.getStripe)();
    const { paymentMethodId } = request.data;
    if (!paymentMethodId) {
        throw new Error('The function must be called with a paymentMethodId.');
    }
    try {
        await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new Error('User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        if (!customerId) {
            throw new Error('User does not have a Stripe customer ID.');
        }
        // Attach the payment method to the customer
        await stripe.paymentMethods.attach(paymentMethodId, {
            customer: customerId,
        });
        return { success: true };
    }
    catch (error) {
        console.error('Error adding payment method:', error);
        throw new Error(error.message || 'An error occurred while adding the payment method');
    }
});
/**
 * Remove a payment method from a customer
 */
exports.removePaymentMethod = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey] }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const stripe = (0, stripe_1.getStripe)();
    const { paymentMethodId } = request.data;
    if (!paymentMethodId) {
        throw new Error('The function must be called with a paymentMethodId.');
    }
    try {
        await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new Error('User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        if (!customerId) {
            throw new Error('User does not have a Stripe customer ID.');
        }
        // Get the payment method to verify it belongs to the customer
        const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId);
        if (paymentMethod.customer !== customerId) {
            throw new Error('The payment method does not belong to the authenticated user.');
        }
        // Detach the payment method from the customer
        await stripe.paymentMethods.detach(paymentMethodId);
        return { success: true };
    }
    catch (error) {
        console.error('Error removing payment method:', error);
        throw new Error(error.message || 'An error occurred while removing the payment method');
    }
});
/**
 * Set default payment method for a customer
 */
exports.setDefaultPaymentMethod = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey] }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const stripe = (0, stripe_1.getStripe)();
    const { paymentMethodId } = request.data;
    if (!paymentMethodId) {
        throw new Error('The function must be called with a paymentMethodId.');
    }
    try {
        await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new Error('User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        if (!customerId) {
            throw new Error('User does not have a Stripe customer ID.');
        }
        // Get the payment method to verify it belongs to the customer
        const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId);
        if (paymentMethod.customer !== customerId) {
            throw new Error('The payment method does not belong to the authenticated user.');
        }
        // Update the customer's default payment method
        await stripe.customers.update(customerId, {
            invoice_settings: {
                default_payment_method: paymentMethodId,
            },
        });
        return { success: true };
    }
    catch (error) {
        console.error('Error setting default payment method:', error);
        throw new Error(error.message || 'An error occurred while setting the default payment method');
    }
});
/**
 * Get invoices for a customer
 */
exports.getInvoices = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [stripeSecretKey] }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const stripe = (0, stripe_1.getStripe)();
    try {
        await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new Error('User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        if (!customerId) {
            return [];
        }
        // Get the invoices from Stripe
        const invoices = await stripe.invoices.list({
            customer: customerId,
            limit: 100,
        });
        return invoices.data;
    }
    catch (error) {
        console.error('Error getting invoices:', error);
        throw new Error(error.message || 'An error occurred while getting invoices');
    }
});
/**
 * Download an invoice
 */
exports.downloadInvoice = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const stripe = (0, stripe_1.getStripe)();
    const { invoiceId } = request.data;
    if (!invoiceId) {
        throw new Error('The function must be called with an invoiceId.');
    }
    try {
        await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new Error('User not found.');
        }
        const userData = userDoc.data();
        const customerId = userData?.stripeCustomerId;
        if (!customerId) {
            throw new Error('User does not have a Stripe customer ID.');
        }
        // Get the invoice from Stripe
        const invoice = await stripe.invoices.retrieve(invoiceId);
        // Verify the invoice belongs to the customer
        if (invoice.customer !== customerId) {
            throw new Error('The invoice does not belong to the authenticated user.');
        }
        // Return the invoice PDF URL
        return {
            downloadUrl: invoice.invoice_pdf || invoice.hosted_invoice_url,
        };
    }
    catch (error) {
        console.error('Error downloading invoice:', error);
        throw new Error(error.message || 'An error occurred while downloading the invoice');
    }
});
/**
 * Create a setup intent for adding payment methods
 */
exports.createSetupIntent = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const stripe = (0, stripe_1.getStripe)();
    try {
        await (0, billing_auth_1.getBillingContext)(request.auth.uid);
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new Error('User not found.');
        }
        const userData = userDoc.data();
        let customerId = userData?.stripeCustomerId;
        // If the user doesn't have a Stripe customer ID, create one
        if (!customerId) {
            const customer = await stripe.customers.create({
                email: request.auth.token?.email || undefined,
                metadata: {
                    firebaseUID: request.auth.uid,
                },
            });
            customerId = customer.id;
            // Update the user document with the Stripe customer ID
            await admin.firestore()
                .collection('users')
                .doc(request.auth.uid)
                .update({
                stripeCustomerId: customerId,
            });
        }
        // Create the setup intent
        const setupIntent = await stripe.setupIntents.create({
            customer: customerId,
            payment_method_types: ['card'],
            usage: 'off_session',
        });
        return {
            clientSecret: setupIntent.client_secret,
        };
    }
    catch (error) {
        console.error('Error creating setup intent:', error);
        throw new Error(error.message || 'An error occurred while creating the setup intent');
    }
});
/**
 * Create a trial subscription
 */
exports.createTrialSubscription = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const stripe = (0, stripe_1.getStripe)();
    const { email, name, companyName } = request.data;
    try {
        // Get the user from Firestore
        const userDoc = await admin.firestore()
            .collection('users')
            .doc(request.auth.uid)
            .get();
        if (!userDoc.exists) {
            throw new Error('User not found.');
        }
        const userData = userDoc.data();
        let customerId = userData?.stripeCustomerId;
        // Customer data
        const customerData = {
            email: email || request.auth.token?.email || undefined,
            name: name,
            metadata: {
                firebaseUID: request.auth.uid,
            },
        };
        if (companyName) {
            customerData.metadata.company_name = companyName;
        }
        // If the user doesn't have a Stripe customer ID, create one
        if (!customerId) {
            const customer = await stripe.customers.create(customerData);
            customerId = customer.id;
            // Update the user document with the Stripe customer ID
            await admin.firestore()
                .collection('users')
                .doc(request.auth.uid)
                .update({
                stripeCustomerId: customerId,
            });
        }
        else {
            // Update existing customer
            await stripe.customers.update(customerId, customerData);
        }
        // Create a 14-day trial subscription for the Core plan
        const trialEnd = Math.floor(Date.now() / 1000) + (14 * 24 * 60 * 60); // 14 days from now
        const subscription = await stripe.subscriptions.create({
            customer: customerId,
            items: [
                {
                    price: 'price_1SwmW4EBIUk1LmiVIlQPRYRd', // Core monthly price ID
                },
            ],
            trial_end: trialEnd,
            payment_behavior: 'default_incomplete',
            payment_settings: {
                save_default_payment_method: 'on_subscription',
                payment_method_types: ['card'],
            },
        });
        const primaryItem = subscription.items?.data?.[0];
        const currentPeriodStart = primaryItem?.current_period_start ?? subscription.start_date ?? subscription.created;
        const currentPeriodEnd = primaryItem?.current_period_end ?? subscription.trial_end ?? subscription.created;
        // Store the subscription in Firestore
        await admin.firestore()
            .collection('subscriptions')
            .doc(subscription.id)
            .set({
            userId: request.auth.uid,
            customerId: customerId,
            status: subscription.status,
            planId: 'core',
            currentPeriodStart,
            currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            trialEnd: subscription.trial_end,
            createdAt: subscription.created,
        });
        return {
            subscriptionId: subscription.id,
            trialEnd: subscription.trial_end,
            status: subscription.status,
        };
    }
    catch (error) {
        console.error('Error creating trial subscription:', error);
        throw new Error(error.message || 'An error occurred while creating the trial subscription');
    }
});
//# sourceMappingURL=additional-functions.js.map
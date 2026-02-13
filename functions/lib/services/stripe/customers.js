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
exports.createCustomer = createCustomer;
exports.getCustomerByUserId = getCustomerByUserId;
exports.updateCustomer = updateCustomer;
exports.deleteCustomer = deleteCustomer;
const admin = __importStar(require("firebase-admin"));
const stripe_1 = require("./stripe");
const v2_1 = require("firebase-functions/v2");
/**
 * Create a new Stripe customer for a Firebase user
 * @param userId Firebase user ID
 * @param email User's email
 * @param name User's name (optional)
 * @returns Stripe customer ID
 */
async function createCustomer(userId, email, name) {
    try {
        const stripe = (0, stripe_1.getStripe)();
        // Create a new customer in Stripe
        const customer = await stripe.customers.create({
            email,
            name,
            metadata: {
                firebaseUserId: userId
            }
        });
        // Store the customer ID in Firestore
        const userRef = admin.firestore().collection('users').doc(userId);
        await userRef.set({
            stripeCustomerId: customer.id,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return customer.id;
    }
    catch (error) {
        v2_1.logger.error('Error creating Stripe customer:', error);
        throw new Error('Failed to create customer');
    }
}
/**
 * Get a Stripe customer by Firebase user ID
 * @param userId Firebase user ID
 * @returns Stripe customer ID or null if not found
 */
async function getCustomerByUserId(userId) {
    try {
        const userDoc = await admin.firestore().collection('users').doc(userId).get();
        if (!userDoc.exists) {
            return null;
        }
        const userData = userDoc.data();
        return userData?.stripeCustomerId || null;
    }
    catch (error) {
        v2_1.logger.error('Error getting Stripe customer:', error);
        throw new Error('Failed to get customer');
    }
}
/**
 * Update a Stripe customer
 * @param customerId Stripe customer ID
 * @param updateData Data to update
 */
async function updateCustomer(customerId, updateData) {
    try {
        const stripe = (0, stripe_1.getStripe)();
        await stripe.customers.update(customerId, updateData);
    }
    catch (error) {
        v2_1.logger.error('Error updating Stripe customer:', error);
        throw new Error('Failed to update customer');
    }
}
/**
 * Delete a Stripe customer
 * @param customerId Stripe customer ID
 */
async function deleteCustomer(customerId) {
    try {
        const stripe = (0, stripe_1.getStripe)();
        await stripe.customers.del(customerId);
    }
    catch (error) {
        v2_1.logger.error('Error deleting Stripe customer:', error);
        throw new Error('Failed to delete customer');
    }
}
//# sourceMappingURL=customers.js.map
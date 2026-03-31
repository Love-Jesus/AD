"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStripe = getStripe;
exports.getStripeForSecretKey = getStripeForSecretKey;
const stripe_1 = __importDefault(require("stripe"));
const stripeInstances = {};
const STRIPE_API_VERSION = (process.env.STRIPE_API_VERSION || '2025-02-24.acacia');
function getStripeForSecret(secretKey, label) {
    if (!secretKey) {
        throw new Error(`Missing ${label}. Set it in Firebase Functions secrets/env.`);
    }
    if (!stripeInstances[secretKey]) {
        stripeInstances[secretKey] = new stripe_1.default(secretKey, {
            apiVersion: STRIPE_API_VERSION,
        });
    }
    return stripeInstances[secretKey];
}
function getStripe() {
    const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
    return getStripeForSecret(stripeSecretKey, 'STRIPE_SECRET_KEY');
}
function getStripeForSecretKey(secretKey, label = 'STRIPE_SECRET_KEY') {
    return getStripeForSecret(secretKey || '', label);
}
//# sourceMappingURL=stripe.js.map
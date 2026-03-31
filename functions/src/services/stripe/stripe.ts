import Stripe from 'stripe';

const stripeInstances: Record<string, Stripe> = {};
const STRIPE_API_VERSION = (process.env.STRIPE_API_VERSION || '2025-02-24.acacia') as any;

function getStripeForSecret(secretKey: string, label: string): Stripe {
  if (!secretKey) {
    throw new Error(`Missing ${label}. Set it in Firebase Functions secrets/env.`);
  }

  if (!stripeInstances[secretKey]) {
    stripeInstances[secretKey] = new Stripe(secretKey, {
      apiVersion: STRIPE_API_VERSION,
    });
  }

  return stripeInstances[secretKey];
}

export function getStripe(): Stripe {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
  return getStripeForSecret(stripeSecretKey, 'STRIPE_SECRET_KEY');
}

export function getStripeForSecretKey(secretKey: string | undefined, label = 'STRIPE_SECRET_KEY'): Stripe {
  return getStripeForSecret(secretKey || '', label);
}

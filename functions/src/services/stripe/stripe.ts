import Stripe from 'stripe';

const stripeInstances: Record<string, Stripe> = {};

function getStripeForSecret(secretKey: string, label: string): Stripe {
  if (!secretKey) {
    throw new Error(`Missing ${label}. Set it in Firebase Functions secrets/env.`);
  }

  if (!stripeInstances[secretKey]) {
    stripeInstances[secretKey] = new Stripe(secretKey, {
      apiVersion: '2023-10-16' as any,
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

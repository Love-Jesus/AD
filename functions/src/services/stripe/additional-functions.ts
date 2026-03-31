import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as admin from 'firebase-admin';
import { getStripe } from './stripe';
import { getBillingContext } from './billing-auth';

const stripeSecretKey = defineSecret('STRIPE_SECRET_KEY');

/**
 * Add a payment method to a customer
 */
export const addPaymentMethod = onCall(
  { enforceAppCheck: true, secrets: [stripeSecretKey] },
  async (request: CallableRequest<{ paymentMethodId: string }>) => {
  // Check if the user is authenticated
  if (!request.auth) {
    throw new Error('The function must be called while authenticated.');
  }
  const stripe = getStripe();

  const { paymentMethodId } = request.data;

  if (!paymentMethodId) {
    throw new Error('The function must be called with a paymentMethodId.');
  }

  try {
    await getBillingContext(request.auth.uid);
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
  } catch (error: any) {
    console.error('Error adding payment method:', error);
    throw new Error(error.message || 'An error occurred while adding the payment method');
  }
});

/**
 * Remove a payment method from a customer
 */
export const removePaymentMethod = onCall(
  { enforceAppCheck: true, secrets: [stripeSecretKey] },
  async (request: CallableRequest<{ paymentMethodId: string }>) => {
  // Check if the user is authenticated
  if (!request.auth) {
    throw new Error('The function must be called while authenticated.');
  }
  const stripe = getStripe();

  const { paymentMethodId } = request.data;

  if (!paymentMethodId) {
    throw new Error('The function must be called with a paymentMethodId.');
  }

  try {
    await getBillingContext(request.auth.uid);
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
  } catch (error: any) {
    console.error('Error removing payment method:', error);
    throw new Error(error.message || 'An error occurred while removing the payment method');
  }
});

/**
 * Set default payment method for a customer
 */
export const setDefaultPaymentMethod = onCall(
  { enforceAppCheck: true, secrets: [stripeSecretKey] },
  async (request: CallableRequest<{ paymentMethodId: string }>) => {
  // Check if the user is authenticated
  if (!request.auth) {
    throw new Error('The function must be called while authenticated.');
  }
  const stripe = getStripe();

  const { paymentMethodId } = request.data;

  if (!paymentMethodId) {
    throw new Error('The function must be called with a paymentMethodId.');
  }

  try {
    await getBillingContext(request.auth.uid);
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
  } catch (error: any) {
    console.error('Error setting default payment method:', error);
    throw new Error(error.message || 'An error occurred while setting the default payment method');
  }
});

/**
 * Get invoices for a customer
 */
export const getInvoices = onCall(
  { enforceAppCheck: true, secrets: [stripeSecretKey] },
  async (request: CallableRequest<any>) => {
  // Check if the user is authenticated
  if (!request.auth) {
    throw new Error('The function must be called while authenticated.');
  }
  const stripe = getStripe();

  try {
    await getBillingContext(request.auth.uid);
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
  } catch (error: any) {
    console.error('Error getting invoices:', error);
    throw new Error(error.message || 'An error occurred while getting invoices');
  }
});

/**
 * Download an invoice
 */
export const downloadInvoice = onCall({ enforceAppCheck: true }, async (request: CallableRequest<{ invoiceId: string }>) => {
  // Check if the user is authenticated
  if (!request.auth) {
    throw new Error('The function must be called while authenticated.');
  }
  const stripe = getStripe();

  const { invoiceId } = request.data;

  if (!invoiceId) {
    throw new Error('The function must be called with an invoiceId.');
  }

  try {
    await getBillingContext(request.auth.uid);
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
  } catch (error: any) {
    console.error('Error downloading invoice:', error);
    throw new Error(error.message || 'An error occurred while downloading the invoice');
  }
});

/**
 * Create a setup intent for adding payment methods
 */
export const createSetupIntent = onCall({ enforceAppCheck: true }, async (request: CallableRequest<any>) => {
  // Check if the user is authenticated
  if (!request.auth) {
    throw new Error('The function must be called while authenticated.');
  }
  const stripe = getStripe();

  try {
    await getBillingContext(request.auth.uid);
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
  } catch (error: any) {
    console.error('Error creating setup intent:', error);
    throw new Error(error.message || 'An error occurred while creating the setup intent');
  }
});

/**
 * Create a trial subscription
 */
export const createTrialSubscription = onCall({ enforceAppCheck: true }, async (request: CallableRequest<{ email?: string; name?: string; companyName?: string }>) => {
  // Check if the user is authenticated
  if (!request.auth) {
    throw new Error('The function must be called while authenticated.');
  }
  const stripe = getStripe();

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
    const customerData: any = {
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
    } else {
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
  } catch (error: any) {
    console.error('Error creating trial subscription:', error);
    throw new Error(error.message || 'An error occurred while creating the trial subscription');
  }
});

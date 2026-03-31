import { auth } from '@/lib/firebase';
import { functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { loadStripe, Stripe } from '@stripe/stripe-js';

let stripePromise: Promise<Stripe | null> | null = null;

export const getStripePublishableKey = async (): Promise<string> => {
  const getKey = httpsCallable(functions, 'getStripePublishableKey');
  const result = await getKey();
  const data = result.data as { publishableKey?: string };

  if (!data?.publishableKey) {
    throw new Error('Stripe publishable key is not configured.');
  }

  return data.publishableKey;
};

export const getStripePromise = (): Promise<Stripe | null> => {
  if (!stripePromise) {
    stripePromise = getStripePublishableKey().then((key) => loadStripe(key));
  }

  return stripePromise;
};

/**
 * Create a subscription for the current user
 */
export const createSubscription = async (
  priceId: string,
  paymentMethodId: string,
  isYearly: boolean = false
): Promise<{ subscriptionId: string; clientSecret: string | null }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to create a subscription');
    }

    // Call the Firebase function to create a subscription
    const createSubscriptionFn = httpsCallable(
      functions,
      'createSubscription'
    );

    const result = await createSubscriptionFn({
      priceId,
      paymentMethodId,
      isYearly,
    });

    // Cast the result data to the expected type
    const data = result.data as {
      subscriptionId: string;
      clientSecret: string | null;
    };

    return data;
  } catch (error: any) {
    console.error('Error creating subscription:', error);
    throw new Error(
      error.message || 'An error occurred while creating the subscription'
    );
  }
};

/**
 * Create a payment intent for a one-time payment
 */
export const createPaymentIntent = async (
  amount: number,
  currency: string = 'usd'
): Promise<{ clientSecret: string }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to create a payment intent');
    }

    // Call the Firebase function to create a payment intent
    const createPaymentIntentFn = httpsCallable(
      functions,
      'createPaymentIntent'
    );

    const result = await createPaymentIntentFn({
      amount,
      currency,
    });

    // Cast the result data to the expected type
    const data = result.data as { clientSecret: string };

    return data;
  } catch (error: any) {
    console.error('Error creating payment intent:', error);
    throw new Error(
      error.message || 'An error occurred while creating the payment intent'
    );
  }
};

/**
 * Cancel a subscription
 */
export const cancelSubscription = async (
  subscriptionId: string
): Promise<{ success: boolean }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to cancel a subscription');
    }

    // Call the Firebase function to cancel a subscription
    const cancelSubscriptionFn = httpsCallable(
      functions,
      'cancelSubscription'
    );

    const result = await cancelSubscriptionFn({
      subscriptionId,
    });

    // Cast the result data to the expected type
    const data = result.data as { success: boolean };

    return data;
  } catch (error: any) {
    console.error('Error canceling subscription:', error);
    throw new Error(
      error.message || 'An error occurred while canceling the subscription'
    );
  }
};

/**
 * Update a subscription
 */
export const updateSubscription = async (
  subscriptionId: string,
  newPriceId: string
): Promise<{ success: boolean }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to update a subscription');
    }

    // Call the Firebase function to update a subscription
    const updateSubscriptionFn = httpsCallable(
      functions,
      'updateSubscription'
    );

    const result = await updateSubscriptionFn({
      subscriptionId,
      newPriceId,
    });

    // Cast the result data to the expected type
    const data = result.data as { success: boolean };

    return data;
  } catch (error: any) {
    console.error('Error updating subscription:', error);
    throw new Error(
      error.message || 'An error occurred while updating the subscription'
    );
  }
};

/**
 * Create a trial subscription (14-day trial)
 */
export const createTrialSubscription = async (payload?: {
  planType?: 'core' | 'autonomous' | 'agency';
  trialStartTrigger?:
    | 'signup'
    | 'login_repair'
    | 'copied_embed'
    | 'sent_to_dev'
    | 'install_detected'
    | 'published';
  widgetId?: string;
}): Promise<{ subscriptionId: string; trialEnd: number | null; status: string }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to create a trial subscription');
    }

    // Call the Firebase function to create a trial subscription
    const createTrialSubscriptionFn = httpsCallable(
      functions,
      'createTrialSubscription'
    );

    const result = await createTrialSubscriptionFn({
      planType: payload?.planType,
      trialStartTrigger: payload?.trialStartTrigger,
      widgetId: payload?.widgetId
    });

    // Cast the result data to the expected type
    const responseData = result.data as {
      subscriptionId: string;
      trialEnd: number | null;
      status: string;
    };

    return responseData;
  } catch (error: any) {
    console.error('Error creating trial subscription:', error);
    throw new Error(
      error.message || 'An error occurred while creating the trial subscription'
    );
  }
};

/**
 * Get payment methods for the current user
 */
export const getPaymentMethods = async (): Promise<any[]> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to get payment methods');
    }

    // Call the Firebase function to get payment methods
    const getPaymentMethodsFn = httpsCallable(
      functions,
      'getPaymentMethods'
    );

    const result = await getPaymentMethodsFn();

    // Cast the result data to the expected type
    const data = result.data as any[];

    return data;
  } catch (error: any) {
    console.error('Error getting payment methods:', error);
    throw new Error(
      error.message || 'An error occurred while getting payment methods'
    );
  }
};

/**
 * Add a new payment method
 */
export const addPaymentMethod = async (
  paymentMethodId: string
): Promise<{ success: boolean }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to add a payment method');
    }

    // Call the Firebase function to add a payment method
    const addPaymentMethodFn = httpsCallable(
      functions,
      'addPaymentMethod'
    );

    const result = await addPaymentMethodFn({
      paymentMethodId,
    });

    // Cast the result data to the expected type
    const data = result.data as { success: boolean };

    return data;
  } catch (error: any) {
    console.error('Error adding payment method:', error);
    throw new Error(
      error.message || 'An error occurred while adding the payment method'
    );
  }
};

/**
 * Remove a payment method
 */
export const removePaymentMethod = async (
  paymentMethodId: string
): Promise<{ success: boolean }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to remove a payment method');
    }

    // Call the Firebase function to remove a payment method
    const removePaymentMethodFn = httpsCallable(
      functions,
      'removePaymentMethod'
    );

    const result = await removePaymentMethodFn({
      paymentMethodId,
    });

    // Cast the result data to the expected type
    const data = result.data as { success: boolean };

    return data;
  } catch (error: any) {
    console.error('Error removing payment method:', error);
    throw new Error(
      error.message || 'An error occurred while removing the payment method'
    );
  }
};

/**
 * Set default payment method
 */
export const setDefaultPaymentMethod = async (
  paymentMethodId: string
): Promise<{ success: boolean }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to set default payment method');
    }

    // Call the Firebase function to set default payment method
    const setDefaultPaymentMethodFn = httpsCallable(
      functions,
      'setDefaultPaymentMethod'
    );

    const result = await setDefaultPaymentMethodFn({
      paymentMethodId,
    });

    // Cast the result data to the expected type
    const data = result.data as { success: boolean };

    return data;
  } catch (error: any) {
    console.error('Error setting default payment method:', error);
    throw new Error(
      error.message || 'An error occurred while setting the default payment method'
    );
  }
};

/**
 * Get invoices for the current user
 */
export const getInvoices = async (): Promise<any[]> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to get invoices');
    }

    // Call the Firebase function to get invoices
    const getInvoicesFn = httpsCallable(
      functions,
      'getInvoices'
    );

    const result = await getInvoicesFn();

    // Cast the result data to the expected type
    const data = result.data as any[];

    return data;
  } catch (error: any) {
    console.error('Error getting invoices:', error);
    throw new Error(
      error.message || 'An error occurred while getting invoices'
    );
  }
};

/**
 * Download an invoice
 */
export const downloadInvoice = async (
  invoiceId: string
): Promise<{ downloadUrl: string }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to download an invoice');
    }

    // Call the Firebase function to get invoice download URL
    const downloadInvoiceFn = httpsCallable(
      functions,
      'downloadInvoice'
    );

    const result = await downloadInvoiceFn({
      invoiceId,
    });

    // Cast the result data to the expected type
    const data = result.data as { downloadUrl: string };

    return data;
  } catch (error: any) {
    console.error('Error downloading invoice:', error);
    throw new Error(
      error.message || 'An error occurred while downloading the invoice'
    );
  }
};

/**
 * Create a setup intent for adding payment methods
 */
export const createSetupIntent = async (): Promise<{ clientSecret: string }> => {
  try {
    // Ensure user is authenticated
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be authenticated to create a setup intent');
    }

    // Call the Firebase function to create a setup intent
    const createSetupIntentFn = httpsCallable(
      functions,
      'createSetupIntent'
    );

    const result = await createSetupIntentFn();

    // Cast the result data to the expected type
    const data = result.data as { clientSecret: string };

    return data;
  } catch (error: any) {
    console.error('Error creating setup intent:', error);
    throw new Error(
      error.message || 'An error occurred while creating the setup intent'
    );
  }
};

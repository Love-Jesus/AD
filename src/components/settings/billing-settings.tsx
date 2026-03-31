import { useState, useEffect, FormEvent, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  CreditCard, 
  Download, 
  Calendar,
  CheckCircle,
  Plus,
  Edit,
  Trash2,
  Loader2,
  AlertCircle,
  ExternalLink,
  Clock,
  Zap
} from "lucide-react";
import { getCurrentSubscription, getSubscriptionRenewalDate, willCancelAtPeriodEnd, getTrialDaysRemaining, isInTrialPeriod } from "@/services/subscription";
import { 
  getPaymentMethods, 
  removePaymentMethod, 
  setDefaultPaymentMethod,
  getInvoices,
  downloadInvoice,
  updateSubscription,
  cancelSubscription,
  createSetupIntent
} from "@/services/stripe";
import { Subscription } from "@/types/subscription";
import { PLANS, getPlanById, getPriceId } from "@/types/subscription";
import { toast } from "@/components/ui/use-toast";
import { getStripePromise } from "@/services/stripe";
import { Elements, CardNumberElement, CardExpiryElement, CardCvcElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { Input } from "@/components/ui/input";
import { CreditUsageView } from "@/components/settings/credit-usage-view";
import { normalizePlanId } from "@/lib/plan-normalization";

// Initialize Stripe
const stripePromise = getStripePromise();

interface StripePaymentMethod {
  id: string;
  type: string;
  card?: {
    brand: string;
    last4: string;
    exp_month: number;
    exp_year: number;
  };
}

interface StripeInvoice {
  id: string;
  created: number;
  amount_paid: number;
  status: string;
  description: string;
  invoice_pdf?: string;
  hosted_invoice_url?: string;
}

function PaymentMethodSetupForm(props: { onComplete: () => void }) {
  const { onComplete } = props;
  const stripe = useStripe();
  const elements = useElements();
  const [name, setName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("dark")
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsDarkMode(root.classList.contains("dark"));
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const cardElementOptions = useMemo(
    () => ({
      style: {
        base: {
          fontSize: "16px",
          color: isDarkMode ? "#f8fafc" : "#0f172a",
          backgroundColor: "transparent",
          iconColor: isDarkMode ? "#94a3b8" : "#64748b",
          fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          "::placeholder": {
            color: isDarkMode ? "#94a3b8" : "#64748b",
          },
        },
        invalid: {
          color: "#ef4444",
          iconColor: "#ef4444",
        },
      },
    }),
    [isDarkMode]
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!stripe || !elements) return;
    if (!name.trim()) {
      setErrorMessage('Full name is required');
      return;
    }

    const cardNumberElement = elements.getElement(CardNumberElement);
    if (!cardNumberElement) {
      setErrorMessage('Card input not ready');
      return;
    }

    try {
      setIsProcessing(true);
      const { clientSecret } = await createSetupIntent();
      const result = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card: cardNumberElement,
          billing_details: { name }
        }
      });

      if (result.error) {
        throw new Error(result.error.message || 'Failed to add payment method.');
      }

      toast({
        title: "Success",
        description: "Payment method added successfully.",
        type: "success",
      });
      onComplete();
    } catch (error: any) {
      setErrorMessage(error.message || 'Failed to add payment method.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="mb-2 block text-sm font-medium text-foreground">Card number</label>
        <div className="rounded-lg border border-border bg-card p-4 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
          <CardNumberElement options={cardElementOptions} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="mb-2 block text-sm font-medium text-foreground">Expiration date</label>
          <div className="rounded-lg border border-border bg-card p-4 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
            <CardExpiryElement options={cardElementOptions} />
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-foreground">Security code</label>
          <div className="rounded-lg border border-border bg-card p-4 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
            <CardCvcElement options={cardElementOptions} />
          </div>
        </div>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-foreground">Full name</label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter your full name"
          className="border-border bg-card text-foreground placeholder:text-muted-foreground focus-visible:ring-ring"
        />
      </div>

      {errorMessage && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {errorMessage}
        </div>
      )}

      <Button
        type="submit"
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
        disabled={isProcessing || !stripe}
      >
        {isProcessing ? (
          <>
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            Saving...
          </>
        ) : (
          'Save payment method'
        )}
      </Button>
    </form>
  );
}

export function BillingSettings({ showUsage = false }: { showUsage?: boolean } = {}) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<StripePaymentMethod[]>([]);
  const [invoices, setInvoices] = useState<StripeInvoice[]>([]);
  const [renewalDate, setRenewalDate] = useState<Date | null>(null);
  const [willCancel, setWillCancel] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingPaymentMethods, setIsLoadingPaymentMethods] = useState<boolean>(false);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showChangePlan, setShowChangePlan] = useState<boolean>(false);
  const [selectedPlan, setSelectedPlan] = useState<string>("");
  const [isChangingPlan, setIsChangingPlan] = useState<boolean>(false);
  const [isCanceling, setIsCanceling] = useState<boolean>(false);
  const [isTrialUser, setIsTrialUser] = useState<boolean>(false);
  const [trialDaysRemaining, setTrialDaysRemaining] = useState<number>(0);
  const [showAddPaymentMethod, setShowAddPaymentMethod] = useState(false);

  useEffect(() => {
    const fetchBillingData = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const [subscriptionData, renewalDateValue, willCancelValue, isTrialPeriod, trialDays] = await Promise.all([
          getCurrentSubscription(),
          getSubscriptionRenewalDate(),
          willCancelAtPeriodEnd(),
          isInTrialPeriod(),
          getTrialDaysRemaining()
        ]);

        setSubscription(subscriptionData);
        const normalizedPlan = normalizePlanId((subscriptionData as any)?.planId ?? null);
        setSelectedPlan(normalizedPlan === 'core' || normalizedPlan === 'autonomous' ? normalizedPlan : '');
        setRenewalDate(renewalDateValue);
        setWillCancel(willCancelValue);
        setIsTrialUser(isTrialPeriod);
        setTrialDaysRemaining(trialDays);

        // Load payment methods and invoices for active or trialing subscriptions
        if (subscriptionData && ['active', 'trialing', 'past_due'].includes(subscriptionData.status)) {
          await Promise.all([
            loadPaymentMethods(),
            loadInvoices()
          ]);
        }
      } catch (error) {
        console.error('Error fetching billing data:', error);
        setError('Failed to load billing information. Please try again.');
        toast({
          title: "Error",
          description: "Failed to load billing information. Please try again.",
          type: "error",
        });
      } finally {
        setIsLoading(false);
      }
    };

    fetchBillingData();
  }, []);

  const loadPaymentMethods = async () => {
    try {
      setIsLoadingPaymentMethods(true);
      const methods = await getPaymentMethods();
      setPaymentMethods(methods);
    } catch (error) {
      console.error('Error loading payment methods:', error);
      toast({
        title: "Error",
        description: "Failed to load payment methods.",
        type: "error",
      });
    } finally {
      setIsLoadingPaymentMethods(false);
    }
  };

  const loadInvoices = async () => {
    try {
      setIsLoadingInvoices(true);
      const invoiceData = await getInvoices();
      setInvoices(invoiceData);
    } catch (error) {
      console.error('Error loading invoices:', error);
      toast({
        title: "Error",
        description: "Failed to load invoices.",
        type: "error",
      });
    } finally {
      setIsLoadingInvoices(false);
    }
  };

  const handleAddPaymentMethod = () => {
    setShowAddPaymentMethod(true);
  };

  const handleRemovePaymentMethod = async (methodId: string) => {
    try {
      await removePaymentMethod(methodId);
      await loadPaymentMethods();
      toast({
        title: "Success",
        description: "Payment method removed successfully.",
        type: "success",
      });
    } catch (error) {
      console.error('Error removing payment method:', error);
      toast({
        title: "Error",
        description: "Failed to remove payment method. Please try again.",
        type: "error",
      });
    }
  };

  const handleSetDefaultPaymentMethod = async (methodId: string) => {
    try {
      await setDefaultPaymentMethod(methodId);
      await loadPaymentMethods();
      toast({
        title: "Success",
        description: "Default payment method updated successfully.",
        type: "success",
      });
    } catch (error) {
      console.error('Error setting default payment method:', error);
      toast({
        title: "Error",
        description: "Failed to update default payment method. Please try again.",
        type: "error",
      });
    }
  };

  const handleChangePlan = async () => {
    if (!subscription || !selectedPlan) return;

    try {
      setIsChangingPlan(true);
      const newPriceId = getPriceId(selectedPlan as any, false); // Assuming monthly for now
      
      if (!newPriceId) {
        throw new Error('Invalid plan selected');
      }

      await updateSubscription(subscription.id, newPriceId);
      
      // Refresh subscription data
      const updatedSubscription = await getCurrentSubscription();
      setSubscription(updatedSubscription);
      
      setShowChangePlan(false);
      toast({
        title: "Success",
        description: "Plan changed successfully.",
        type: "success",
      });
    } catch (error) {
      console.error('Error changing plan:', error);
      toast({
        title: "Error",
        description: "Failed to change plan. Please try again.",
        type: "error",
      });
    } finally {
      setIsChangingPlan(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!subscription) return;

    try {
      setIsCanceling(true);
      await cancelSubscription(subscription.id);
      
      // Refresh subscription data
      const updatedSubscription = await getCurrentSubscription();
      setSubscription(updatedSubscription);
      setWillCancel(true);
      
      toast({
        title: "Subscription Canceled",
        description: "Your subscription will end at the current billing period.",
        type: "success",
      });
    } catch (error) {
      console.error('Error canceling subscription:', error);
      toast({
        title: "Error",
        description: "Failed to cancel subscription. Please try again.",
        type: "error",
      });
    } finally {
      setIsCanceling(false);
    }
  };

  const handleDownloadInvoice = async (invoiceId: string) => {
    try {
      const { downloadUrl } = await downloadInvoice(invoiceId);
      
      // Open the download URL in a new tab
      window.open(downloadUrl, '_blank');
      
      toast({
        title: "Success",
        description: "Invoice download started.",
        type: "success",
      });
    } catch (error) {
      console.error('Error downloading invoice:', error);
      toast({
        title: "Error",
        description: "Failed to download invoice. Please try again.",
        type: "error",
      });
    }
  };

  const formatDate = (dateString: string | Date | number) => {
    const date = typeof dateString === 'number' 
      ? new Date(dateString * 1000) 
      : typeof dateString === 'string' 
        ? new Date(dateString) 
        : dateString;
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const getPlanName = (planId: string) => {
    const plan = getPlanById(planId as any);
    return plan?.name || 'Unknown Plan';
  };

  const getPlanPrice = (planId: string) => {
    const plan = getPlanById(planId as any);
    return { price: plan?.priceMonthly || 0, cycle: 'month' };
  };

  const replaceLegacyPlanLabels = (text: string): string =>
    text
      .replace(/assist\s*\+\s*automate/gi, 'Autonomous')
      .replace(/team\s*support/gi, 'Core')
      .replace(/\bhuman\b/gi, 'Core');

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-8 w-8 animate-spin" />
              <span className="ml-2">Loading billing information...</span>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-center h-32 text-center">
              <div>
                <AlertCircle className="h-8 w-8 text-red-500 mx-auto mb-2" />
                <p className="text-red-600">{error}</p>
                <Button 
                  variant="outline" 
                  onClick={() => window.location.reload()} 
                  className="mt-4"
                >
                  Retry
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const planInfo = subscription ? getPlanPrice(subscription.planId) : { price: 0, cycle: 'month' };
  const planName = subscription ? getPlanName(subscription.planId) : 'No Active Plan';
  const isPastDue = subscription?.status === 'past_due' || subscription?.status === 'unpaid';

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return <Badge variant="default" className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">Paid</Badge>;
      case 'open':
        return <Badge variant="secondary">Pending</Badge>;
      case 'void':
      case 'uncollectible':
        return <Badge variant="destructive">Failed</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {isPastDue && (
        <Card className="border-red-200 bg-red-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-800">
              <AlertCircle className="h-5 w-5" />
              Payment failed
            </CardTitle>
            <CardDescription className="text-red-700">
              AI features are disabled until your payment method is updated.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
      {/* Current Plan */}
      <div id="billing-plan">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Current Plan
            </CardTitle>
            <CardDescription>
              Your current subscription details and billing information
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <h3 className="font-semibold text-lg">{planName}</h3>
                <p className="text-muted-foreground">
                  €{planInfo.price}/{planInfo.cycle}
                </p>
                {renewalDate && (
                  <p className="text-sm text-muted-foreground mt-1">
                    {willCancel 
                      ? `Your subscription will end on ${formatDate(renewalDate)}`
                      : `Next billing date: ${formatDate(renewalDate)}`
                    }
                  </p>
                )}
                {subscription?.status === 'trialing' && (
                  <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    You’re currently on a free trial of {planName}. {trialDaysRemaining} days left.
                    {subscription.planId === 'core' && (
                      <div className="mt-1">
                        Upgrade to Autonomous to unlock autonomous AI resolutions (500 included per billing period, then €0.49 per resolution).
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {subscription?.status === 'active' || subscription?.status === 'trialing' ? (
                  <Badge variant="default" className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
                    <CheckCircle className="h-3 w-3 mr-1" />
                    {subscription.status === 'trialing' ? 'Trial' : 'Active'}
                  </Badge>
                ) : subscription?.status === 'canceled' ? (
                  <Badge variant="destructive">
                    Canceled
                  </Badge>
                ) : (
                  <Badge variant="secondary">
                    {subscription?.status || 'Free'}
                  </Badge>
                )}
                {willCancel && (
                  <Badge variant="outline" className="text-red-700 border-red-300">
                    Canceling
                  </Badge>
                )}
                <Dialog open={showChangePlan} onOpenChange={setShowChangePlan}>
                  <DialogTrigger asChild>
                    <Button variant="outline" size="sm">
                      Change Plan
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Change Plan</DialogTitle>
                      <DialogDescription>
                        Select a new plan for your subscription
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <Select value={selectedPlan} onValueChange={setSelectedPlan}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a plan" />
                        </SelectTrigger>
                        <SelectContent>
                          {PLANS.map((plan) => (
                            <SelectItem key={plan.id} value={plan.id}>
                              {plan.name} - €{plan.priceMonthly}/month
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="flex gap-2">
                        <Button 
                          onClick={handleChangePlan} 
                          disabled={!selectedPlan || isChangingPlan}
                          className="flex-1"
                        >
                          {isChangingPlan ? (
                            <>
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              Changing...
                            </>
                          ) : (
                            'Change Plan'
                          )}
                        </Button>
                        <Button variant="outline" onClick={() => setShowChangePlan(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
                {subscription && !willCancel && (
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={handleCancelSubscription}
                    disabled={isCanceling}
                  >
                    {isCanceling ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                        Canceling...
                      </>
                    ) : (
                      'Cancel'
                    )}
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {showUsage && (
        <div id="billing-usage">
          <CreditUsageView />
        </div>
      )}

      {/* Billing History */}
      <div id="billing-invoices">
        <Card>
          <CardHeader>
            <CardTitle>Billing History</CardTitle>
            <CardDescription>
              View and download your past invoices
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingInvoices ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="h-6 w-6 animate-spin mr-2" />
                <span>Loading invoices...</span>
              </div>
            ) : invoices.length === 0 ? (
              <div className="text-center p-8 text-muted-foreground">
                <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No invoices found</p>
                <p className="text-sm">Your invoices will appear here once you have a subscription</p>
              </div>
            ) : (
              <div className="space-y-4">
                {invoices.map((invoice, index) => (
                  <div key={invoice.id}>
                    <div className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center gap-4">
                        <div className="p-2 bg-muted rounded-lg">
                          <Calendar className="h-5 w-5" />
                        </div>
                        <div>
                          <h4 className="font-medium">
                            {replaceLegacyPlanLabels(invoice.description || 'Subscription Payment')}
                          </h4>
                          <p className="text-sm text-muted-foreground">
                            {formatDate(invoice.created)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="font-medium">${(invoice.amount_paid / 100).toFixed(2)}</p>
                          {getStatusBadge(invoice.status)}
                        </div>
                        <div className="flex gap-2">
                          {invoice.invoice_pdf && (
                            <Button 
                              variant="outline" 
                              size="sm" 
                              onClick={() => handleDownloadInvoice(invoice.id)}
                            >
                              <Download className="h-4 w-4 mr-1" />
                              Download
                            </Button>
                          )}
                          {invoice.hosted_invoice_url && (
                            <Button 
                              variant="outline" 
                              size="sm" 
                              onClick={() => window.open(invoice.hosted_invoice_url, '_blank')}
                            >
                              <ExternalLink className="h-4 w-4 mr-1" />
                              View
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                    {index < invoices.length - 1 && <Separator className="my-4" />}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      {/* Payment Methods */}
      <div id="billing-payment-methods">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                Payment Methods
              </CardTitle>
              <CardDescription>
                Manage your payment methods and billing information
              </CardDescription>
            </div>
            <Dialog open={showAddPaymentMethod} onOpenChange={setShowAddPaymentMethod}>
              <DialogTrigger asChild>
                <Button size="sm" onClick={handleAddPaymentMethod}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Payment Method
                </Button>
              </DialogTrigger>
              <DialogContent className="border-border bg-card text-foreground">
                <DialogHeader>
                  <DialogTitle>Add payment method</DialogTitle>
                  <DialogDescription className="text-muted-foreground">
                    Save a card for future billing and renewals.
                  </DialogDescription>
                </DialogHeader>
                <Elements stripe={stripePromise}>
                  <PaymentMethodSetupForm
                    onComplete={async () => {
                      setShowAddPaymentMethod(false);
                      await loadPaymentMethods();
                    }}
                  />
                </Elements>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoadingPaymentMethods ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="h-6 w-6 animate-spin mr-2" />
                <span>Loading payment methods...</span>
              </div>
            ) : paymentMethods.length === 0 ? (
              <div className="text-center p-8 text-muted-foreground">
                <CreditCard className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No payment methods found</p>
                <p className="text-sm">Add a payment method to manage your subscription</p>
              </div>
            ) : (
              paymentMethods.map((method, index) => (
                <div key={method.id}>
                  <div className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-muted rounded-lg">
                        <CreditCard className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">
                            {method.card ? 
                              `${method.card.brand.charAt(0).toUpperCase() + method.card.brand.slice(1)} •••• ${method.card.last4}` :
                              'Payment Method'
                            }
                          </span>
                          {index === 0 && (
                            <Badge variant="secondary" className="text-xs">Default</Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {method.card ? 
                            `Expires ${method.card.exp_month.toString().padStart(2, '0')}/${method.card.exp_year}` :
                            'Payment method details'
                          }
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {index !== 0 && (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          onClick={() => handleSetDefaultPaymentMethod(method.id)}
                        >
                          <Edit className="h-4 w-4 mr-1" />
                          Set Default
                        </Button>
                      )}
                      {paymentMethods.length > 1 && (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          onClick={() => handleRemovePaymentMethod(method.id)}
                        >
                          <Trash2 className="h-4 w-4 mr-1" />
                          Remove
                        </Button>
                      )}
                    </div>
                  </div>
                  {index < paymentMethods.length - 1 && <Separator className="my-4" />}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

    </div>
  );
}

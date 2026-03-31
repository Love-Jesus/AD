import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { getPlanById, getPriceId, Plan, PlanId } from '@/types/subscription';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { auth } from '@/lib/firebase';
import { getCurrentPlan } from '@/services/subscription';
import { getCurrentUserTeam } from '@/services/teams';
import { isTeamAdmin } from '@/services/teamMembers';
import { toast } from '@/components/ui/use-toast';
import { Elements } from '@stripe/react-stripe-js';
import { getStripePromise, createSubscription, addPaymentMethod, setDefaultPaymentMethod, updateSubscription } from '@/services/stripe';
import StripePaymentForm from '@/components/checkout/StripePaymentForm';
import { ArrowLeft, Check, Shield } from 'lucide-react';
import { normalizePlanId } from '@/lib/plan-normalization';

// Load Stripe
const stripePromise = getStripePromise();

interface LocationState {
  planId?: PlanId;
  isYearly?: boolean;
  fromGate?: boolean;
  unifiedTrial?: boolean;
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [isYearly, setIsYearly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [isUnifiedTrial, setIsUnifiedTrial] = useState(false);
  const [teamData, setTeamData] = useState<any | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // Check if user is authenticated
        if (!auth.currentUser) {
          navigate('/login', { state: { redirectTo: '/checkout' } });
          return;
        }

        const userId = auth.currentUser.uid;
        const team = await getCurrentUserTeam(userId);
        if (team) {
          const canManageBilling = await isTeamAdmin(userId, team.id);
          if (!canManageBilling) {
            toast({
              title: "Admin access required",
              description: "Only workspace admins can manage billing.",
              type: "error"
            });
            navigate('/settings');
            return;
          }
          setTeamData(team);
        }

        // Get current plan (for future use if needed)
        await getCurrentPlan();

        // Get selected plan from location state
        const state = (location.state as LocationState) || {};
        const unifiedTrial = Boolean(state.fromGate || state.unifiedTrial);
        setIsUnifiedTrial(unifiedTrial);

        const normalizedRequestedPlan = normalizePlanId(state.planId ?? null);
        const planId = unifiedTrial ? 'autonomous' : normalizedRequestedPlan || 'core';
        const plan = getPlanById(planId);
        if (plan) {
          setSelectedPlan(plan);
        }

        setIsYearly(unifiedTrial ? false : Boolean(state.isYearly));
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [navigate, location]);

  const handlePlanChange = (planId: string) => {
    const plan = getPlanById(planId as PlanId);
    if (plan) {
      setSelectedPlan(plan);
    }
  };

  const getMonthlyPrice = () => {
    if (!selectedPlan) return 0;
    return selectedPlan.priceMonthly;
  };

  const getYearlyPrice = () => {
    if (!selectedPlan) return 0;
    return selectedPlan.priceYearly;
  };

  const getCurrentPrice = () => {
    return isYearly ? getYearlyPrice() : getMonthlyPrice();
  };

  const getYearlySavings = () => {
    if (!selectedPlan) return 0;
    const monthlyTotal = selectedPlan.priceMonthly * 12;
    return monthlyTotal - selectedPlan.priceYearly;
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-screen bg-gray-50 dark:bg-gray-900">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!selectedPlan) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">Plan not found</h1>
          <p className="mb-6 text-gray-600">Please select a plan to continue.</p>
          <Button onClick={() => navigate('/pricing')}>
            View Plans
          </Button>
        </div>
      </div>
    );
  }

  const isExistingTrial = Boolean(teamData?.subscriptionStatus === "trialing" && teamData?.subscriptionId);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Clean Header */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
        <div className="max-w-6xl mx-auto px-6">
          <div className="flex items-center justify-between h-16">
            <Button
              variant="ghost"
              onClick={() => showPaymentForm ? setShowPaymentForm(false) : navigate('/pricing')}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="h-4 w-4" />
              {showPaymentForm ? 'Payment method' : 'Build your plan'}
            </Button>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">English (US)</span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-12">
        {!showPaymentForm ? (
          /* Step 1: Plan Configuration */
          <div className="grid lg:grid-cols-2 gap-12">
            {/* Left Side - Plan Builder */}
            <div className="space-y-8">
              <div>
                <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-2">
                  {isExistingTrial ? 'Add a payment method' : isUnifiedTrial ? 'Start your trial' : 'Build your plan'}
                </h1>
                {(isUnifiedTrial || isExistingTrial) && (
                  <p className="text-gray-600 dark:text-gray-400">
                    {isExistingTrial
                      ? 'Save a card to keep service running after your trial ends.'
                      : 'Full access to widget and AI features during your trial. You can choose a plan before your trial ends.'}
                  </p>
                )}
              </div>

              {!isUnifiedTrial && (
                <div className="space-y-4">
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Billing period</h2>
                  <div className="space-y-3">
                    <label className="flex items-center gap-3 cursor-pointer p-4 border border-gray-200 rounded-lg hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800">
                      <input
                        type="radio"
                        name="billing"
                        checked={!isYearly}
                        onChange={() => setIsYearly(false)}
                        className="w-5 h-5 text-purple-600"
                      />
                      <span className="font-medium text-gray-900 dark:text-white">Pay monthly</span>
                    </label>
                    <label className="flex items-center gap-3 cursor-pointer p-4 border border-gray-200 rounded-lg hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800">
                      <input
                        type="radio"
                        name="billing"
                        checked={isYearly}
                        onChange={() => setIsYearly(true)}
                        className="w-5 h-5 text-purple-600"
                      />
                      <span className="font-medium text-gray-900 dark:text-white">Pay annually</span>
                      <Badge className="bg-orange-100 text-orange-800 text-xs font-medium">
                        Save with annual
                      </Badge>
                    </label>
                  </div>
                </div>
              )}

              {!isUnifiedTrial && (
                <div className="space-y-6">
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Choose your plan</h2>
                  
                  <div className="grid grid-cols-1 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Plan</label>
                      <Select value={selectedPlan.id} onValueChange={handlePlanChange}>
                        <SelectTrigger className="h-12">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="core">Core</SelectItem>
                          <SelectItem value="autonomous">Autonomous</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Features List */}
                  <div className="grid grid-cols-2 gap-x-8 gap-y-3">
                    {selectedPlan.features
                      .filter(f => f.included)
                      .slice(0, 8)
                      .map((feature, index) => (
                        <div key={index} className="flex items-center gap-3">
                          <Check className="h-5 w-5 text-green-600 flex-shrink-0" />
                          <span className="text-sm text-gray-700 dark:text-gray-300">{feature.name}</span>
                        </div>
                      ))
                    }
                  </div>
                </div>
              )}
            </div>

            {/* Right Side - Order Summary */}
            <div>
              <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-200 dark:border-gray-700 sticky top-8">
                <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">
                  {isUnifiedTrial || isExistingTrial ? 'Trial summary' : 'Order summary'}
                </h2>
                
                <div className="space-y-4 mb-8">
                  <div>
                    <h3 className="font-semibold text-lg text-gray-900 dark:text-white">{selectedPlan.name} plan</h3>
                  </div>
                  
                  <div className="flex justify-between items-center py-2">
                    <span className="text-gray-600 dark:text-gray-400">
                      1 × Workspace
                    </span>
                    <div className="text-right">
                      <div className="font-semibold text-gray-900 dark:text-white">
                        €{isYearly ? Math.round(selectedPlan.priceYearly / 12) : selectedPlan.priceMonthly}/mo
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex justify-between items-center py-2 border-t border-gray-200 dark:border-gray-700">
                    <span className="text-gray-600 dark:text-gray-400">
                      {isUnifiedTrial || isExistingTrial ? 'After trial (monthly)' : 'Monthly total'}
                    </span>
                    <div className="text-right">
                      <div className="font-semibold text-gray-900 dark:text-white">
                        €{isYearly ? Math.round(selectedPlan.priceYearly / 12) : selectedPlan.priceMonthly}/mo
                      </div>
                    </div>
                  </div>
                  
                  {isYearly && (
                    <div className="text-sm text-orange-600 font-medium bg-orange-50 dark:bg-orange-900/20 px-3 py-2 rounded-lg">
                      Save ${getYearlySavings()}/yr
                    </div>
                  )}

                  {selectedPlan.id === "autonomous" && (
                    <div className="text-sm text-teal-700 bg-teal-50 dark:bg-teal-900/20 px-3 py-2 rounded-lg">
                      Includes 500 AI resolutions per billing period. Additional usage is billed at €0.49 per resolution.
                    </div>
                  )}
                  
                  {isUnifiedTrial || isExistingTrial ? (
                    <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-700">
                      <span className="font-bold text-xl text-gray-900 dark:text-white">Due today</span>
                      <span className="font-bold text-xl text-gray-900 dark:text-white">€0</span>
                    </div>
                  ) : (
                    <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-700">
                      <span className="font-bold text-xl text-gray-900 dark:text-white">Total</span>
                      <span className="font-bold text-xl text-gray-900 dark:text-white">
                        €{isYearly ? getYearlyPrice() : getCurrentPrice()}{isYearly ? '/yr' : '/mo'}
                      </span>
                    </div>
                  )}
                </div>
                
                <Button 
                  className="w-full bg-gray-900 hover:bg-gray-800 text-white font-semibold py-4 rounded-full text-lg"
                  onClick={() => setShowPaymentForm(true)}
                >
                  {isExistingTrial ? 'Continue to add payment method' : isUnifiedTrial ? 'Continue to start trial' : 'Continue to payment'}
                </Button>
                
                <div className="mt-6 text-center">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <Shield className="h-4 w-4 text-green-600" />
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Fin Million Dollar Guarantee</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Step 2: Payment Form */
          <div className="max-w-4xl mx-auto">
            <div className="grid lg:grid-cols-2 gap-12">
              {/* Payment Form */}
              <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-200 dark:border-gray-700">
                <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-8">
                  Payment method
                </h1>
                
                {/* Payment Method Selection */}
                <div className="grid grid-cols-2 gap-4 mb-8">
                  <div className="border-2 border-orange-500 rounded-xl p-4 bg-orange-50 dark:bg-orange-900/20">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-orange-500 rounded-lg flex items-center justify-center">
                        <Check className="h-4 w-4 text-white" />
                      </div>
                      <span className="font-semibold text-gray-900 dark:text-white">Card</span>
                    </div>
                  </div>
                  <div className="border border-gray-300 dark:border-gray-600 rounded-xl p-4 bg-gray-50 dark:bg-gray-700 opacity-50">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-gray-400 rounded-lg flex items-center justify-center">
                        <span className="text-white text-sm font-bold">G</span>
                      </div>
                      <span className="font-semibold text-gray-600">Google Pay</span>
                    </div>
                  </div>
                </div>

                {/* Stripe Payment Form */}
                <Elements stripe={stripePromise}>
                  <StripePaymentForm
                    amount={getCurrentPrice()}
                    currency="eur"
                    isYearly={isYearly}
                    planName={selectedPlan.name}
                    ctaLabel={isExistingTrial ? 'Save payment method' : isUnifiedTrial ? 'Start trial' : 'Pay now'}
                    onSuccess={async (paymentMethodId) => {
                      try {
                        setIsLoading(true);

                        const priceId = selectedPlan ? getPriceId(selectedPlan.id, isYearly) : undefined;
                        if (!priceId) {
                          throw new Error('Unable to resolve Stripe price ID for the selected plan.');
                        }

                        if (isExistingTrial) {
                          await addPaymentMethod(paymentMethodId);
                          await setDefaultPaymentMethod(paymentMethodId);

                          const normalizedTeamPlan = normalizePlanId(teamData?.planType ?? null);
                          if (teamData?.subscriptionId && normalizedTeamPlan && normalizedTeamPlan !== selectedPlan.id) {
                            await updateSubscription(teamData.subscriptionId, priceId);
                          }

                          navigate('/checkout/success', {
                            state: {
                              planId: selectedPlan.id,
                              isYearly,
                              subscriptionId: teamData?.subscriptionId
                            }
                          });
                          return;
                        }

                        const result = await createSubscription(
                          priceId,
                          paymentMethodId,
                          isYearly
                        );

                        if (result.clientSecret) {
                          const stripe = await stripePromise;
                          if (!stripe) {
                            throw new Error('Stripe failed to load');
                          }
                          const confirmation = await stripe.confirmCardPayment(result.clientSecret);
                          if (confirmation.error) {
                            throw new Error(confirmation.error.message || 'Payment confirmation failed.');
                          }
                        }
                        
                        navigate('/checkout/success', {
                          state: {
                            planId: selectedPlan.id,
                            isYearly,
                            subscriptionId: result.subscriptionId
                          }
                        });
                      } catch (error) {
                        console.error('Error creating subscription:', error);
                        toast({
                          title: "Payment failed",
                          description: error instanceof Error ? error.message : "Failed to complete payment.",
                          type: "error",
                        });
                        setIsLoading(false);
                      }
                    }}
                    onError={(error) => {
                      console.error('Payment error:', error);
                      setIsLoading(false);
                    }}
                  />
                </Elements>

                {/* Terms */}
                <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                    {isExistingTrial
                      ? "Your payment method will be saved. You'll be charged on your trial end date unless you cancel."
                      : `Your 14-day trial starts today. You’ll be charged €${getCurrentPrice()} on ${new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toLocaleDateString()} unless you cancel.`}
                    {" "}
                    By continuing and using Adealo Services, you agree to our{" "}
                    <Button variant="link" className="text-blue-600 p-0 h-auto text-sm underline">
                      Terms of Service
                    </Button>{" "}
                    and{" "}
                    <Button variant="link" className="text-blue-600 p-0 h-auto text-sm underline">
                      Privacy Policy
                    </Button>
                    .
                  </p>

                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Try Adealo risk-free with our{" "}
                    <Button variant="link" className="text-blue-600 p-0 h-auto text-sm underline">
                      Money Back Guarantee
                    </Button>
                    .
                  </p>
                </div>
              </div>

              {/* Order Summary (Compact) */}
              <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-200 dark:border-gray-700 h-fit">
                <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">
                  {isUnifiedTrial || isExistingTrial ? 'Trial summary' : 'Order summary'}
                </h2>
                
                <div className="space-y-4 mb-6">
                  <div>
                    <h3 className="font-semibold text-lg text-gray-900 dark:text-white">{selectedPlan.name} plan</h3>
                  </div>
                  
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 dark:text-gray-400">
                      1 × Workspace
                    </span>
                    <span className="font-semibold text-gray-900 dark:text-white">
                      €{isYearly ? Math.round(selectedPlan.priceYearly / 12) : selectedPlan.priceMonthly}/mo
                    </span>
                  </div>
                  
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 dark:text-gray-400">
                      {isUnifiedTrial || isExistingTrial ? 'After trial (monthly)' : 'Monthly total'}
                    </span>
                    <span className="font-semibold text-gray-900 dark:text-white">
                      €{isYearly ? Math.round(selectedPlan.priceYearly / 12) : selectedPlan.priceMonthly}/mo
                    </span>
                  </div>
                  
                  {isYearly && (
                    <div className="text-sm text-orange-600 font-medium bg-orange-50 dark:bg-orange-900/20 px-3 py-2 rounded-lg">
                      Save ${getYearlySavings()}/yr
                    </div>
                  )}

                  {selectedPlan.id === "autonomous" && (
                    <div className="text-sm text-teal-700 bg-teal-50 dark:bg-teal-900/20 px-3 py-2 rounded-lg">
                      Includes 500 AI resolutions per billing period. Additional usage is billed at €0.49 per resolution.
                    </div>
                  )}
                  
                  {isUnifiedTrial || isExistingTrial ? (
                    <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-700">
                      <span className="font-bold text-xl text-gray-900 dark:text-white">Due today</span>
                      <span className="font-bold text-xl text-gray-900 dark:text-white">€0</span>
                    </div>
                  ) : (
                    <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-700">
                      <span className="font-bold text-xl text-gray-900 dark:text-white">Due today</span>
                      <span className="font-bold text-xl text-gray-900 dark:text-white">
                        €{isYearly ? getYearlyPrice() : getCurrentPrice()}{isYearly ? '/yr' : '/mo'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="text-center">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <Shield className="h-4 w-4 text-green-600" />
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Secured by Stripe</span>
                  </div>
                  <p className="text-xs text-gray-500">Prices in USD, excluding tax.</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

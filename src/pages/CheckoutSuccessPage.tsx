import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { getPlanById, PlanId, Plan } from '@/types/subscription';
import { Check, ArrowRight, Shield } from 'lucide-react';

interface LocationState {
  planId: PlanId;
  isYearly: boolean;
  subscriptionId: string;
}

interface PlanDetails {
  plan: Plan;
  isYearly: boolean;
  subscriptionId: string;
}

export default function CheckoutSuccessPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [planDetails, setPlanDetails] = useState<PlanDetails | null>(null);

  useEffect(() => {
    const state = location.state as LocationState;
    if (state?.planId) {
      const plan = getPlanById(state.planId);
      if (plan) {
        setPlanDetails({
          plan,
          isYearly: state.isYearly,
          subscriptionId: state.subscriptionId
        });
      } else {
        navigate('/dashboard');
      }
    } else {
      // Redirect to dashboard if no state
      navigate('/dashboard');
    }
  }, [location, navigate]);

  if (!planDetails) {
    return (
      <div className="flex justify-center items-center h-screen bg-gray-50 dark:bg-gray-900">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  const isAiPlan = planDetails.plan?.id === "assist_automate";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center px-6">
      <div className="max-w-2xl w-full">
        {/* Success Card */}
        <div className="bg-white dark:bg-gray-800 rounded-3xl p-12 shadow-sm border border-gray-200 dark:border-gray-700 text-center">
          {/* Success Icon */}
          <div className="w-20 h-20 bg-green-100 dark:bg-green-900/20 rounded-full flex items-center justify-center mx-auto mb-8">
            <Check className="h-10 w-10 text-green-600" />
          </div>

          {/* Success Message */}
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">
            Welcome to Adealo!
          </h1>
          
          <p className="text-xl text-gray-600 dark:text-gray-400 mb-8">
            Your {planDetails.plan?.name} trial is now active
          </p>

          {/* Plan Details */}
          <div className="bg-gray-50 dark:bg-gray-700 rounded-2xl p-6 mb-8">
            <div className="flex items-center justify-between mb-4">
              <span className="text-gray-600 dark:text-gray-400">Plan</span>
              <span className="font-semibold text-gray-900 dark:text-white">
                {planDetails.plan?.name}
              </span>
            </div>
            
            <div className="flex items-center justify-between mb-4">
              <span className="text-gray-600 dark:text-gray-400">Billing</span>
              <span className="font-semibold text-gray-900 dark:text-white">
                {planDetails.isYearly ? 'Annual' : 'Monthly'}
              </span>
            </div>
            
            <div className="flex items-center justify-between">
              <span className="text-gray-600 dark:text-gray-400">Trial ends</span>
              <span className="font-semibold text-gray-900 dark:text-white">
                {new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toLocaleDateString()}
              </span>
            </div>
          </div>

          {/* What's Next */}
          <div className="text-left mb-8">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
              What's next?
            </h2>
            
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 bg-blue-100 dark:bg-blue-900/20 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-blue-600 text-sm font-bold">1</span>
                </div>
                <span className="text-gray-700 dark:text-gray-300">
                  Create your widget and install it on your site
                </span>
              </div>
              
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 bg-blue-100 dark:bg-blue-900/20 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-blue-600 text-sm font-bold">2</span>
                </div>
                <span className="text-gray-700 dark:text-gray-300">
                  {isAiPlan ? "Create your AI agent and set the tone" : "Invite teammates to respond faster"}
                </span>
              </div>
              
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 bg-blue-100 dark:bg-blue-900/20 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-blue-600 text-sm font-bold">3</span>
                </div>
                <span className="text-gray-700 dark:text-gray-300">
                  {isAiPlan ? "Add knowledge so AI answers accurately" : "Start handling live conversations"}
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-4">
            {isAiPlan && (
              <Button
                onClick={() => navigate('/agents')}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-4 rounded-full text-lg"
              >
                Create AI Agent
                <ArrowRight className="h-5 w-5 ml-2" />
              </Button>
            )}
            <Button
              onClick={() => navigate('/dashboard')}
              className={`flex-1 font-semibold py-4 rounded-full text-lg ${
                isAiPlan
                  ? "bg-gray-900 hover:bg-gray-800 text-white"
                  : "bg-blue-600 hover:bg-blue-700 text-white"
              }`}
            >
              Go to Dashboard
              <ArrowRight className="h-5 w-5 ml-2" />
            </Button>
            
            <Button
              variant="outline"
              onClick={() => navigate('/settings?section=billing-settings')}
              className="flex-1 border-gray-300 dark:border-gray-600 font-semibold py-4 rounded-full text-lg"
            >
              Manage Subscription
            </Button>
          </div>

          {/* Support */}
          <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-center gap-2 mb-2">
              <Shield className="h-4 w-4 text-green-600" />
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Protected by our Money Back Guarantee
              </span>
            </div>
            
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Need help getting started?{' '}
              <Button variant="link" className="text-blue-600 p-0 h-auto text-sm underline">
                Contact our support team
              </Button>
            </p>
          </div>
        </div>

        {/* Additional Info */}
        <div className="mt-8 text-center">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            A confirmation email has been sent to your inbox with your subscription details.
          </p>
        </div>
      </div>
    </div>
  );
}

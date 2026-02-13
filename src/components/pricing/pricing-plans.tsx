import React, { useState } from 'react';
import { Plan, PLANS, calculatePlanPrice } from '@/types/subscription';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';

interface PricingPlansProps {
  currentPlanId?: string;
  onSelectPlan?: (plan: Plan, billingCycle: 'monthly' | 'yearly') => void;
  isYearly?: boolean;
  showToggle?: boolean;
}

export function PricingPlans({
  currentPlanId,
  onSelectPlan,
  isYearly = false,
  showToggle = true,
}: PricingPlansProps) {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>(
    isYearly ? 'yearly' : 'monthly'
  );

  const handleSelectPlan = (plan: Plan) => {
    if (onSelectPlan) {
      onSelectPlan(plan, billingCycle);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 py-8">
      {showToggle && (
        <div className="flex justify-center mb-10">
          <div className="bg-gray-100 dark:bg-gray-800 p-1 rounded-full inline-flex">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-4 py-2 rounded-full text-sm font-medium ${
                billingCycle === 'monthly'
                  ? 'bg-white dark:bg-gray-700 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setBillingCycle('yearly')}
              className={`px-4 py-2 rounded-full text-sm font-medium ${
                billingCycle === 'yearly'
                  ? 'bg-white dark:bg-gray-700 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              Yearly
              <span className="ml-1 text-xs font-bold text-green-500">
                Save 20%
              </span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {PLANS.map((plan) => {
          const totalPrice = calculatePlanPrice(plan.id, billingCycle === 'yearly');
          const displayPrice = billingCycle === 'yearly'
            ? Math.round(totalPrice / 12)
            : totalPrice;
          
          return (
            <Card
              key={plan.id}
              className={`flex flex-col h-full overflow-hidden border-2 ${
                plan.popular
                  ? 'border-blue-500 dark:border-blue-400'
                  : 'border-gray-200 dark:border-gray-700'
              } ${
                currentPlanId === plan.id
                  ? 'ring-2 ring-blue-500 dark:ring-blue-400'
                  : ''
              }`}
            >
              {plan.popular && (
                <div className="bg-blue-500 dark:bg-blue-600 text-white text-xs font-bold uppercase tracking-wider py-1 px-2 text-center">
                  Most Popular
                </div>
              )}

              <div className="p-6 flex flex-col flex-grow">
                <h3 className="text-xl font-bold">{plan.name}</h3>
                <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm">
                  {plan.description}
                </p>

                {/* Pricing Display */}
                <div className="mt-4 mb-6">
                  <div className="flex items-baseline">
                    <span className="text-3xl font-bold">
                      €{displayPrice}
                    </span>
                    <span className="text-gray-500 dark:text-gray-400 ml-1">
                      /workspace/{billingCycle === 'monthly' ? 'mo' : 'yr'}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                    {billingCycle === 'yearly'
                      ? 'Billed annually. Save 20%.'
                      : 'Billed monthly. Cancel anytime.'}
                  </div>
                </div>

                {/* Features */}
                <div className="space-y-4 mb-6 flex-grow">
                  <div className="space-y-2">
                    <h4 className="font-semibold text-sm uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      Features
                    </h4>
                    <div className="grid grid-cols-1 gap-2">
                      {plan.features.map((feature, index) => (
                        <div key={index} className="flex items-center">
                          <div className="w-4 h-4 mr-2 flex-shrink-0">
                            {feature.included ? (
                              <Check className="h-4 w-4 text-green-500" />
                            ) : (
                              <X className="h-4 w-4 text-gray-300 dark:text-gray-600" />
                            )}
                          </div>
                          <span
                            className={`text-sm ${
                              feature.included
                                ? ''
                                : 'text-gray-400 dark:text-gray-500'
                            }`}
                          >
                            {feature.name}
                            {feature.limit && (
                              <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">
                                ({feature.limit})
                              </span>
                            )}
                            {feature.tooltip && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="ml-1 text-xs text-gray-500 dark:text-gray-400 cursor-help">
                                    ℹ️
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  {feature.tooltip}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* CTA Button */}
                <Button
                  onClick={() => handleSelectPlan(plan)}
                  className={`w-full ${
                    plan.gradient
                      ? `bg-gradient-to-r ${plan.gradient} hover:opacity-90`
                      : ''
                  }`}
                  variant={plan.popular ? 'default' : 'outline'}
                  disabled={currentPlanId === plan.id}
                >
                  {currentPlanId === plan.id
                    ? 'Current Plan'
                    : `Start 14-Day Trial`}
                </Button>
              </div>
            </Card>
          );
        })}

        {/* Business / Custom */}
        <Card className="flex flex-col h-full overflow-hidden border-2 border-gray-200 dark:border-gray-700">
          <div className="p-6 flex flex-col flex-grow">
            <h3 className="text-xl font-bold">Business</h3>
            <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm">
              Advanced automation and higher limits for scaling teams.
            </p>
            <div className="mt-4 mb-6">
              <div className="flex items-baseline">
                <span className="text-3xl font-bold">Custom</span>
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                Dedicated onboarding, priority AI compute, and annual contracts.
              </div>
            </div>
            <div className="space-y-4 mb-6 flex-grow">
              <div className="space-y-2">
                <h4 className="font-semibold text-sm uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Typical additions
                </h4>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    'Higher AI & voice limits',
                    'Advanced copilot features',
                    'Priority AI compute',
                    'Dedicated onboarding'
                  ].map((feature) => (
                    <div key={feature} className="flex items-center">
                      <div className="w-4 h-4 mr-2 flex-shrink-0">
                        <Check className="h-4 w-4 text-green-500" />
                      </div>
                      <span className="text-sm">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => { window.location.href = '/contact'; }}
            >
              Contact sales
            </Button>
          </div>
        </Card>
      </div>

      <div className="mt-10 text-center text-sm text-gray-500 dark:text-gray-400">
        All paid plans include a 14-day free trial. Add a card when you go live.
        <br />
        Need a custom plan? <a href="/contact" className="text-blue-500 hover:underline">Contact us</a> for enterprise pricing.
      </div>
    </div>
  );
}

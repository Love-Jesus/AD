import React, { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  Subscription, 
  getPlanById,
  PlanId
} from '@/types/subscription';
import { 
  getCurrentSubscription, 
  getTrialDaysRemaining,
  getSubscriptionRenewalDate,
  willCancelAtPeriodEnd
} from '@/services/subscription';
import { useNavigate } from 'react-router-dom';
import { CalendarIcon, CreditCard, CheckCircle, Clock, Zap } from 'lucide-react';

interface SubscriptionDetailsProps {
  onUpgrade?: () => void;
}

export function SubscriptionDetails({ onUpgrade }: SubscriptionDetailsProps) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [trialDaysRemaining, setTrialDaysRemaining] = useState<number>(0);
  const [renewalDate, setRenewalDate] = useState<Date | null>(null);
  const [willCancel, setWillCancel] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [
          subscriptionData, 
          trialDays, 
          renewalDateValue,
          willCancelValue
        ] = await Promise.all([
          getCurrentSubscription(),
          getTrialDaysRemaining(),
          getSubscriptionRenewalDate(),
          willCancelAtPeriodEnd()
        ]);
        
        // Debug logging
        console.log('🔍 SubscriptionDetails Debug:', {
          subscriptionData,
          trialDays,
          renewalDateValue,
          willCancelValue
        });
        
        setSubscription(subscriptionData);
        setTrialDaysRemaining(trialDays);
        setRenewalDate(renewalDateValue);
        setWillCancel(willCancelValue);
      } catch (error) {
        console.error('Error fetching subscription data:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleUpgrade = () => {
    if (onUpgrade) {
      onUpgrade();
    } else {
      navigate('/pricing');
    }
  };

  const handleManagePayment = () => {
    navigate('/settings');
  };

  const handleCancelSubscription = () => {
    navigate('/account/cancel-subscription');
  };

  if (isLoading) {
    return (
      <Card className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-1/3"></div>
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
          <div className="h-24 bg-gray-200 dark:bg-gray-700 rounded"></div>
          <div className="h-10 bg-gray-200 dark:bg-gray-700 rounded w-1/4"></div>
        </div>
      </Card>
    );
  }

  const planId = subscription?.planId || null;
  const plan = planId ? getPlanById(planId as PlanId) : null;

  const isTrialing = subscription?.status === 'trialing';
  const isActive = subscription?.status === 'active' || isTrialing;
  const isFree = !planId;

  if (!plan && !isFree) {
    return (
      <Card className="p-6">
        <div className="text-center">
          <h3 className="text-lg font-semibold">Subscription Error</h3>
          <p className="text-gray-500 dark:text-gray-400 mt-2">
            Unable to load subscription details. Please try again later.
          </p>
          <Button onClick={() => window.location.reload()} className="mt-4">
            Refresh
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      {isTrialing ? (
        // Trial User View
        <div className="space-y-6">
          <div className="flex items-center justify-between p-6 border rounded-lg bg-gradient-to-r from-purple-50 to-blue-50 dark:from-purple-900/20 dark:to-blue-900/20">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <Zap className="h-5 w-5 text-purple-600" />
                <h3 className="font-semibold text-lg">14-Day {plan?.name || 'Trial'}</h3>
                <Badge variant="outline" className="text-purple-600 border-purple-600">
                  <Clock className="h-3 w-3 mr-1" />
                  Trial Active
                </Badge>
              </div>
              <p className="text-gray-600 dark:text-gray-400 mb-3">
                Full access to {plan?.name || 'your'} plan features during trial
              </p>
              
              {/* Trial Progress */}
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">
                    {trialDaysRemaining} days remaining
                  </span>
                  <span className="text-gray-500 dark:text-gray-400">
                    Expires {renewalDate ? renewalDate.toLocaleDateString() : 'Soon'}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2 dark:bg-gray-700">
                  <div 
                    className="bg-gradient-to-r from-purple-500 to-blue-500 h-2 rounded-full transition-all duration-300" 
                    style={{ width: `${Math.max(0, (trialDaysRemaining / 14) * 100)}%` }}
                  ></div>
                </div>
              </div>
            </div>
            <div className="ml-6">
              <Button 
                onClick={handleUpgrade}
                className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white px-6 py-2"
              >
                <Zap className="h-4 w-4 mr-2" />
                Buy Now
              </Button>
            </div>
          </div>
          
          {/* Trial Features */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 border rounded-lg text-center">
              <CheckCircle className="h-8 w-8 text-green-500 mx-auto mb-2" />
              <h4 className="font-medium">Unlimited Widgets</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">Create as many widgets as you need</p>
            </div>
            <div className="p-4 border rounded-lg text-center">
              <CheckCircle className="h-8 w-8 text-green-500 mx-auto mb-2" />
              <h4 className="font-medium">Advanced Analytics</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">Detailed insights and reporting</p>
            </div>
            <div className="p-4 border rounded-lg text-center">
              <CheckCircle className="h-8 w-8 text-green-500 mx-auto mb-2" />
              <h4 className="font-medium">Team Collaboration</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">Work together with your team</p>
            </div>
          </div>
        </div>
      ) : (
        // Active Subscriber or Free Plan View
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-semibold">{plan?.name || 'No active plan'}</h3>
              {willCancel && (
                <Badge variant="outline" className="text-red-600 border-red-600">
                  Canceling
                </Badge>
              )}
              {isActive && !willCancel && (
                <Badge variant="outline" className="text-green-600 border-green-600">
                  Active
                </Badge>
              )}
            </div>
            
            <p className="text-gray-500 dark:text-gray-400 mt-1">
              {plan?.description || 'Start a 14-day trial when you’re ready.'}
            </p>
            
            {/* Renewal information for active subscribers */}
            {isActive && !isTrialing && renewalDate && (
              <div className="mt-4 flex items-center text-gray-600 dark:text-gray-400">
                <CalendarIcon className="h-4 w-4 mr-2" />
                <span className="text-sm">
                  {willCancel 
                    ? `Your subscription will end on ${renewalDate.toLocaleDateString()}`
                    : `Next billing date: ${renewalDate.toLocaleDateString()}`
                  }
                </span>
              </div>
            )}
          </div>
          
          {/* Action buttons */}
          <div className="flex flex-col gap-2 min-w-[150px]">
            {isFree && (
              <Button onClick={handleUpgrade} className="w-full">
                Start Trial
              </Button>
            )}
            
            {!isFree && (
              <>
                {!willCancel && (
                  <Button 
                    onClick={handleCancelSubscription} 
                    variant="outline" 
                    className="w-full"
                  >
                    Cancel Plan
                  </Button>
                )}
                
                <Button 
                  onClick={handleManagePayment} 
                  variant="outline" 
                  className="w-full"
                >
                  <CreditCard className="h-4 w-4 mr-2" />
                  Billing
                </Button>
                
                <Button 
                  onClick={handleUpgrade} 
                  variant="outline" 
                  className="w-full"
                >
                  Change Plan
                </Button>
              </>
            )}
          </div>
        </div>
      )}
      
      {/* Features list - only show for non-trial users */}
      {!isTrialing && plan && (
        <div className="mt-8 border-t pt-6">
          <h4 className="text-sm font-medium mb-4">Plan Features</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {plan.features
              .filter(feature => feature.included)
              .map((feature, index) => (
                <div key={index} className="flex items-center">
                  <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                  <span className="text-sm">
                    {feature.name}
                    {feature.limit && (
                      <span className="text-gray-500 dark:text-gray-400 ml-1">
                        ({feature.limit})
                      </span>
                    )}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </Card>
  );
}

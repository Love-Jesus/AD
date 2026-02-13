import React, { useState, useEffect } from 'react';
import { Clock, CreditCard, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';

interface TrialCountdownProps {
  trialEnd: number | null;
  planName?: string;
  onUpgrade?: () => void;
  className?: string;
}

export function TrialCountdown({ 
  trialEnd, 
  planName = 'Team Support', 
  onUpgrade,
  className = '' 
}: TrialCountdownProps) {
  const [daysLeft, setDaysLeft] = useState<number>(0);
  const [hoursLeft, setHoursLeft] = useState<number>(0);
  const navigate = useNavigate();

  useEffect(() => {
    if (!trialEnd) return;

    const updateCountdown = () => {
      const now = Math.floor(Date.now() / 1000);
      const timeLeft = trialEnd - now;
      
      if (timeLeft <= 0) {
        setDaysLeft(0);
        setHoursLeft(0);
        return;
      }

      const days = Math.floor(timeLeft / (24 * 60 * 60));
      const hours = Math.floor((timeLeft % (24 * 60 * 60)) / (60 * 60));
      
      setDaysLeft(days);
      setHoursLeft(hours);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 60000); // Update every minute

    return () => clearInterval(interval);
  }, [trialEnd]);

  if (!trialEnd) return null;

  const isExpiringSoon = daysLeft <= 3;
  const hasExpired = daysLeft <= 0 && hoursLeft <= 0;

  const handleUpgrade = () => {
    if (onUpgrade) {
      onUpgrade();
    } else {
      navigate('/pricing');
    }
  };

  if (hasExpired) {
    return (
      <Card className={`p-4 border-red-200 bg-red-50 dark:bg-red-950 dark:border-red-800 ${className}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-red-100 dark:bg-red-900 rounded-full">
              <Clock className="h-5 w-5 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h3 className="font-semibold text-red-900 dark:text-red-100">
                Trial Expired
              </h3>
              <p className="text-sm text-red-700 dark:text-red-300">
                Your {planName} trial has ended. Upgrade to continue using all features.
              </p>
            </div>
          </div>
          <Button onClick={handleUpgrade} className="bg-red-600 hover:bg-red-700">
            <CreditCard className="h-4 w-4 mr-2" />
            Upgrade Now
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className={`p-4 ${isExpiringSoon 
      ? 'border-amber-200 bg-amber-50 dark:bg-amber-950 dark:border-amber-800' 
      : 'border-blue-200 bg-blue-50 dark:bg-blue-950 dark:border-blue-800'
    } ${className}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className={`p-2 rounded-full ${isExpiringSoon 
            ? 'bg-amber-100 dark:bg-amber-900' 
            : 'bg-blue-100 dark:bg-blue-900'
          }`}>
            <Zap className={`h-5 w-5 ${isExpiringSoon 
              ? 'text-amber-600 dark:text-amber-400' 
              : 'text-blue-600 dark:text-blue-400'
            }`} />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className={`font-semibold ${isExpiringSoon 
                ? 'text-amber-900 dark:text-amber-100' 
                : 'text-blue-900 dark:text-blue-100'
              }`}>
                {planName} Trial
              </h3>
              <Badge variant={isExpiringSoon ? 'destructive' : 'secondary'}>
                {daysLeft > 0 
                  ? `${daysLeft} day${daysLeft !== 1 ? 's' : ''} left`
                  : `${hoursLeft} hour${hoursLeft !== 1 ? 's' : ''} left`
                }
              </Badge>
            </div>
            <p className={`text-sm ${isExpiringSoon 
              ? 'text-amber-700 dark:text-amber-300' 
              : 'text-blue-700 dark:text-blue-300'
            }`}>
              {isExpiringSoon 
                ? 'Your trial is ending soon! Upgrade to keep all features.'
                : 'Enjoying your trial? Upgrade anytime to continue after it ends.'
              }
            </p>
          </div>
        </div>
        <Button 
          onClick={handleUpgrade}
          variant={isExpiringSoon ? 'default' : 'outline'}
          className={isExpiringSoon ? 'bg-amber-600 hover:bg-amber-700' : ''}
        >
          <CreditCard className="h-4 w-4 mr-2" />
          {isExpiringSoon ? 'Upgrade Now' : 'View Plans'}
        </Button>
      </div>
    </Card>
  );
}

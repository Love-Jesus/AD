import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';

interface TrialCountdownProps {
  trialEnd: number | null;
  planName?: string;
  onUpgrade?: () => void;
  className?: string;
}

export function TrialCountdown({ 
  trialEnd, 
  planName = 'Core', 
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
  const timeLeftLabel = daysLeft > 0
    ? `${daysLeft} day${daysLeft !== 1 ? 's' : ''}`
    : `${hoursLeft} hour${hoursLeft !== 1 ? 's' : ''}`;

  const handleUpgrade = () => {
    if (onUpgrade) {
      onUpgrade();
    } else {
      navigate('/pricing');
    }
  };

  if (hasExpired) {
    return (
      <div className={`trial-countdown-banner flex items-center justify-between gap-4 rounded-2xl border border-[var(--agent-inbox-divider)] bg-[var(--agent-panel-bg)] px-6 py-3 ${className}`}>
        <p className="text-sm font-medium text-foreground">
          Your {planName} trial has ended. Upgrade to continue without interruption.
        </p>
        <Button
          onClick={handleUpgrade}
          className="h-9 rounded-full !border !border-[var(--trial-cta-border)] !bg-none !bg-[var(--trial-cta-bg)] px-5 text-sm font-semibold !text-[var(--trial-cta-text)] !shadow-none !ring-0 transition-opacity hover:opacity-95"
        >
          Upgrade
        </Button>
      </div>
    );
  }

  return (
    <div className={`trial-countdown-banner flex items-center justify-between gap-4 rounded-2xl border border-[var(--agent-inbox-divider)] bg-[var(--agent-panel-bg)] px-6 py-3 ${className}`}>
      <p className="truncate text-sm font-medium text-foreground">
        {isExpiringSoon
          ? `Your ${planName} trial ends in ${timeLeftLabel}.`
          : `You have ${timeLeftLabel} left in your ${planName} trial.`}
      </p>
      <Button
        onClick={handleUpgrade}
        className="h-9 rounded-full !border !border-[var(--trial-cta-border)] !bg-none !bg-[var(--trial-cta-bg)] px-5 text-sm font-semibold !text-[var(--trial-cta-text)] !shadow-none !ring-0 transition-opacity hover:opacity-95"
      >
        Upgrade
      </Button>
    </div>
  );
}

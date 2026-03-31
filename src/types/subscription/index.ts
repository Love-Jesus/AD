import { normalizePlanId } from '@/lib/plan-normalization';

// Subscription plan types
export type PlanId = 'core' | 'autonomous' | 'agency';

// Subscription status types
export type SubscriptionStatus = 
  | 'trialing'
  | 'active'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'past_due'
  | 'unpaid'
  | 'paused';

// Subscription data interface
export interface Subscription {
  id: string;
  customerId: string;
  status: SubscriptionStatus;
  planId: PlanId;
  currentPeriodStart: number;
  currentPeriodEnd: number;
  cancelAtPeriodEnd: boolean;
  trialEnd: number | null;
  createdAt: number;
}

// Team subscription interface for workspace billing
export interface TeamSubscription {
  teamId: string;
  subscriptionId: string;
  planId: PlanId;
  isYearly: boolean;
  status: SubscriptionStatus;
  currentPeriodStart: number;
  currentPeriodEnd: number;
  trialEnd: number | null;
  updatedAt: Date;
}

export interface UserCredits {
  prospectingCredits: {
    total: number;
    used: number;
  };
  leadCredits: {
    total: number;
    used: number;
  };
  widgetCredits: {
    total: number;
    used: number;
  };
  updatedAt?: number | Date;
}

// Plan feature interface
export interface PlanFeature {
  name: string;
  included: boolean;
  limit?: number | string;
  tooltip?: string;
}

// Plan interface for display
export interface Plan {
  id: PlanId;
  name: string;
  description: string;
  priceMonthly: number; // Workspace price per month
  priceYearly: number; // Workspace price per year
  priceIdMonthly: string; // Stripe price ID for monthly billing
  priceIdYearly: string; // Stripe price ID for yearly billing
  features: PlanFeature[];
  popular?: boolean;
  color?: string;
  gradient?: string;
}

// Predefined plans with your actual Stripe pricing - Workspace model
export const PLANS: Plan[] = [
  {
    id: 'core',
    name: 'Core',
    description: 'Base workspace plan with manual support workflows. No autonomous AI resolutions included.',
    priceMonthly: 49,
    priceYearly: 468,
    priceIdMonthly: 'price_1SwmW4EBIUk1LmiVIlQPRYRd',
    priceIdYearly: 'price_1SwmW4EBIUk1LmiVFgdQcFW5',
    features: [
      { name: 'Unlimited agents', included: true },
      { name: 'Secure, customizable website chat widget', included: true },
      { name: 'Shared inbox for customer conversations', included: true },
      { name: 'Team collaboration (mentions, internal notes)', included: true },
      { name: 'Conversation history & customer context', included: true },
      { name: 'Saved replies & macros', included: true },
      { name: 'CSAT collection', included: true },
      { name: 'Agent performance & ticket trend reports', included: true },
      { name: 'Integrations: Slack, Gmail, Google Calendar, HubSpot', included: true },
      { name: '24/7 email support', included: true },
      { name: 'Predictable pricing (no per-seat fees)', included: true }
    ],
    color: '#0f172a',
    gradient: 'from-slate-800 to-slate-900'
  },
  {
    id: 'autonomous',
    name: 'Autonomous',
    description: 'Runs itself with autonomous AI resolutions built in.',
    priceMonthly: 79,
    priceYearly: 756,
    priceIdMonthly: 'price_1SwmZoEBIUk1LmiVgqj30UTb',
    priceIdYearly: 'price_1SwmZoEBIUk1LmiVzghekL5I',
    features: [
      { name: 'Everything in Core', included: true },
      { name: 'Autonomous AI resolutions', included: true },
      { name: '500 AI resolutions included each billing period', included: true },
      { name: 'Customizable AI persona & tone', included: true },
      { name: 'Knowledge Builder (train AI on your content)', included: true },
      { name: 'Skill-based routing', included: true },
      { name: 'Generative search across conversations & knowledge', included: true },
      { name: 'Voice AI (customers can switch from chat to voice)', included: true },
      { name: 'Copilot (included, capped)', included: true },
      { name: 'AI-drafted replies, summaries, tone suggestions', included: true },
      { name: '€0.49 per additional AI resolution after 500', included: true },
      { name: 'Usage tracked by Stripe billing period', included: true }
    ],
    popular: true,
    color: '#0f766e',
    gradient: 'from-teal-500 to-emerald-500'
  }
];

const AGENCY_FALLBACK_PLAN: Plan = {
  id: 'agency',
  name: 'Agency',
  description: 'Agency plan with autonomous AI resolutions included.',
  priceMonthly: 0,
  priceYearly: 0,
  priceIdMonthly: '',
  priceIdYearly: '',
  features: [
    { name: 'Everything in Autonomous', included: true },
    { name: '500 AI resolutions included each billing period', included: true },
    { name: '€0.49 per additional AI resolution after 500', included: true }
  ]
};

// Get plan by ID
export function getPlanById(planId?: string | null): Plan | undefined {
  const normalized = normalizePlanId(planId);
  if (!normalized) return undefined;
  if (normalized === 'agency') return AGENCY_FALLBACK_PLAN;
  return PLANS.find(plan => plan.id === normalized);
}

// Get plan by Stripe price ID (monthly or yearly)
export function getPlanByPriceId(priceId: string): Plan | undefined {
  return PLANS.find(plan => plan.priceIdMonthly === priceId || plan.priceIdYearly === priceId);
}

// Helper function to get the correct price ID based on billing cycle
export function getPriceId(planId: PlanId, isYearly: boolean = false): string | undefined {
  const plan = getPlanById(planId);
  if (!plan) return undefined;
  const priceId = isYearly ? plan.priceIdYearly : plan.priceIdMonthly;
  return priceId || undefined;
}

// Helper function to calculate total price for workspace billing
export function calculatePlanPrice(planId: PlanId, isYearly: boolean = false): number {
  const plan = getPlanById(planId);
  if (!plan) return 0;
  return isYearly ? plan.priceYearly : plan.priceMonthly;
}

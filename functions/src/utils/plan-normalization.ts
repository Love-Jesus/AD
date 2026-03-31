export type CanonicalPlanType = 'core' | 'autonomous' | 'agency';

const LEGACY_PLAN_ALIASES: Record<string, CanonicalPlanType> = {
  core: 'core',
  team_support: 'core',
  'team-support': 'core',
  human: 'core',
  autonomous: 'autonomous',
  assist_automate: 'autonomous',
  'assist-automate': 'autonomous',
  agency: 'agency'
};

export const normalizePlanType = (value?: string | null): CanonicalPlanType | null => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  return LEGACY_PLAN_ALIASES[normalized] || null;
};

export const hasAiIncludedPlan = (value?: string | null): boolean => {
  const plan = normalizePlanType(value);
  return plan === 'autonomous' || plan === 'agency';
};

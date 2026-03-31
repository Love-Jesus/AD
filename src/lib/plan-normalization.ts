export type CanonicalPlanId = 'core' | 'autonomous' | 'agency';

const LEGACY_PLAN_ALIASES: Record<string, CanonicalPlanId> = {
  core: 'core',
  team_support: 'core',
  'team-support': 'core',
  human: 'core',
  autonomous: 'autonomous',
  assist_automate: 'autonomous',
  'assist-automate': 'autonomous',
  agency: 'agency'
};

export const normalizePlanId = (value?: string | null): CanonicalPlanId | null => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  return LEGACY_PLAN_ALIASES[normalized] || null;
};

export const hasAiIncludedPlan = (value?: string | null): boolean => {
  const planId = normalizePlanId(value);
  return planId === 'autonomous' || planId === 'agency';
};

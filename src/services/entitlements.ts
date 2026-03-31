import { hasAiIncludedPlan, normalizePlanId } from "@/lib/plan-normalization";

type TeamEntitlementInput = {
  planType?: string | null;
  subscriptionStatus?: string | null;
};

const isBillingBlocked = (status?: string | null) =>
  status === "past_due" || status === "unpaid";

/**
 * planType is the intended paid plan, not the entitlement source of truth.
 * Entitlement for AI = trialing OR intended plan is Autonomous.
 */
export const getAIEntitlement = (team?: TeamEntitlementInput | null) => {
  const intendedPlan = normalizePlanId(team?.planType ?? null);
  const subscriptionStatus = team?.subscriptionStatus ?? null;
  const isTrialing = subscriptionStatus === "trialing";
  const isActive = subscriptionStatus === "active";
  const billingBlocked = isBillingBlocked(subscriptionStatus);
  const hasPaidAIPlan = hasAiIncludedPlan(intendedPlan);
  const canUseAI = !billingBlocked && (isTrialing || (hasPaidAIPlan && isActive));

  return {
    intendedPlan,
    subscriptionStatus,
    isTrialing,
    isActive,
    billingBlocked,
    hasPaidAIPlan,
    canUseAI
  };
};

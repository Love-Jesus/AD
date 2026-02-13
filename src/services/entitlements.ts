type TeamEntitlementInput = {
  planType?: string | null;
  subscriptionStatus?: string | null;
};

const isBillingBlocked = (status?: string | null) =>
  status === "past_due" || status === "unpaid";

/**
 * planType is the intended paid plan, not the entitlement source of truth.
 * Entitlement for AI = trialing OR intended plan is Assist + Automate.
 */
export const getAIEntitlement = (team?: TeamEntitlementInput | null) => {
  const intendedPlan = team?.planType ?? null;
  const subscriptionStatus = team?.subscriptionStatus ?? null;
  const isTrialing = subscriptionStatus === "trialing";
  const isActive = subscriptionStatus === "active";
  const billingBlocked = isBillingBlocked(subscriptionStatus);
  const hasPaidAIPlan = intendedPlan === "assist_automate" || intendedPlan === "ai_manual";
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

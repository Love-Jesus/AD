# Trial and Billing Flow (v1.4)

This document is the source of truth for Adealo pricing, Stripe setup, metered AI overage, and billing test coverage.

## Product and plans
- Billing is per workspace (`team`), not per seat.
- Public plan types:
  - `core` = base plan (no autonomous AI resolutions included)
  - `autonomous` = AI plan (500 included AI resolutions per billing period)
  - `agency` = AI plan in v1 with same overage policy as `autonomous`
- Overage policy for `autonomous` and `agency`:
  - First 500 AI resolutions in Stripe period are included
  - Above 500 is billed at `€0.49` per AI resolution

## Stripe model (meter-based only)
- Fixed recurring subscription item for plan price (`core`/`autonomous`/`agency`)
- Metered recurring subscription item for AI overage price (`STRIPE_PRICE_AI_RESOLUTION_METERED`)
- Meter event name: `ai_resolution`
- Stripe API in code defaults to `2025-02-24.acacia`
- We use `billing.meterEvents.create` (not legacy `usage_records`)

Relevant code:
- `functions/src/services/stripe/stripe.ts`
- `functions/src/services/stripe/functions.ts`
- `functions/src/services/stripe/webhooks.ts`
- `functions/src/ai-resolution-metering.ts`

## Resolution counting contract
An AI resolution is counted only when the conversation is fully resolved by AI without human intervention/escalation.

Guard rails in code:
- Transition must be an applied `resolve` from AI-owned state
- Reject if handover/human-follow-up/agent intervention exists

Entry point:
- `recordAiResolutionUsageFromTransitionAudit` in `functions/src/ai-resolution-metering.ts`

## Firestore data model

### teams
Billing-critical fields:
- `planType` (`core | autonomous | agency`)
- `subscriptionId`
- `subscriptionStatus`
- `subscriptionItemId`
- `aiUsageSubscriptionItemId`
- `stripeCustomerId`
- `currentPeriodStart`
- `currentPeriodEnd`
- `includedResolutions`
- `trialEnd`
- `trialStatus`

### subscriptions
Billing-critical fields:
- `id`
- `teamId`
- `userId`
- `customerId`
- `status`
- `planId`
- `planType`
- `subscriptionItemId`
- `aiUsageSubscriptionItemId`
- `currentPeriodStart`
- `currentPeriodEnd`
- `includedResolutions`

### aiResolutionUsageEvents
Collection: `aiResolutionUsageEvents`

Lifecycle statuses:
- `pending`
- `reported`
- `failed_retryable`
- `failed_terminal`

Important fields:
- `idempotencyKey` (`teamId:conversationId:resolutionEventId`)
- `teamId`, `conversationId`, `resolutionEventId`
- `usageCounted`, `billableQuantity`, `usagePeriodId`
- `reportAttempts`, `reportedQuantity`, `reportSkipReason`
- Event-time eligibility snapshot:
  - `billingEligibleAtEvent`
  - `billingEligibilityReasonAtEvent`
  - `subscriptionStatusAtEvent`
  - `trialingAtEvent`
  - `subscriptionIdAtEvent`
  - `stripeCustomerIdAtEvent`
  - `stripeSubscriptionItemIdAtEvent`
  - `planTypeAtEvent`
  - `includedResolutionsAtEvent`
  - `periodStartAtEvent`, `periodEndAtEvent`

### teamAiUsagePeriods
Collection: `teamAiUsagePeriods`

Document ID:
- `${teamId}_${periodStart}_${periodEnd}`

Fields:
- `teamId`
- `subscriptionId`
- `planType`
- `periodStart`, `periodEnd`
- `totalResolutions`
- `includedResolutions`
- `billableResolutions`
- `reportedBillableResolutions`
- `alert80SentAt`, `alert100SentAt`

## Billing math and idempotency
- `currentBillable = max(totalResolutions - includedResolutions, 0)`
- `newBillable = currentBillable - reportedBillableResolutions`
- Worker reports `quantityToReport = min(event.billableQuantity, newBillable)`
- Stripe meter event identifier per logical event:
  - `ai_resolution_usage_${eventDocId}`

Why no double billing:
- Resolution event creation is transactionally idempotent (same event key -> same doc)
- Period counters are updated in Firestore transactions
- Reporting applies delta (`reportedBillableResolutions`) and caps each attempt
- Duplicate Stripe meter event identifier is treated as already accepted and finalized idempotently

## Trial leakage prevention (launch blocker fix)
- Each resolution event stores event-time billing eligibility snapshot.
- Hard rule: if `billingEligibleAtEvent !== true`, event is finalized non-billable and never sent to Stripe.
- Retry workers do not recompute old events from current active state.

This prevents trial-generated events from becoming billable after activation.

## Plan transitions

### core -> autonomous / agency
- Webhook and update flows attach metered item (`aiUsageSubscriptionItemId`)
- Team/subscription docs update period bounds + `includedResolutions = 500`
- New qualifying resolutions count toward included 500 then overage

### autonomous / agency -> core
- Metered item removed from subscription
- `aiUsageSubscriptionItemId` cleared in team/subscription state
- `includedResolutions` becomes `0`
- New events on core become non-billable

### autonomous monthly -> autonomous yearly
- Plan item is replaced by new interval price
- Metered item is resolved by price ID and retained/replaced safely
- Team/subscription period bounds refresh from Stripe period values

### trialing autonomous -> active autonomous
- Trial events remain non-billable because of `billingEligibleAtEvent` snapshot
- Only events created as paid/non-trial eligible can be reported

## Alerts (80% and 100%)
- Scheduled function checks usage thresholds per period:
  - `sendAiUsageThresholdAlerts` (every 30 minutes)
- Recipients:
  - workspace owner + active admins
- Channels:
  - in-app notification (doc-id dedupe key)
  - email template `usage-threshold`
- Threshold semantics:
  - 80%: warning
  - 100%: included quota exhausted, overage active

## Required secrets and env

Mandatory:
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PUBLISHABLE_KEY`
- `STRIPE_PRICE_CORE`
- `STRIPE_PRICE_AUTONOMOUS`
- `STRIPE_PRICE_AI_RESOLUTION_METERED`

Optional (only if used):
- `STRIPE_PRICE_AGENCY`
- `STRIPE_PRICE_AGENCY_YEARLY`
- `STRIPE_API_VERSION` (code has default)
- `RESEND_API_KEY` (emails)

## Functions to deploy for billing
- `createSubscription`
- `createTrialSubscription`
- `updateSubscription`
- `cancelSubscription`
- `getPaymentMethods`
- `createSetupIntent`
- `stripeWebhookHttp`
- `recordAiResolutionUsageFromTransitionAudit`
- `processAiResolutionUsageReporting`
- `sendAiUsageThresholdAlerts`
- `trialLifecycleEmailSweep`

Example deploy:
```bash
firebase deploy --only "functions:createSubscription,functions:createTrialSubscription,functions:updateSubscription,functions:cancelSubscription,functions:getPaymentMethods,functions:createSetupIntent,functions:stripeWebhookHttp,functions:recordAiResolutionUsageFromTransitionAudit,functions:processAiResolutionUsageReporting,functions:sendAiUsageThresholdAlerts,functions:trialLifecycleEmailSweep"
```

## Testing suite

### Compile check
```bash
npm --prefix functions run build
```

### Staging billing flow
```bash
cd testing
node run.mjs --staging --only=billingFlows --cleanup --verbose --report=reports/billing-check.json
```

### Full certifier
```bash
cd testing
npm run run:full
```

### Billing prerequisites for test mode
- `ALLOW_BILLING=1`
- `BILLING_MODE=test`
- `BILLING_TEST_TOKEN=<value>`
- Stripe test env configured in staging

## Operational notes
- Stripe is invoice engine.
- Firestore is usage source of truth.
- If Stripe reporting fails, events stay retryable and are retried by scheduler.
- Audit path for invoice quantity:
  - Stripe invoice meter quantity
  - `teamAiUsagePeriods.reportedBillableResolutions`
  - linked `aiResolutionUsageEvents` for period/team

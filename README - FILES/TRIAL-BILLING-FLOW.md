# Trial and Billing Flow (Workspace Pricing)

This document describes the current trial and billing system for Adealo, including data flow, triggers, and UI behavior.

## Summary
- Pricing is per workspace (not per seat).
- Plans:
  - Team Support (manual)
  - Assist + Automate (AI)
- A trial starts when an admin attempts a live action (replying to a customer or activating AI live) and adds a card.
- Only workspace admins/owners can manage billing.
- AI features are controlled by `teams.planType` and are disabled if billing is past-due/unpaid.

## Key Concepts
- **Workspace-based subscription**: One subscription per team.
- **Trial gate**: Triggered after the first conversation. The gate appears in the agent dashboard, where the admin selects a plan and proceeds to checkout.
- **AI access**:
  - Enabled if `teams.planType === "assist_automate"`.
  - Disabled if `subscriptionStatus` is `past_due` or `unpaid`.
- **Usage**:
  - AI Agent: tracked as AI resolutions.
  - Copilot: tracked as token usage (informational, not a hard limit).

## Data Model (Firestore)

### teams
Key fields used by billing/trial flow:
- `subscriptionId`
- `subscriptionStatus` (trialing, active, past_due, unpaid, canceled, etc)
- `subscriptionItemId`
- `trialEnd`
- `trialGateTriggeredAt`
- `firstConversationAt`
- `trialStatus`
- `planType` (team_support | assist_automate)
- `isYearlyBilling`
- `stripeCustomerId`

### subscriptions
- `id`
- `teamId`
- `userId`
- `status`
- `planId`
- `priceId`
- `subscriptionItemId`
- `currentPeriodStart`
- `currentPeriodEnd`
- `trialEnd`

### teamUsage
Document ID: `${teamId}_${YYYY-MM}`
- `aiResolutions` (count)
- `copilotTokens` (count)
- `periodStart`, `periodEnd`

## Trial Flow

### 1) Live action triggers the gate
Trigger:
- Agent attempts to send a live reply in the inbox, or an admin tries to activate AI live.
- If the team has no active/trial subscription, the system sets:
  - `teams.firstConversationAt`
  - `teams.trialGateTriggeredAt`

Code:
- `functions/src/adealo-assistant.ts`

### 2) Gate shown to admins only
UI:
- `src/pages/AgentDashboardPage.tsx` (reply gate)
- `src/pages/WidgetsPage.tsx` (AI live gate)
Behavior:
- If `trialGateTriggeredAt` exists and there is no active/trial subscription, a modal appears.
- Only admins/owners can start trial (non-admins see a banner).

### 3) Checkout starts trial
Flow:
- Gate -> `/checkout` with plan + billing cycle
- `createSubscription` creates a Stripe subscription with 14-day trial and card on file
- Team is updated with `planType`, `trialEnd`, etc.

## Billing Rules

### Admin-only billing
All billing actions are restricted to admins/owners:
- `createSubscription`
- `createTrialSubscription`
- `updateSubscription`
- `cancelSubscription`
- payment methods
- invoices

Server-side enforcement:
- `functions/src/services/stripe/billing-auth.ts`

Client-side guard:
- `src/pages/CheckoutPage.tsx`

### One subscription per team
If a workspace already has an active/trialing/past_due/unpaid subscription, creating another is blocked.

## Webhooks and Sync
Stripe webhooks update Firestore and the team record:
- `customer.subscription.created/updated/deleted`
- `invoice.payment_succeeded`
- `invoice.payment_failed`

Code:
- `functions/src/services/stripe/webhooks.ts`

## AI Feature Gating

AI is enabled when:
- `teams.planType === "assist_automate"`

AI is disabled when:
- `teams.subscriptionStatus` is `past_due` or `unpaid`

Places enforced:
- AI agent responses: `functions/src/adealo-assistant.ts`
- Widget config: `functions/src/widget-config.ts`
- Copilot: `functions/src/copilotAssistant.ts`
- UI screens: Agent builder, Knowledge base, Analytics, Customer panel

## Usage Tracking

### AI Agent
- Incremented on each AI response.
- Code: `functions/src/adealo-assistant.ts` -> `incrementTeamUsage`.

### Copilot
- Token usage measured via OpenAI response usage.
- Code: `functions/src/copilotAssistant.ts` -> `incrementTeamUsage`.

UI:
- `src/components/settings/credit-usage-view.tsx` (labeled as Usage).

## UI Locations

### Billing & Subscription
- Settings -> Billing
- `src/components/settings/billing-settings.tsx`

### Plan Overview
- Settings -> Plan overview
- `src/components/subscription/subscription-details.tsx`

### Trial Gate
- Agent dashboard modal
- `src/pages/AgentDashboardPage.tsx`

### AI Configuration
- Agents -> Create/Edit Agent
- `src/pages/AgentsPage.tsx`, `src/pages/AgentBuilderPage.tsx`

### Knowledge Base
- Settings -> Knowledge base (only shows when AI access is enabled)
- `src/components/settings/knowledge-base-settings.tsx`

## Edge Cases to Watch
- User is not admin/owner -> cannot start trial or manage billing.
- `subscriptionStatus` becomes `past_due` -> AI features disabled.
- `subscriptionStatus` becomes `canceled` -> AI features disabled.

## Recommended Checks
- Verify Stripe price IDs match plan types in `functions/src/services/stripe/functions.ts`.
- Confirm webhook secret and Stripe keys in `functions/.env`.

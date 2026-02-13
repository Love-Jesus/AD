# Widget Routing + AI Gating (Source of Truth)

This document defines how widget routing, AI enablement, and test/live gating work end‑to‑end. It reflects the current implementation across the widget runtime, Firebase Functions, and RTDB session flags.

## Source of Truth

- **Primary**: `widgets/{widgetId}.routing`
- **Server-normalized**: `runtime.ai` in `getWidgetConfigHttp` / `getWidgetConfig`
- **Runtime enforcement**: `chat-widget/src/modules/utils.js` + `chat-widget/src/modules/chat.js`

## Dashboard Surfaces

- **Widget Builder** (`/create-widget`) handles connect, style, behavior, and install.
- **Routing & Coverage** (`/widget/:widgetId/coverage`) is the single UI for routing, AI state, handoff, disclosure, availability, and offline behavior.

## Routing Shape (Firestore)

`widgets/{widgetId}.routing`

- `firstResponder`: `human | ai | hybrid`
- `aiState`: `off | test | live`
- `agentId`: string | null
- `talkToHumanEnabled`: boolean
- `handoffPolicy`: `{ onRequest, onLowConfidence, onNoAnswer, onSensitiveTopic }`
- `availability`: `{ timezone, schedule[], awayBehavior }`
- `offlineBehavior`: `{ mode, contactFormFields, autoReplyMessage }`
- `endUserDisclosure`: `{ showAIBadge, aiIntroMessage, expectationsText }`
- `rollout`: `{ testModeAudience, liveAudience, allowedDomains[] }`
- `lastAIPreviewAt`: timestamp | null

Defaults are normalized to **Human + AI off** if missing.

## Server-Side Gating (Functions)

`functions/src/widget-config.ts` computes `runtime.ai.enabled` and blocks AI if any gate fails.

**Server gates** (must pass):
- Plan allows AI (`planType === assist_automate`) and billing not blocked.
- `firstResponder` is `ai`/`hybrid` and `aiState !== off`.
- `talkToHumanEnabled === true`.
- Disclosure badge is enabled (`endUserDisclosure.showAIBadge !== false`).
- Handoff fallback exists (`onNoAnswer || onLowConfidence || onRequest`).

If gates fail, `runtime.ai.enabled` is **false** even if routing says otherwise.

## Client-Side Enforcement (Widget Runtime)

Runtime gating happens in `chat-widget/src/modules/utils.js` with `resolveAIActivation`.

**Client gates** (must pass):
- `runtime.ai.enabled === true`.
- `aiState !== off`.
- **Test audience** passes when `aiState === test`.
- **Allowed domains** allow the current origin.
- **Hybrid availability** rules allow AI when humans are away.

If any client gate fails, AI behaves as **off** for the session.

## Test Mode Audience

Test mode is only active when one of the following is true:
- Dashboard preview / `ADEALO_PREVIEW`.
- Query param: `?ai_test=1` or configured `testModeAudience`.

## Hybrid Behavior

When `firstResponder === hybrid`:
- **Within availability window** → human flow.
- **Outside availability** → AI only if `awayBehavior === allowAI` (or offlineBehavior mode `aiIfEnabled`).
- Otherwise → contact form / offline behavior.

## RTDB Session Flags

Widget writes these flags on session creation:

`widget_sessions/{widgetId}/{sessionId}`
- `mode`: `preview | live`
- `aiTest`: boolean
- `testMode`: boolean
- `allowAI`: boolean

**After handoff request** (Talk to human):
- `aiDisabled = true`
- `handoffRequestedAt = timestamp`
- `allowAI = false`

`functions/src/adealo-assistant.ts` skips AI if any of:
- `aiDisabled === true`
- `handoffRequestedAt` exists
- AI routing/test/hybrid gates fail

## Talk to Human (Operational)

When a visitor requests a human:
- Widget sends the handoff message.
- RTDB session is updated to:
  - `status = agent_requested`
  - `agentRequestedAt = timestamp`
  - `aiDisabled = true`
  - `allowAI = false`
  - `handoffRequestedAt = timestamp`

This guarantees AI stops responding immediately.

## Where the Logic Lives

- Widget routing + runtime merge: `chat-widget/src/modules/config.js`
- Runtime gating: `chat-widget/src/modules/utils.js` (`resolveAIActivation`)
- Chat behavior: `chat-widget/src/modules/chat.js`
- Session flags: `chat-widget/src/lib/firebase.js`
- Server gating: `functions/src/widget-config.ts`
- AI enforcement: `functions/src/adealo-assistant.ts`

## Related Docs

- `WIDGET-SYSTEM-README.md`
- `AGENT-HANDOVER-GUIDE.md`
- `AI-AGENTS-SYSTEM.md`

# Adealo Widget System (Current)

This document describes how the embedded chat widget actually works today, based on the current code in `chat-widget/` and Firebase Functions.

## Overview

The widget is a vanilla JS application (built with Vite) that runs in a Shadow DOM. It pulls a widget configuration from Firebase, initializes Firebase Auth/RTDB, and drives a human-first or AI-assisted support flow. The widget is the public-facing client that visitors interact with on customer websites.

Key characteristics:
- **Single embed script**: `https://adealo.com/dist/widget.js` (built from `chat-widget/src`).
- **Shadow DOM**: styles are isolated from the host site.
- **Firebase-backed**: anonymous auth + RTDB sessions and messages.
- **AI integration**: user messages in RTDB trigger the AI service via Cloud Functions *only when routing allows it*.
- **Human handover**: status changes route to agents, with queue/fallback support.
- **Voice**: optional OpenAI Realtime voice via WebRTC and control WebSocket.

## Source of Truth (Code)

- Widget entry: `chat-widget/src/index.js`
- Chat logic: `chat-widget/src/modules/chat.js`
- Config loading: `chat-widget/src/modules/config.js`
- Firebase client: `chat-widget/src/lib/firebase.js`
- Utility and sanitization: `chat-widget/src/modules/utils.js`

## Build and Hosting

- Source: `chat-widget/src/*`
- Build output: `chat-widget/dist/widget.js`
- Hosted script is served from `https://adealo.com/dist/widget.js` (Firebase Hosting).
- The legacy `widget-embed` function is removed; use the hosted script + `getWidgetConfigHttp`.

## Routing + AI States (Source of Truth)

Widget behavior is controlled by `widgets/{widgetId}.routing` (not `chatConfig.useAI`).
Routing is configured in the dashboard at `/widget/:widgetId/coverage`.

Core fields:
- `firstResponder`: `human | ai | hybrid`
- `aiState`: `off | test | live`
- `agentId`: bound agent to use when AI is enabled
- `talkToHumanEnabled`, `handoffPolicy`, `availability`, `offlineBehavior`, `endUserDisclosure`, `rollout`

Rules:
- **AI is only enabled** when `firstResponder` is `ai`/`hybrid` **and** `aiState` is `test`/`live`.
- **Server-side gates** must pass: `talkToHumanEnabled`, disclosure badge, and fallback policy.
- **Client-side gates** must pass: test audience, allowed domains, and hybrid availability rules.
- If routing is missing or incomplete, Functions normalize to **Human + AI off**.

## Initialization Flow

1. Widget loads and resolves `widgetId` (via `window.ADEALO_WIDGET_ID`, script attribute, or URL param).
2. Widget fetches config from `getWidgetConfigHttp` (Functions) and merges with defaults.
3. Widget initializes Firebase via CDN module loader (lazy-loaded).
4. Widget signs in anonymously and caches auth in localStorage.
5. Widget creates or resumes a session in RTDB at:
   `widget_sessions/{widgetId}/{sessionId}`.
6. Message listeners are attached (messages and session updates).

## Message Flow (Text)

1. Visitor message is written to:
   `widget_sessions/{widgetId}/{sessionId}/messages/{messageId}`.
2. Cloud Function `onNewMessage` triggers on new user messages.
3. If routing allows AI for this session, the function calls `Agent.py` `/process-message` (HMAC signed).
4. AI response is written back into the same RTDB session as a bot message.
5. Widget listens and renders AI responses in real time.

If a human agent is already connected (status `agent_connected` or `agentConnectedAt`), the AI call is skipped.
If a visitor requests a human, the widget marks `aiDisabled` in RTDB and AI stops immediately.

## Handover and Queueing (Widget Side)

The widget supports explicit human handover:
- User clicks a handover button or the AI triggers it.
- Widget optionally shows a capture form (name, email, phone, reason, description).
- Session is updated to `agent_requested` and `chatType` is set (sales/support/etc).

The rest of the flow is handled by Functions:
- `notifyAgentsOnRequest` finds available agents or queues the session.
- If no agents, status becomes `in_queue` and a queue message is posted.
- `queue-manager` triggers fallback after timeout and sets `fallback_triggered`.

## Voice (Realtime)

If voice is enabled (`features.voice.enabled`):
- Widget calls Functions `getRealtimeClientSecretHttp` and `getRealtimeControlAuthHttp`.
- WebRTC is established with the AI service (`Agent.py` realtime endpoints).
- A control WebSocket can forward orchestration events.

## File Uploads

- Files are uploaded to Firebase Storage:
  `widget_uploads/{widgetId}/{sessionId}/{fileName}`
- File URLs are stored on RTDB messages (`fileUrl`, `audioUrl`).
- Storage rules allow authenticated uploads (anonymous users are valid auth).

## Security Notes

- Message content is sanitized in the widget via DOMPurify.
- RTDB security rules use a `team_auth` mirror for agent access.
- HMAC signatures protect the AI service endpoints from direct abuse.
- Storage rules restrict file size and content types.

## Key Configuration Fields (Client Relevant)

From `getWidgetConfigHttp` and `chat-widget/src/modules/config.js`:

- `id`, `base.teamId`, and `base.agentId` (identity)
- `design` (colors, position, theme, borderRadius, font)
- `features.chat` (quickReplies, officeHours, greeting, etc.)
- `routing` (first responder, AI state, handoff/disclosure, availability)
- `runtime.ai` (server-normalized AI enablement + mode + agent binding)
- `features.voice` (voice enablement + model/voice)
- `firebase` (client config for Firebase SDK)
- `functionsBaseUrl` (optional override for function calls)

## RTDB Session Shape (Core Fields)

`widget_sessions/{widgetId}/{sessionId}`
- `createdAt`, `teamId`, `status`, `visitorUid`
- `agentId` (selected agent for this widget/session)
- `visitor`: `{ firstSeen, url, referrer, userAgent, name?, email?, phone?, qualificationAnswers? }`
- `agentId?`, `agentName?`, `agentAvatarUrl?`, `agentDepartment?`
- `agentConnectedAt?`, `agentRequestedAt?`, `endedAt?`, `endedBy?`
- `assignmentPending?`, `assignedUserId?`, `assignedByAI?`, `assignedAt?`, `assignmentReason?`
- `snoozeUntil?`, `lastMessageTimestamp?`, `agentTyping?`
- `mode` (`preview | live`)
- `aiTest`, `testMode`, `allowAI` (routing/test gating flags)
- `aiDisabled`, `handoffRequestedAt` (set when user requests a human)
- `handoff/*` (queue state metadata)
- `messages/{messageId}` (chat messages)
- `processing/{messageId}` (typing indicator state)
- `tags/` and `assignments/` (agent dashboard metadata)

## Message Shape (RTDB)

`widget_sessions/{widgetId}/{sessionId}/messages/{messageId}`
- `text`, `timestamp`, `timestampClient`, `isUser`, `sender`, `visitorUid`
- Optional: `fileUrl`, `audioUrl`, `audioDuration`, `status`, `isInternal`
- Optional: `options`, `intent`, `action`, `optionValue`, `isTriggerMessage`
- Optional: `showEmailInput`, `showPhoneInput`, `showNameInput`, `showReasonInput`, `showDescriptionInput`

## Related Docs

- `AGENT-HANDOVER-GUIDE.md` (handover pipeline and queueing)
- `PROJECT-MAP.md` (repo layout and data stores)
- `WIDGET-ROUTING-AI-GATING.md` (routing model + AI gates)

# Project Map

This document gives a current, code-accurate map of the Adealo system: the platform (dashboard), the embedded chat widget, the AI agent service, and the human handover pipeline.

## Top-Level Layout

- `/prospecting-tool` — main web app + Firebase backend
  - `src/` — React dashboard (widget editor, agent dashboard, admin UI)
  - `functions/` — Firebase Cloud Functions (widget config, AI bridge, handover, queue, billing, integrations)
  - `public/` — static assets for the dashboard
  - `landing-dist/` — built static assets (widget hosting/preview)
  - `firestore.rules`, `database.rules.json`, `storage.rules` — security rules
  - `Agent.py` — FastAPI AI agent service (runs separately; called by functions)
- `/chat-widget` — embedded widget source
  - `src/` — vanilla JS widget (Shadow DOM, chat logic, Firebase I/O)
  - `dist/` — build output (served as `dist/widget.js`)
- `/leadgen-landing-page` — marketing/landing UI (separate from widget runtime)
- `/src` — site-level assets (not part of widget runtime)

## Core Runtime Components

- **Chat widget runtime**: `chat-widget/src/index.js` + `chat-widget/src/modules/*`
  - Fetches widget config from `getWidgetConfigHttp`
  - Initializes Firebase + anonymous auth
  - Creates/loads sessions in RTDB (`widget_sessions/...`)
  - Sends messages to RTDB, listens for AI + agent responses
  - Handles handover UI, queue UI, file uploads, and voice calls
  - Enforces routing/AI gates from `widgets/{widgetId}.routing` + `runtime.ai`

- **AI agent service**: `prospecting-tool/Agent.py`
  - FastAPI service used by Cloud Functions
  - Uses OpenAI (Responses + Realtime), Pinecone, Redis
  - Moderation, rate limiting, session state + history caching
  - Human escalation via RTDB status updates (`agent_requested` / `assigned_pending`)

- **Handover + queueing**: `prospecting-tool/functions/src/agent-notification.ts` and `queue-manager.ts`
  - RTDB trigger on session status changes
  - Agent availability + capacity checks
  - Queueing in Firestore (`chat_queue`, `chat_overflow`)
  - Fallback after timeout
  - Assignment + end session via callable functions

- **Agent dashboard**: `prospecting-tool/src/pages/AgentDashboardPage.tsx`
  - Reads RTDB sessions and messages via `src/services/agentHandover.ts`
  - Accepts/ends sessions via Cloud Functions
  - Presence/availability via `teamMembers` + `teamPresences`

## Primary Data Stores

- **Firestore** (app config + operations)
  - `widgets`, `teams`, `users`, `teamMembers`, `teamPresences`
  - `leads`, `widget-interactions`
  - `chat_queue`, `chat_overflow`
  - `dashboardMetrics`, `teamCredits`, `subscriptions`, `billingProfiles`

- **Realtime Database** (live chat sessions)
  - `widget_sessions/{widgetId}/{sessionId}`
  - `team_auth/{teamId}/members/{userId}` (mirrored auth for RTDB rules)

- **Storage**
  - `widget_uploads/{widgetId}/{sessionId}/...`
  - `uploads/{userId}/...`, `chat-attachments/{userId}/...`, `profile-images/...`

- **External Services**
  - OpenAI (text + realtime)
  - Pinecone (RAG)
  - Redis (session cache, rate limiting, inflight locks)
  - Slack + HubSpot + Stripe (integrations)

## High-Level Data Flow

1. Widget loads config from Firebase Function `getWidgetConfigHttp`.
2. Widget initializes Firebase and creates a session in RTDB.
3. User message written to RTDB triggers `onNewMessage` (Functions).
4. Function calls `Agent.py` (`/process-message`) with HMAC auth.
5. AI response written back to RTDB; widget renders it.
6. If human handover is needed, session status is updated; `notifyAgentsOnRequest` routes or queues.
7. Agent dashboard reads RTDB sessions and accepts via `handleAgentAssignment`.

AI is only activated when routing + server gates + client gates all pass. See `WIDGET-ROUTING-AI-GATING.md`.

## Most Relevant Entry Points

- Widget entry: `chat-widget/src/index.js`
- Chat logic: `chat-widget/src/modules/chat.js`
- Firebase client wrapper: `chat-widget/src/lib/firebase.js`
- AI bridge: `prospecting-tool/functions/src/adealo-assistant.ts`
- Handover functions: `prospecting-tool/functions/src/agent-notification.ts`
- Queue logic: `prospecting-tool/functions/src/queue-manager.ts`
- Agent dashboard: `prospecting-tool/src/pages/AgentDashboardPage.tsx`
- Agent service: `prospecting-tool/Agent.py`
- Widget coverage/routing: `prospecting-tool/src/pages/WidgetCoveragePage.tsx`

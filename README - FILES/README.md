# Adealo Prospecting Tool (Current)

Adealo is a platform for customer engagement with an embedded AI chat widget, human handover, and a full agent dashboard. The system is split into three main parts:

- **Dashboard (React + Firebase)**: widget editor, team management, agent inbox.
- **Embedded Widget (vanilla JS)**: runs on customer websites and connects to Firebase.
- **AI Agent Service (FastAPI)**: processes messages, does RAG, and escalates to humans.

## Key Features

- AI-first chat with human handover and queueing
- Customizable widget UI (design + behavior + features)
- Agent dashboard with real-time sessions, notes, tags, and assignment
- Voice (OpenAI Realtime via WebRTC)
- Lead capture, analytics, and integrations (HubSpot, Slack, Stripe)

## Architecture (High Level)

1. Widget fetches config from Firebase Functions and initializes Firebase Auth/RTDB.
2. User messages in RTDB trigger a Cloud Function.
3. Cloud Function calls the AI agent (FastAPI) with HMAC auth.
4. AI response is written back to RTDB.
5. If escalation is needed, session status changes route to agents or queue.
6. Agents accept and handle chats in the dashboard.

## Core Documentation

- `PROJECT-MAP.md` — repo layout, runtime components, data stores
- `WIDGET-SYSTEM-README.md` — widget runtime and message flow
- `AGENT-HANDOVER-GUIDE.md` — handover, queueing, and statuses
- `INBOX-EMAIL-SYSTEM.md` — Team/Personal inbox model, Microsoft flow, routing integrity, and Personal setup toggle
- `TRIAL-BILLING-FLOW.md` — billing architecture, Stripe setup, metered AI overage, and tests
- `WIDGET-CONFIGURATION-GUIDE.md` — widget config fields and usage
- `DEPLOYMENT.md` — deployment steps

## Main Code Locations

- Widget source: `chat-widget/src`
- Widget build output: `chat-widget/dist`
- Dashboard app: `prospecting-tool/src`
- Firebase functions: `prospecting-tool/functions/src`
- AI agent service: `prospecting-tool/Agent.py`

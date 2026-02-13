# Agent Handover System Guide (Current)

This document describes the live agent handover system as implemented today (widget -> Firebase -> agent dashboard) and how agent selection works with multi-agent configuration.

## Purpose

The handover system escalates a visitor from AI chat to a human agent. It supports:
- AI-first chat with human escalation
- Direct assignment to a specific agent
- Team queueing and fallback when agents are busy
- Multi-chat capacity limits per agent

## Core Components

1. **Widget runtime** (`chat-widget/src/modules/chat.js`)
   - Sets session status to `agent_requested` when a visitor asks for a human
   - Writes lead context into the session (visitor.name/email/phone/reason)
   - Persists `agentId` on the session from widget config if available
   - Disables AI for the session (`aiDisabled`, `handoffRequestedAt`, `allowAI=false`)

2. **AI agent** (`prospecting-tool/Agent.py`)
   - Detects human request and can escalate automatically
   - Two escalation modes:
     - Broadcast: `agent_requested`
     - Direct assign: `assigned_pending` + `assignedUserId`
   - Uses the selected `agentId` (per widget) to build prompts and handoff rules

3. **Cloud Functions**
   - `notifyAgentsOnRequest` (RTDB trigger): routes or queues
   - `handleAgentAssignment` (callable): agent accepts a session
   - `endChatSession` (callable): agent ends a session
   - `reopenChatSession` (callable): reopen closed session
   - `queue-manager` (scheduled + triggers): queue, overflow, fallback

4. **Agent dashboard** (`prospecting-tool/src/pages/AgentDashboardPage.tsx`)
   - Lists sessions for a team
   - Accepts sessions (calls `handleAgentAssignment`)
   - Sends agent messages (RTDB)
   - Ends sessions (calls `endChatSession`)

## Agent Selection (Current)

- Each widget selects an agent via `widgets/{widgetId}.routing.agentId`.
- Widget config returns `routing.agentId` (and `base.agentId` fallback), which the widget writes into the RTDB session.
- `Agent.py` loads the agent by `agentId` and uses it for:
  - System prompt
  - Handoff capture rules
  - Booking hours and buffer
- If no agent is found, the system falls back to team-level defaults.

## Session Status Lifecycle

Statuses used across the system:

- `new` / `active`
  - Visitor started a chat session
- `agent_requested`
  - Visitor requested a human agent (widget or AI escalation)
- `assigned_pending`
  - Assignment pending to a specific agent (`assignedUserId`, `assignedByAI` indicates AI vs manual)
- `in_queue`
  - No agents available; session queued in Firestore `chat_queue`
- `assigned`
  - Session assigned to agent but not yet connected (legacy/queue flow)
- `agent_connected`
  - Human agent accepted and joined
- `fallback_triggered`
  - Queue timed out; fallback message posted
- `ended` / `resolved` / `closed`
  - Conversation closed

The agent dashboard normalizes multiple statuses into `new`, `open`, and `closed` for UI filtering.

## Handover Flow (Broadcast)

1. Widget updates RTDB session:
   - `status = agent_requested`
   - `agentRequestedAt = timestamp`
   - `aiDisabled = true`
   - `handoffRequestedAt = timestamp`
   - `allowAI = false`
   - `chatType` set from handoff reason
2. `notifyAgentsOnRequest` triggers and:
   - Reads team config + handoff settings
   - Finds available agents from Firestore `teamMembers` (capacity-aware)
   - Sends push notifications and writes to users/{id}/notifications
3. If no available agents:
   - Session set to `in_queue`
   - Firestore doc created in `chat_queue`
   - Queue message inserted into RTDB messages
4. `queue-manager` scheduled task:
   - If `queueTimeoutSeconds` exceeded, sets `fallback_triggered`
   - Posts fallback message to chat

## Handover Flow (AI Assignment)

1. AI service sets RTDB session:
   - `status = assigned_pending`
   - `assignedUserId`, `assignedByAI`, `assignmentReason`
2. `notifyAgentsOnRequest`:
   - Notifies only the assigned user
   - Sets `assignmentPending = true`

## Agent Acceptance

When an agent accepts a session:
- Dashboard calls `handleAgentAssignment` (Cloud Function)
- Function updates RTDB:
  - `status = agent_connected`
  - `agentId`, `agentName`, `agentAvatarUrl`, `agentConnectedAt`
  - Clears queue/overflow records
- Function updates Firestore:
  - `teamMembers/{agentId}` activeChatCount + availability

## End / Reopen

- `endChatSession` sets status to `ended`, adds a system message, and decrements agent chat count
- `reopenChatSession` moves a closed session back to `open` and adds a system message

## Data Model (Key Paths)

### RTDB

`widget_sessions/{widgetId}/{sessionId}`
- `status`, `teamId`, `visitorUid`
- `agentId`, `agentName`, `agentAvatarUrl`, `agentDepartment`
- `assignmentPending`, `assignedUserId`, `assignedByAI`, `assignmentReason`
- `chatType`, `agentRequestedAt`, `agentConnectedAt`, `endedAt`, `endedBy`
- `messages/{messageId}` (chat history)
- `processing/{messageId}` (AI typing)
- `handoff/*` (queue metadata)

`team_auth/{teamId}/members/{userId}`
- Mirrored membership for RTDB rules

### Firestore

- `teamMembers/{userId}`
  - `teamId`, `status`, `isAvailable`, `activeChatCount`, `maxConcurrentChats`, `department`
- `users/{userId}`
  - `fcmToken`, `displayName`, `activeChatCount`, `maxConcurrentChats`
  - `notifications` subcollection
- `chat_queue/{sessionId}`
  - queued sessions
- `chat_overflow/{sessionId}`
  - overflow sessions (sales-first routing)

## Agent Availability and Capacity

Availability is checked from `teamMembers` and `users`:
- **Online**: `status === 'online'` and `isAvailable === true`
- **Capacity**: `activeChatCount < maxConcurrentChats`

The queue manager updates `activeChatCount` on assignment and end.

## Security Notes

- RTDB rules grant session access only to:
  - the visitor (by `visitorUid`)
  - team members via the `team_auth` mirror
- `team_auth` is updated via Firestore triggers in `team-auth-mirror.ts`.

## Related Docs

- `WIDGET-SYSTEM-README.md` (widget runtime + message flow)
- `PROJECT-MAP.md` (repo layout + data stores)

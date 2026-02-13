# Adealo AI Agents System (Current)

This document explains the multi-agent system, how agents are selected per widget, and how data flows from widget to the AI service.

## Overview

- Agents live in Firestore `agents/{agentId}`.
- Each widget can choose a specific agent (`widgets/{widgetId}.routing.agentId`).
- The widget writes `agentId` into the RTDB session for continuity.
- `Agent.py` loads the selected agent and uses it for prompts, handoff rules, and scheduling.

## Data Model

Agents are stored in Firestore with fields such as:

- `teamId`
- `name`
- `agent_name`
- `agent_personality`
- `company_name`
- `company_description`
- `business_hours_start`
- `business_hours_end`
- `booking_buffer_hours`
- `meeting_duration_minutes`
- `system_prompt_template`
- `system_prompt_version`
- `system_prompt_enabled`
- `handoff_settings`
- `isDefault`

Teams store the default agent ID:

- `teams/{teamId}.defaultAgentId`

Widgets can override (preferred):

- `widgets/{widgetId}.routing.agentId`

RTDB sessions store the agent for that chat:

- `widget_sessions/{widgetId}/{sessionId}.agentId`

## Selection Logic

Agent selection is resolved in this order:

1. `request.agent_id` (from Functions payload)
2. `widgets/{widgetId}.routing.agentId`
3. `widgets/{widgetId}.base.agentId`
4. `widgets/{widgetId}.agentId` (legacy field if present)

## Flow (Widget → AI)

1. Widget fetches config from `getWidgetConfigHttp`.
2. Config includes `routing` + `runtime.ai` + resolved `agentId`.
3. Widget creates or resumes RTDB session and stores `agentId`.
4. User message triggers `functions/onNewMessage`.
5. Function checks routing + session flags (`allowAI`, `aiTest`, `aiDisabled`) before calling AI.
6. Function sends `agent_id` to `Agent.py`.
6. `Agent.py` loads that agent and builds:
   - System prompt
   - Handoff rules
   - Scheduling rules
7. AI response is written back to RTDB.

## Where to Edit

- Agent UI: `src/pages/AgentsPage.tsx`, `src/pages/AgentBuilderPage.tsx`
- Agent service: `src/services/agents.ts`
- Widget routing + agent selection: `src/pages/WidgetBuilderPage.tsx`
- Widget config merge: `functions/src/widget-config.ts`
- AI service logic: `Agent.py`

## Notes

- Routing is the source of truth for AI enablement (`firstResponder`, `aiState`).
- Legacy team-level prompt fields are no longer part of selection logic.
- See `WIDGET-ROUTING-AI-GATING.md` for the full gating rules.

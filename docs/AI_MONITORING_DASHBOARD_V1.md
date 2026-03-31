# AI Monitoring Dashboard v1

## Core KPIs
- AI contained rate
- Grounded answer rate
- Clarify rate
- Handoff success rate
- Handoff failure rate
- Button CTR
- Booking conversion
- Resolution confirmation rate
- First response time
- p95 end-to-end latency

## Operational Health
- Side-effect duplication incidents (target: 0)
- Persistence failures
- Escalation volume by reason
- Trust-state distribution by tenant
- Route correctness by responder mode (`ai_first`, `hybrid`, `human_only`)

## Gate Usage
Use this dashboard as rollout gates:
- Canary promotion blocked if schema/routing/persistence/latency gates fail.
- Ramp progression requires zero side-effect duplication and stable handoff success.

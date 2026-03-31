# Trust Layer Policy v1

## Confidence Thresholds
- High: `>= 0.78`
- Medium: `0.55-0.77`
- Low: `< 0.55`

## Decision Policy
- High: grounded answer allowed.
- Medium: ask one clarifying question, or provide a clearly qualified low-risk answer.
- Low: no authoritative answer; clarify or escalate.

## Mandatory Escalation
- Billing/security/legal/account-risk
- Explicit request for human agent
- Repeated failure
- Frustration threshold reached
- Containment limits reached

## Source/Citation Policy
- Grounded support answers attach trusted source references when available.
- No authoritative support claim without source support.

# Foundation Prompt v1

## Ownership
- Backend-owned and immutable at runtime.
- Tenant full-template override is disabled by default (`ALLOW_CUSTOM_SYSTEM_PROMPT=false`).

## Immutable Sections
- Identity and AI disclosure
- Mission priorities (support, sales, routing correctness)
- Truthfulness and side-effect constraints
- UI contract constraints (`ui_action` + structured options)
- Grounding and citation behavior
- Tool discipline and prerequisites
- Handoff/resolution policy
- Language/style constraints
- Exact structured output constraints

## Tenant-Editable Profile Surface
- Agent name and avatar
- Tone/personality
- Company/product context
- Business hours
- Supported languages
- Handoff preferences
- Privacy/fallback copy

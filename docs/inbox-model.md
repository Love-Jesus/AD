# Inbox Model

This document defines the product contract for Outlook inbox setup and routing.

## Core Concepts

1. Connection
- The mailbox Microsoft granted access to.
- Must show whether it is connected and whether action is needed.

2. Sending Identity
- The address customers see on outgoing email.
- Must be checked against Microsoft mailbox/permission reality.
- Must be shown as plain-English status.

3. Visibility
- Who can use and see the mailbox workflow.
- Must clearly distinguish shared team behavior from personal ownership.

## Inbox Modes

### Team Inbox (Default, Recommended)
- Shared ownership and team visibility.
- Eligible for Team Inbox routing and Team Inbox filters.
- Should use shared/team mailbox behavior.

### Personal Inbox (Advanced)
- Personal ownership.
- Not team-routable by default.
- Should not silently behave like a Team Inbox.

## Status Vocabulary

Use centralized plain-English labels:
- `Connected`
- `Needs attention`
- `Ready to send`
- `Not allowed by Microsoft`
- `Team visible`
- `Personal only`
- `Team inbox eligible`
- `Not team inbox eligible`

## Routing Identity Rules

Routing context is immutable at ingest-time and must be persisted on conversation records:
- `sourceMailboxId`
- `sourceMailboxAddress`
- `sourceMailboxType`
- `sourceTeamInboxId`
- `routingModeAtIngest`
- `ownershipModeAtIngest`

Dashboard filtering must prefer these source fields over mutable current settings.

Team Inbox routing writes are backend-enforced:
- Team inbox configuration must be written via server callable validation.
- Direct client writes to `teamInboxes` and `defaultMailboxId` are blocked in rules.

## Outlook Failure Messaging

Never hide Microsoft restrictions behind generic validation errors.

Error messaging must explain:
- what failed
- why it failed
- what action is needed (for example, add alias or grant Send As)

## Setup Flow Contract

Primary setup UX must follow this sequence:

1. Choose inbox type (Team Inbox or Personal Inbox)
2. Connect Outlook mailbox
3. Choose sending identity
4. Choose visibility/routing

Advanced settings pages can exist, but this flow is the primary path.

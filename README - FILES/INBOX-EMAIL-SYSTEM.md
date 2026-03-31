# Inbox + Email System Guide

This document explains how the inbox/email system works today, including:

- Team Inbox vs Personal Inbox behavior
- Microsoft connection and mailbox testing flow
- Sending identity (From address) model
- Routing identity and immutability
- Permissions model
- How to enable Personal Inbox setup

## Product Model

The system is built around three concepts:

1. Connection  
Which Outlook mailbox Microsoft granted access to.

2. From address  
Which address customers see on outgoing emails.

3. Visibility and routing  
Who can use the inbox and whether it is Team Inbox routable.

## Inbox Types

### Team Inbox (shared)

- Recommended/default support model
- Shared ownership and team visibility
- Eligible for Team Inbox routing/filtering
- Can be workspace default mailbox

### Personal Inbox

- Personal ownership model
- Not Team Inbox routable
- Cannot be workspace default mailbox
- Useful for personal follow-up workflows

## Core Data Model (Firestore)

### `mailboxes/{mailboxId}`

Mailbox connection records, including:

- `teamId`
- `type` (`shared` or `personal`)
- `mailboxAddress`
- `displayName`
- `status`
- `requiredCapabilities.read/sendAs`
- `connectionIds[]`
- `mailboxAliases[]`

### `teams/{teamId}`

Team-level inbox/routing settings:

- `teamInboxes[]` (Team Inbox routing config)
- `defaultMailboxId` (workspace default mailbox, shared-only)

### `teams/{teamId}/emailSettings/{docId}`

Sending settings:

- `default` for workspace defaults
- `mailbox_<mailboxId>` for mailbox-scoped overrides
- includes `fromName`, `allowedAliases`, `defaultAlias`, signature, OOO, deliverability status

### `teams/{teamId}/conversations/{conversationId}`

Conversation routing/source context:

- mutable current fields: `mailboxId`, `teamInboxId`, `routingMode`, etc.
- ingest identity fields (frozen at ingest):
  - `sourceMailboxId`
  - `sourceMailboxAddress`
  - `sourceMailboxType`
  - `sourceTeamInboxId`
  - `routingModeAtIngest`
  - `ownershipModeAtIngest`

## Setup Flow (Guided Inbox Setup)

Step 1: Choose type  
Team Inbox is default. Personal can be enabled by flag.

Step 2: Connect Outlook  
Uses Microsoft OAuth and mailbox test callable functions.

Step 3: From address  
Validates allowed aliases against live mailbox identity/capability.

Step 4: Visibility and routing  
Applies Team Inbox routing config and (for Team mode) sets default mailbox.

## Backend Callables and Responsibilities

- `getMicrosoftAuthUrl`
  - Starts OAuth for `shared` or `personal` mailbox setup.
- `testMicrosoftMailbox`
  - Tests mailbox read/send capability and stores mailbox metadata.
  - Does not set `teams.defaultMailboxId`.
- `updateTeamInboxConfiguration`
  - Admin-only team routing/default mailbox config writer.
  - Enforces:
    - personal mailbox cannot be Team Inbox routable
    - default mailbox must be shared
    - invalid/stale default is cleared
- `validateMicrosoftSenderAlias`
  - Verifies alias against current Microsoft mailbox alias inventory.
- `sendMicrosoftMailboxMessage`
  - Send-time alias and permission enforcement.

## Permissions Model

### Team-level configuration

- Team Inbox configuration is admin-only through `updateTeamInboxConfiguration`.
- Team-level mailbox records/default behavior cannot be changed by non-admin clients directly.

### Personal mailbox self-service

- Regular team members can connect/test personal mailboxes through callables.
- Team Inbox routing still stays admin-controlled.

## Routing Identity Integrity

Routing identity is preserved at ingest and protected:

- Backend aggregation keeps ingest fields stable.
- Firestore rules block updates that mutate ingest routing identity fields.

Protected on conversation updates:

- `sourceMailboxId`
- `sourceMailboxAddress`
- `sourceMailboxType`
- `sourceTeamInboxId`
- `routingModeAtIngest`
- `ownershipModeAtIngest`

## How to Enable Personal Inbox Setup

Personal setup in the guided flow is controlled by:

- `VITE_ENABLE_PERSONAL_INBOX_SETUP`

### Enable

Set:

`VITE_ENABLE_PERSONAL_INBOX_SETUP=true`

in your frontend environment (for example `.env` / `.env.local` / deployment env).

### Disable (Team-only launch mode)

Unset it or set:

`VITE_ENABLE_PERSONAL_INBOX_SETUP=false`

When disabled:

- Setup flow is Team Inbox only
- Personal option is hidden/disabled in guided setup

## Operational Notes

- Workspace default mailbox should always be a shared mailbox.
- If `defaultMailboxId` is stale or non-shared, frontend now ignores it and falls back safely.
- Team Inbox filters prioritize ingest source fields. Legacy fallbacks are used only when ingest fields are missing.

## Quick Troubleshooting

### "Mailbox connected but cannot send"

- Check mailbox `requiredCapabilities.sendAs`
- Run send-as test from Integrations
- Validate alias in Email settings/Setup

### "Conversation appears in wrong Team Inbox"

- Check `source*` ingest fields on the conversation record
- Verify selected Team Inbox mailbox mapping
- Confirm conversation has ingest source metadata (legacy records may rely on fallback)

### "Personal mailbox shows in Team routing"

- Should be blocked by backend validation.
- If seen, verify mailbox `type` and current `teamInboxes[]` mapping.

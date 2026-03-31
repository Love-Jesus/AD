export type InboxStatusTone = "default" | "secondary" | "destructive" | "outline";

export type InboxStatusDescriptor = {
  label: string;
  description: string;
  tone: InboxStatusTone;
};

export const INBOX_STATUS = {
  connection: {
    connected: {
      label: "Connected",
      description: "Microsoft mailbox access is active.",
      tone: "default" as InboxStatusTone
    },
    needsAttention: {
      label: "Needs attention",
      description: "Mailbox connected, but Microsoft send permissions need admin action.",
      tone: "destructive" as InboxStatusTone
    },
    notConnected: {
      label: "Not connected",
      description: "Connect a mailbox before configuring sending or routing.",
      tone: "secondary" as InboxStatusTone
    }
  },
  sendingIdentity: {
    readyToSend: {
      label: "Ready to send",
      description: "This address can be used for outgoing mail now.",
      tone: "default" as InboxStatusTone
    },
    notAllowedByMicrosoft: {
      label: "Not allowed by Microsoft",
      description: "Microsoft mailbox or Send As settings do not permit this identity.",
      tone: "destructive" as InboxStatusTone
    },
    needsAttention: {
      label: "Needs attention",
      description: "Check mailbox connection and permissions before using this identity.",
      tone: "secondary" as InboxStatusTone
    }
  },
  visibility: {
    teamVisible: {
      label: "Team visible",
      description: "Shared ownership and team workflows are available.",
      tone: "default" as InboxStatusTone
    },
    personalOnly: {
      label: "Personal only",
      description: "Owned by one user and not intended for shared team workflows.",
      tone: "outline" as InboxStatusTone
    }
  },
  routingEligibility: {
    teamInboxEligible: {
      label: "Team Inbox eligible",
      description: "Can be used for Team Inbox routing.",
      tone: "default" as InboxStatusTone
    },
    notTeamInboxEligible: {
      label: "Not Team Inbox eligible",
      description: "Personal mailbox; keep this outside Team Inbox routing.",
      tone: "outline" as InboxStatusTone
    }
  }
} as const;

export const getConnectionStatus = (
  mailboxConnected: boolean,
  mailboxStatus?: string | null
): InboxStatusDescriptor => {
  if (!mailboxConnected) return INBOX_STATUS.connection.notConnected;
  if (mailboxStatus === "needs_admin") return INBOX_STATUS.connection.needsAttention;
  return INBOX_STATUS.connection.connected;
};

export const getVisibilityStatus = (
  mailboxType?: "shared" | "personal" | "unknown" | null
): InboxStatusDescriptor => {
  if (mailboxType === "personal") return INBOX_STATUS.visibility.personalOnly;
  return INBOX_STATUS.visibility.teamVisible;
};

export const getRoutingEligibilityStatus = (
  mailboxType?: "shared" | "personal" | "unknown" | null
): InboxStatusDescriptor => {
  if (mailboxType === "personal") return INBOX_STATUS.routingEligibility.notTeamInboxEligible;
  return INBOX_STATUS.routingEligibility.teamInboxEligible;
};

export const getSendingIdentityStatus = (evaluation: {
  valid?: boolean;
  reason?: string;
}): InboxStatusDescriptor => {
  if (evaluation?.valid) return INBOX_STATUS.sendingIdentity.readyToSend;
  if (evaluation?.reason === "alias_not_on_mailbox" || evaluation?.reason === "send_as_not_granted") {
    return INBOX_STATUS.sendingIdentity.notAllowedByMicrosoft;
  }
  return INBOX_STATUS.sendingIdentity.needsAttention;
};

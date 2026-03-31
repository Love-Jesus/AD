import { httpsCallable } from "firebase/functions";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { functions, db } from "@/lib/firebase";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { logger } from "@/utils/logger";

const isPermissionDeniedError = (error: unknown): boolean => {
  const asAny = error as { code?: string; message?: string };
  if (typeof asAny?.code === "string" && asAny.code.includes("permission-denied")) {
    return true;
  }
  const message = typeof asAny?.message === "string" ? asAny.message.toLowerCase() : "";
  return message.includes("permission denied") || message.includes("insufficient permissions");
};

export interface EmailAddress {
  name?: string;
  email: string;
}

export interface EmailType {
  id: string;
  threadId: string;
  subject: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[] | null;
  bcc: EmailAddress[] | null;
  date: number;
  snippet: string;
  body: string;
  unread: boolean;
  starred: boolean;
  mailboxId?: string;
  mailboxAddress?: string;
  mailboxDisplayName?: string;
  teamInboxId?: string | null;
  routingMode?: "manual" | "default_owner" | "round_robin";
  assigneeUserId?: string | null;
  sourceMailboxId?: string | null;
  sourceMailboxAddress?: string | null;
  sourceMailboxType?: "shared" | "personal" | null;
  sourceTeamInboxId?: string | null;
  routingModeAtIngest?: "manual" | "default_owner" | "round_robin" | null;
  ownershipModeAtIngest?: "team_inbox" | "team_visible" | "personal_only" | null;
  attachments: Array<{
    id: string;
    filename: string;
    contentType: string;
    size: number;
  }> | null;
}

export interface MailboxSummary {
  id: string;
  mailboxAddress: string;
  displayName?: string;
  status?: string;
  type?: "shared" | "personal" | "unknown";
}

export type TeamInboxRoutingMode = "manual" | "default_owner" | "round_robin";

export interface TeamInboxConfigInput {
  id: string;
  name: string;
  channelType?: "email" | "chat";
  mailboxId?: string;
  mailboxAddress?: string;
  mailboxDisplayName?: string;
  routingMode?: TeamInboxRoutingMode;
  defaultAssigneeUserId?: string;
}

export interface TeamInboxConfigStored extends TeamInboxConfigInput {
  channelType: "email" | "chat";
  status?: "active" | "invalid";
  invalidReason?: string;
}

export interface EmailData {
  to: EmailAddress[];
  cc?: EmailAddress[];
  bcc?: EmailAddress[];
  subject: string;
  body: string;
  attachments?: File[];
  threadId?: string;
  inReplyTo?: string;
  fromAlias?: string;
  autoReply?: boolean;
}

type ConversationSummary = {
  conversationId: string;
  subject: string;
  from: { address?: string; name?: string } | null;
  lastMessageAt: number;
  lastMessageId: string;
  unreadCount: number;
  snippet?: string;
  mailboxId?: string;
  mailboxAddress?: string;
  mailboxDisplayName?: string;
  mailboxType?: "shared" | "personal";
  teamInboxId?: string | null;
  routingMode?: "manual" | "default_owner" | "round_robin";
  assigneeUserId?: string | null;
  sourceMailboxId?: string | null;
  sourceMailboxAddress?: string | null;
  sourceMailboxType?: "shared" | "personal" | null;
  sourceTeamInboxId?: string | null;
  routingModeAtIngest?: "manual" | "default_owner" | "round_robin" | null;
  ownershipModeAtIngest?: "team_inbox" | "team_visible" | "personal_only" | null;
};

type GraphMessage = {
  id: string;
  conversationId?: string;
  subject?: string;
  from?: { emailAddress?: { address?: string; name?: string } };
  toRecipients?: Array<{ emailAddress?: { address?: string; name?: string } }>;
  ccRecipients?: Array<{ emailAddress?: { address?: string; name?: string } }>;
  receivedDateTime?: string;
  bodyPreview?: string;
  body?: { contentType?: string; content?: string };
  isRead?: boolean;
};

export const getDefaultMailboxId = async (): Promise<string | null> => {
  let teamId: string | null = null;
  try {
    teamId = await getPrimaryTeamId();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.warn("Mailbox default lookup skipped due to team permission rules");
      return null;
    }
    throw error;
  }
  if (!teamId) return null;

  let teamSnap;
  try {
    teamSnap = await getDoc(doc(db, "teams", teamId));
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.warn("Team doc blocked while resolving default mailbox; treating as no mailbox");
      return null;
    }
    throw error;
  }
  const teamData = teamSnap.data();

  let mailboxSnap;
  try {
    const mailboxQuery = query(collection(db, "mailboxes"), where("teamId", "==", teamId));
    mailboxSnap = await getDocs(mailboxQuery);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.warn("Mailbox list blocked by rules while resolving default mailbox");
      return null;
    }
    throw error;
  }
  if (mailboxSnap.empty) return null;
  const mailboxRows = mailboxSnap.docs.map((docSnap) => {
    const data = docSnap.data() as { type?: string };
    return {
      id: docSnap.id,
      type: data.type === "shared" ? "shared" : data.type === "personal" ? "personal" : "unknown"
    };
  });
  const sharedMailboxRows = mailboxRows.filter((mailbox) => mailbox.type === "shared");

  const configuredDefaultMailboxId =
    typeof teamData?.defaultMailboxId === "string" ? teamData.defaultMailboxId.trim() : "";
  if (configuredDefaultMailboxId) {
    const configuredMailbox = mailboxRows.find((mailbox) => mailbox.id === configuredDefaultMailboxId);
    if (configuredMailbox?.type === "shared") {
      return configuredDefaultMailboxId;
    }
    logger.warn("Ignoring stale or non-shared default mailbox id", {
      teamId,
      defaultMailboxId: configuredDefaultMailboxId,
      mailboxType: configuredMailbox?.type || "missing"
    });
  }

  if (sharedMailboxRows.length > 0) {
    return sharedMailboxRows[0].id;
  }

  return mailboxRows[0]?.id || null;
};

export const listTeamMailboxes = async (teamId?: string | null): Promise<MailboxSummary[]> => {
  let resolvedTeamId = teamId || null;
  if (!resolvedTeamId) {
    try {
      resolvedTeamId = await getPrimaryTeamId();
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        logger.warn("Mailbox list skipped due to team permission rules");
        return [];
      }
      throw error;
    }
  }
  if (!resolvedTeamId) return [];

  let mailboxSnap;
  try {
    const mailboxQuery = query(collection(db, "mailboxes"), where("teamId", "==", resolvedTeamId));
    mailboxSnap = await getDocs(mailboxQuery);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.warn("Mailbox list blocked by rules; returning empty list");
      return [];
    }
    throw error;
  }
  if (mailboxSnap.empty) return [];

  const items = mailboxSnap.docs.map((docSnap) => {
    const data = docSnap.data() as {
      mailboxAddress?: string;
      displayName?: string;
      status?: string;
      type?: string;
    };
    const normalizedType: MailboxSummary["type"] =
      data.type === "personal" ? "personal" : data.type === "shared" ? "shared" : "unknown";
    return {
      id: docSnap.id,
      mailboxAddress: data.mailboxAddress || "",
      displayName: data.displayName,
      status: data.status,
      type: normalizedType
    };
  });

  const mailboxTypeRank = (type?: MailboxSummary["type"]): number => {
    if (type === "shared") return 0;
    if (type === "personal") return 1;
    return 2;
  };

  return items.sort((a, b) => {
    const typeDiff = mailboxTypeRank(a.type) - mailboxTypeRank(b.type);
    if (typeDiff !== 0) return typeDiff;
    return (a.displayName || a.mailboxAddress).localeCompare(b.displayName || b.mailboxAddress);
  });
};

const toEmailAddress = (recipient?: { address?: string; name?: string }): EmailAddress => ({
  email: recipient?.address || "",
  name: recipient?.name
});

const toEmailList = (recipients?: Array<{ emailAddress?: { address?: string; name?: string } }>): EmailAddress[] =>
  (recipients || []).map(item => toEmailAddress(item.emailAddress));

export const fetchConversations = async (mailboxId: string): Promise<ConversationSummary[]> => {
  const callable = httpsCallable(functions, "getMicrosoftConversations");
  const result = await callable({ mailboxId });
  const data = result.data as { conversations: ConversationSummary[] };
  return data.conversations || [];
};

export const fetchConversationMessages = async (
  mailboxId: string,
  conversationId: string,
  mailboxMeta?: { mailboxAddress?: string; mailboxDisplayName?: string }
): Promise<EmailType[]> => {
  const callable = httpsCallable(functions, "getMicrosoftConversationMessages");
  const result = await callable({ mailboxId, conversationId });
  const data = result.data as { messages: GraphMessage[] };

  return (data.messages || []).map(message => {
    const received = message.receivedDateTime ? new Date(message.receivedDateTime).getTime() : Date.now();
    return {
      id: message.id,
      threadId: message.conversationId || conversationId,
      subject: message.subject || "(No subject)",
      from: toEmailAddress(message.from?.emailAddress),
      to: toEmailList(message.toRecipients),
      cc: toEmailList(message.ccRecipients),
      bcc: [],
      date: received,
      snippet: message.bodyPreview || "",
      body: message.body?.content || "",
      unread: message.isRead === false,
      starred: false,
      mailboxId,
      mailboxAddress: mailboxMeta?.mailboxAddress,
      mailboxDisplayName: mailboxMeta?.mailboxDisplayName,
      attachments: null
    };
  });
};

export const updateTeamInboxConfiguration = async (input: {
  teamId: string;
  teamInboxes: TeamInboxConfigInput[];
  defaultMailboxId?: string | null;
}): Promise<{
  success: boolean;
  teamInboxes: TeamInboxConfigStored[];
  defaultMailboxId: string | null;
}> => {
  const callable = httpsCallable(functions, "updateTeamInboxConfiguration");
  const response = await callable(input);
  return response.data as {
    success: boolean;
    teamInboxes: TeamInboxConfigStored[];
    defaultMailboxId: string | null;
  };
};

export const sendMailboxMessage = async (mailboxId: string, email: EmailData): Promise<boolean> => {
  const callable = httpsCallable(functions, "sendMicrosoftMailboxMessage");
  const message = {
    subject: email.subject,
    body: {
      contentType: "HTML",
      content: email.body
    },
    toRecipients: email.to.map(recipient => ({
      emailAddress: { address: recipient.email, name: recipient.name }
    })),
    ccRecipients: (email.cc || []).map(recipient => ({
      emailAddress: { address: recipient.email, name: recipient.name }
    })),
    bccRecipients: (email.bcc || []).map(recipient => ({
      emailAddress: { address: recipient.email, name: recipient.name }
    }))
  };

  await callable({ mailboxId, message, fromAlias: email.fromAlias, autoReply: email.autoReply });
  return true;
};

export const markMessageRead = async (mailboxId: string, messageId: string): Promise<boolean> => {
  const callable = httpsCallable(functions, "markMicrosoftMessageRead");
  await callable({ mailboxId, messageId });
  return true;
};

export const deleteMessage = async (mailboxId: string, messageId: string): Promise<boolean> => {
  const callable = httpsCallable(functions, "deleteMicrosoftMessage");
  await callable({ mailboxId, messageId });
  return true;
};

export const conversationToEmail = (
  conversation: ConversationSummary,
  mailboxMeta?: { mailboxId?: string; mailboxAddress?: string; mailboxDisplayName?: string }
): EmailType => ({
  id: conversation.lastMessageId,
  threadId: conversation.conversationId,
  subject: conversation.subject || "(No subject)",
  from: {
    email: conversation.from?.address || "",
    name: conversation.from?.name
  },
  to: [],
  cc: null,
  bcc: null,
  date: conversation.lastMessageAt,
  snippet: conversation.snippet || "",
  body: "",
  unread: conversation.unreadCount > 0,
  starred: false,
  mailboxId: conversation.mailboxId || mailboxMeta?.mailboxId,
  mailboxAddress: conversation.mailboxAddress || mailboxMeta?.mailboxAddress,
  mailboxDisplayName: conversation.mailboxDisplayName || mailboxMeta?.mailboxDisplayName,
  teamInboxId: conversation.teamInboxId || null,
  routingMode: conversation.routingMode,
  assigneeUserId: conversation.assigneeUserId || null,
  sourceMailboxId: conversation.sourceMailboxId || conversation.mailboxId || mailboxMeta?.mailboxId || null,
  sourceMailboxAddress:
    conversation.sourceMailboxAddress || conversation.mailboxAddress || mailboxMeta?.mailboxAddress || null,
  sourceMailboxType: conversation.sourceMailboxType || conversation.mailboxType || null,
  sourceTeamInboxId: conversation.sourceTeamInboxId || conversation.teamInboxId || null,
  routingModeAtIngest: conversation.routingModeAtIngest || conversation.routingMode || null,
  ownershipModeAtIngest: conversation.ownershipModeAtIngest || null,
  attachments: null
});

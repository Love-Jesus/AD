import { httpsCallable } from "firebase/functions";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { functions, db } from "@/lib/firebase";
import { getPrimaryTeamId } from "@/services/getUserTeams";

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
  attachments: Array<{
    id: string;
    filename: string;
    contentType: string;
    size: number;
  }> | null;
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
  const teamId = await getPrimaryTeamId();
  if (!teamId) return null;

  const teamSnap = await getDoc(doc(db, "teams", teamId));
  const teamData = teamSnap.data();
  if (teamData?.defaultMailboxId) {
    return teamData.defaultMailboxId as string;
  }

  const mailboxQuery = query(collection(db, "mailboxes"), where("teamId", "==", teamId));
  const mailboxSnap = await getDocs(mailboxQuery);
  if (mailboxSnap.empty) return null;

  return mailboxSnap.docs[0].id;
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
  conversationId: string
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
      attachments: null
    };
  });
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

export const conversationToEmail = (conversation: ConversationSummary): EmailType => ({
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
  attachments: null
});

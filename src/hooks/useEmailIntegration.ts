import { useState, useEffect, useCallback } from "react";
import {
  EmailType,
  EmailData,
  conversationToEmail,
  fetchConversations,
  fetchConversationMessages,
  sendMailboxMessage,
  markMessageRead,
  deleteMessage,
  getDefaultMailboxId
} from "@/services/microsoftMail";
import { logger } from "@/utils/logger";

export const useEmailIntegration = () => {
  const [emails, setEmails] = useState<EmailType[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<EmailType | null>(null);
  const [isComposingEmail, setIsComposingEmail] = useState(false);
  const [selectedInbox, setSelectedInbox] = useState("primary");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasConnected, setHasConnected] = useState(false);
  const [mailboxId, setMailboxId] = useState<string | null>(null);
  const [draftEmail, setDraftEmail] = useState<{
    to?: { name?: string; email: string }[];
    cc?: { name?: string; email: string }[];
    bcc?: { name?: string; email: string }[];
    subject?: string;
    body?: string;
    threadId?: string;
    inReplyTo?: string;
  }>({});

  useEffect(() => {
    const init = async () => {
      try {
        const defaultMailboxId = await getDefaultMailboxId();
        if (!defaultMailboxId) {
          setHasConnected(false);
          setError("No shared mailbox connected. Connect one in Settings.");
          return;
        }
        setMailboxId(defaultMailboxId);
        setHasConnected(true);
      } catch (err) {
        logger.error("Failed to load mailbox connection:", err);
        setError("Failed to load shared mailbox connection.");
      }
    };

    init();
  }, []);

  const loadEmails = useCallback(async () => {
    if (!mailboxId) {
      setHasConnected(false);
      setError("No shared mailbox connected. Connect one in Settings.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const conversations = await fetchConversations(mailboxId);
      const list = conversations.map(conversationToEmail);
      setEmails(list);
    } catch (err) {
      logger.error("Failed to fetch Microsoft conversations:", err);
      setError("Failed to load emails. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [mailboxId]);

  useEffect(() => {
    if (hasConnected) {
      loadEmails();
    }
  }, [hasConnected, loadEmails]);

  const selectEmail = useCallback(async (email: EmailType | null) => {
    setSelectedEmail(email);
    if (!email || !mailboxId) return;

    try {
      const messages = await fetchConversationMessages(mailboxId, email.threadId);
      if (messages.length > 0) {
        const latest = messages[messages.length - 1];
        setSelectedEmail(latest);
      }

      if (email.unread) {
        await markMessageRead(mailboxId, email.id);
        setEmails(prev => prev.map(e => e.id === email.id ? { ...e, unread: false } : e));
      }
    } catch (err) {
      logger.error("Failed to load conversation messages:", err);
      setError("Failed to load email thread.");
    }
  }, [mailboxId]);

  const composeEmail = useCallback(() => {
    setDraftEmail({});
    setIsComposingEmail(true);
  }, []);

  const replyToEmail = useCallback((email: EmailType) => {
    const replyPrefix = `On ${new Date(email.date).toLocaleString()}, ${email.from.name || email.from.email} wrote:\n\n`;
    const quotedBody = email.body.split("\n").map(line => `> ${line}`).join("\n");

    setDraftEmail({
      to: [email.from],
      subject: email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`,
      body: `\n\n${replyPrefix}${quotedBody}`,
      threadId: email.threadId,
      inReplyTo: email.id
    });

    setIsComposingEmail(true);
  }, []);

  const forwardEmail = useCallback((email: EmailType) => {
    setDraftEmail({
      subject: email.subject.startsWith("Fwd:") ? email.subject : `Fwd: ${email.subject}`,
      body: `\n\n---------- Forwarded message ---------\nFrom: ${email.from.name || email.from.email} <${email.from.email}>\nDate: ${new Date(email.date).toLocaleString()}\nSubject: ${email.subject}\nTo: ${email.to.map(r => `${r.name || r.email} <${r.email}>`).join(", ")}\n\n${email.body}`,
    });

    setIsComposingEmail(true);
  }, []);

  const sendEmailHandler = useCallback(async (emailData: EmailData): Promise<boolean> => {
    if (!mailboxId) {
      setError("No shared mailbox connected.");
      return false;
    }

    if (emailData.attachments && emailData.attachments.length > 0) {
      setError("Attachments are not supported yet for shared inbox.");
      return false;
    }

    try {
      await sendMailboxMessage(mailboxId, emailData);
      setIsComposingEmail(false);
      await loadEmails();
      return true;
    } catch (err) {
      logger.error("Failed to send email:", err);
      setError("Failed to send email. Please try again.");
      return false;
    }
  }, [mailboxId, loadEmails]);

  const deleteEmailHandler = useCallback(async (email: EmailType) => {
    if (!mailboxId) return false;

    try {
      await deleteMessage(mailboxId, email.id);
      setEmails(prev => prev.filter(item => item.id !== email.id));
      if (selectedEmail?.id === email.id) {
        setSelectedEmail(null);
      }
      return true;
    } catch (err) {
      logger.error("Failed to delete email:", err);
      setError("Failed to delete email.");
      return false;
    }
  }, [mailboxId, selectedEmail]);

  const starEmailHandler = useCallback(async (email: EmailType, starred: boolean) => {
    // Outlook star support can be added later via flagging.
    setEmails(prev => prev.map(item => item.id === email.id ? { ...item, starred } : item));
    if (selectedEmail?.id === email.id) {
      setSelectedEmail({ ...selectedEmail, starred });
    }
    return true;
  }, [selectedEmail]);

  const markEmailAsReadHandler = useCallback(async (emailId: string) => {
    if (!mailboxId) return;
    try {
      await markMessageRead(mailboxId, emailId);
      setEmails(prev => prev.map(item => item.id === emailId ? { ...item, unread: false } : item));
      if (selectedEmail?.id === emailId) {
        setSelectedEmail({ ...selectedEmail, unread: false });
      }
    } catch (err) {
      logger.error("Failed to mark email as read:", err);
    }
  }, [mailboxId, selectedEmail]);

  const refreshEmails = useCallback(() => {
    loadEmails();
  }, [loadEmails]);

  const unreadCount = emails.filter(email => email.unread).length;

  return {
    emails,
    selectedEmail,
    isComposingEmail,
    selectedInbox,
    isLoading,
    error,
    hasConnected,
    authUrl: "",
    draftEmail,
    unreadCount,
    selectEmail,
    composeEmail,
    replyToEmail,
    forwardEmail,
    deleteEmail: deleteEmailHandler,
    starEmail: starEmailHandler,
    sendEmail: sendEmailHandler,
    markEmailAsRead: markEmailAsReadHandler,
    refreshEmails,
    setSelectedInbox,
    reconnect: () => ""
  };
};

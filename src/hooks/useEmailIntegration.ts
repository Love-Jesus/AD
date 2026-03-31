import { useState, useEffect, useCallback } from "react";
import {
  EmailType,
  EmailData,
  MailboxSummary,
  conversationToEmail,
  fetchConversations,
  fetchConversationMessages,
  sendMailboxMessage,
  markMessageRead,
  deleteMessage,
  getDefaultMailboxId,
  listTeamMailboxes
} from "@/services/microsoftMail";
import { mapEmailSendError, toUserFacingEmailSendMessage } from "@/services/email-error-map";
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
  const [mailboxes, setMailboxes] = useState<MailboxSummary[]>([]);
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
        const [availableMailboxes, defaultMailboxId] = await Promise.all([
          listTeamMailboxes(),
          getDefaultMailboxId()
        ]);
        setMailboxes(availableMailboxes);
        const resolvedMailboxId = defaultMailboxId || availableMailboxes[0]?.id || null;

        if (!resolvedMailboxId) {
          setHasConnected(false);
          setError("No Outlook mailbox connected. Open Settings > Inboxes > Setup to connect one.");
          return;
        }
        setMailboxId(resolvedMailboxId);
        setHasConnected(true);
      } catch (err) {
        logger.error("Failed to load mailbox connection:", err);
        setError("Failed to load mailbox connection.");
      }
    };

    init();
  }, []);

  const loadEmails = useCallback(async () => {
    if (!mailboxId) {
      setHasConnected(false);
      setError("No Outlook mailbox connected. Open Settings > Inboxes > Setup to connect one.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const mailboxMeta = mailboxes.find((entry) => entry.id === mailboxId);
      const conversations = await fetchConversations(mailboxId);
      const list = conversations.map((conversation) =>
        conversationToEmail(conversation, {
          mailboxId,
          mailboxAddress: mailboxMeta?.mailboxAddress,
          mailboxDisplayName: mailboxMeta?.displayName
        })
      );
      setEmails(list);
    } catch (err) {
      logger.error("Failed to fetch Microsoft conversations:", err);
      setError("Failed to load emails. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [mailboxId, mailboxes]);

  useEffect(() => {
    if (hasConnected) {
      loadEmails();
    }
  }, [hasConnected, loadEmails]);

  useEffect(() => {
    if (!hasConnected || !mailboxId) return;

    const pollIntervalMs = 15000;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void loadEmails();
    }, pollIntervalMs);

    const handleWindowFocus = () => {
      void loadEmails();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void loadEmails();
      }
    };

    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [hasConnected, mailboxId, loadEmails]);

  const selectEmail = useCallback(async (email: EmailType | null) => {
    setSelectedEmail(email);
    const activeMailboxId = email?.mailboxId || mailboxId;
    if (!email || !activeMailboxId) return;

    try {
      const mailboxMeta = mailboxes.find((entry) => entry.id === activeMailboxId);
      const messages = await fetchConversationMessages(activeMailboxId, email.threadId, {
        mailboxAddress: mailboxMeta?.mailboxAddress,
        mailboxDisplayName: mailboxMeta?.displayName
      });
      if (messages.length > 0) {
        const latest = {
          ...messages[messages.length - 1],
          mailboxId: activeMailboxId
        };
        setSelectedEmail(latest);
      }

      if (email.unread) {
        await markMessageRead(activeMailboxId, email.id);
        setEmails(prev => prev.map(e => e.id === email.id ? { ...e, unread: false } : e));
      }
    } catch (err) {
      logger.error("Failed to load conversation messages:", err);
      setError("Failed to load email thread.");
    }
  }, [mailboxId, mailboxes]);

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
      setError("No mailbox connected. Open Settings > Inboxes > Setup.");
      return false;
    }

    if (emailData.attachments && emailData.attachments.length > 0) {
      setError("Attachments are not supported yet for Outlook mailboxes.");
      return false;
    }

    try {
      await sendMailboxMessage(mailboxId, emailData);
      setIsComposingEmail(false);
      await loadEmails();
      return true;
    } catch (err) {
      const mapped = mapEmailSendError(err);
      logger.error("Failed to send email:", {
        error: err,
        reason: mapped.reason,
        action: mapped.action
      });
      setError(toUserFacingEmailSendMessage(mapped));
      return false;
    }
  }, [mailboxId, loadEmails]);

  const deleteEmailHandler = useCallback(async (email: EmailType) => {
    const activeMailboxId = email.mailboxId || mailboxId;
    if (!activeMailboxId) return false;

    try {
      await deleteMessage(activeMailboxId, email.id);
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

  const setActiveMailboxId = useCallback((nextMailboxId: string | null) => {
    if (!nextMailboxId || nextMailboxId === mailboxId) return;
    setMailboxId(nextMailboxId);
    setSelectedEmail(null);
    setEmails([]);
    setDraftEmail({});
    setIsComposingEmail(false);
    setHasConnected(true);
    setError(null);
  }, [mailboxId]);

  const unreadCount = emails.filter(email => email.unread).length;

  return {
    emails,
    selectedEmail,
    isComposingEmail,
    selectedInbox,
    isLoading,
    error,
    hasConnected,
    mailboxId,
    mailboxes,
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
    setActiveMailboxId,
    setSelectedInbox,
    reconnect: () => ""
  };
};

export type EmailSendErrorReason =
  | "SEND_AS_DENIED"
  | "ALIAS_NOT_ALLOWED"
  | "SENDING_IDENTITY_INVALID"
  | "ACCESS_DENIED"
  | "MAILBOX_UNAVAILABLE"
  | "SEND_FAILED_UNKNOWN";

export type EmailSendErrorInfo = {
  reason: EmailSendErrorReason;
  action: string;
  message: string;
};

const DEFAULT_ERROR: EmailSendErrorInfo = {
  reason: "SEND_FAILED_UNKNOWN",
  action: "retry_or_contact_support",
  message: "Microsoft could not send this email right now. Try again or contact support if it persists."
};

const EMAIL_SEND_RECOVERY_GUIDANCE: Record<string, string> = {
  contact_admin: "Ask your Microsoft 365 admin to grant Send As permission for this address.",
  reconnect_or_contact_admin: "Reconnect Outlook in Integrations, then try again.",
  verify_mailbox: "Open Inbox setup and verify the connected mailbox for this inbox.",
  add_alias_in_microsoft: "Add this address in Microsoft 365, then re-check from address settings.",
  retry_or_contact_support: "Try again. If it keeps failing, contact support."
};

const isEmailSendErrorInfo = (value: unknown): value is EmailSendErrorInfo => {
  if (!value || typeof value !== "object") return false;
  const asAny = value as { reason?: unknown; action?: unknown; message?: unknown };
  return (
    typeof asAny.reason === "string" &&
    typeof asAny.action === "string" &&
    typeof asAny.message === "string"
  );
};

export const mapEmailSendError = (error: unknown): EmailSendErrorInfo => {
  const asAny = error as {
    code?: string;
    message?: string;
    details?: { reason?: string; action?: string; message?: string };
  };

  const details = asAny?.details || {};
  const reasonFromDetails = String(details.reason || "").trim().toUpperCase();
  const actionFromDetails = String(details.action || "").trim();
  const messageFromDetails = String(details.message || "").trim();
  if (reasonFromDetails) {
    return {
      reason: reasonFromDetails as EmailSendErrorReason,
      action: actionFromDetails || DEFAULT_ERROR.action,
      message: messageFromDetails || String(asAny?.message || DEFAULT_ERROR.message)
    };
  }

  const raw = String(asAny?.message || "").toLowerCase();
  if (raw.includes("send as")) {
    return {
      reason: "SEND_AS_DENIED",
      action: "contact_admin",
      message: "Not allowed by Microsoft. Ask your Microsoft 365 admin to grant Send As permission."
    };
  }
  if (raw.includes("alias")) {
    return {
      reason: "ALIAS_NOT_ALLOWED",
      action: "add_alias_in_microsoft",
      message: "This sending address is not allowed for the connected mailbox in Microsoft."
    };
  }
  if (raw.includes("access denied")) {
    return {
      reason: "ACCESS_DENIED",
      action: "reconnect_or_contact_admin",
      message: "Mailbox access is denied by Microsoft. Reconnect Outlook or contact your admin."
    };
  }
  if (raw.includes("mailbox")) {
    return {
      reason: "MAILBOX_UNAVAILABLE",
      action: "verify_mailbox",
      message: "Microsoft mailbox is unavailable for sending. Verify mailbox access and try again."
    };
  }

  return DEFAULT_ERROR;
};

export const getEmailSendRecoveryGuidance = (action?: string | null): string | null => {
  const normalized = String(action || "").trim();
  if (!normalized) return null;
  return EMAIL_SEND_RECOVERY_GUIDANCE[normalized] || null;
};

export const toUserFacingEmailSendMessage = (error: unknown): string => {
  const mapped = isEmailSendErrorInfo(error) ? error : mapEmailSendError(error);
  const guidance = getEmailSendRecoveryGuidance(mapped.action);
  if (!guidance) return mapped.message;
  if (mapped.message.includes(guidance)) return mapped.message;
  return `${mapped.message} ${guidance}`;
};

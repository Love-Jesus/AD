import { useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { Loader2, Plus, Trash2, Mail } from "lucide-react";
import { httpsCallable } from "firebase/functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { functions } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { isTeamAdmin } from "@/services/teamMembers";
import { useEmailSettings } from "@/hooks/useEmailSettings";
import { getDefaultMailboxId, listTeamMailboxes, type MailboxSummary } from "@/services/microsoftMail";
import { getConnectionStatus, getSendingIdentityStatus } from "@/config/inbox-status";
import { useLocation, useNavigate } from "react-router-dom";

const normalizeAlias = (value: string) => value.trim().toLowerCase();

const isValidEmail = (value: string) => {
  if (!value) return false;
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
};

const htmlToText = (html: string) => {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

const domainFromAlias = (value: string) => {
  const trimmed = value.trim();
  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex === -1) return "";
  return trimmed.slice(atIndex + 1).toLowerCase();
};

type DeliverabilityState = "unknown" | "ok" | "missing";

type SenderAliasValidation = {
  valid: boolean;
  reason?: "ok" | "missing_alias" | "alias_not_on_mailbox" | "send_as_not_granted";
  message?: string;
  alias?: string;
  mailboxId?: string;
  mailboxAddress?: string;
  mailboxDisplayName?: string;
  mailboxAliases?: string[];
  sendAsCapable?: boolean;
};

const formatTimestamp = (value?: number | null) => {
  if (!value) return "Never checked";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never checked";
  return date.toLocaleString();
};

const StatusBadge = ({ status }: { status: DeliverabilityState }) => {
  const label = status === "ok" ? "DNS ready" : status === "missing" ? "DNS missing" : "Not checked";
  const variant = status === "ok" ? "default" : status === "missing" ? "destructive" : "secondary";
  return <Badge variant={variant}>{label}</Badge>;
};

const mailboxTypeLabel = (type?: MailboxSummary["type"]) => {
  if (type === "shared") return "Team Inbox";
  if (type === "personal") return "Personal Inbox";
  return "Mailbox";
};

const mailboxOwnershipLabel = (type?: MailboxSummary["type"]) => {
  if (type === "shared") return "Team Inbox";
  if (type === "personal") return "Personal Inbox";
  return "Mailbox";
};

export function EmailSettings() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [mailboxes, setMailboxes] = useState<MailboxSummary[]>([]);
  const [activeMailboxId, setActiveMailboxId] = useState<string>("");
  const { teamId, settings, loading, error, saveSettings } = useEmailSettings(activeMailboxId || null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [draft, setDraft] = useState(settings);
  const [aliasInput, setAliasInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [validatingAlias, setValidatingAlias] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (!teamId || !user?.uid) return;
    let active = true;
    isTeamAdmin(user.uid, teamId)
      .then((admin) => {
        if (active) setIsAdmin(admin);
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [teamId, user?.uid]);

  useEffect(() => {
    if (!teamId) return;
    let active = true;
    const loadMailboxes = async () => {
      try {
        const [items, defaultMailbox] = await Promise.all([
          listTeamMailboxes(teamId),
          getDefaultMailboxId()
        ]);
        if (!active) return;
        setMailboxes(items);
        const mailboxIdFromQuery = new URLSearchParams(location.search).get("mailboxId") || "";
        const queryMatch = items.find((item) => item.id === mailboxIdFromQuery)?.id || "";
        const resolved = queryMatch || defaultMailbox || items[0]?.id || "";
        setActiveMailboxId(resolved);
        if (mailboxIdFromQuery && !queryMatch && resolved) {
          setMessage("Selected inbox was unavailable. Switched to a valid inbox.");
        }
      } catch {
        if (!active) return;
        setMailboxes([]);
        setActiveMailboxId("");
      }
    };
    void loadMailboxes();
    return () => {
      active = false;
    };
  }, [location.search, teamId]);

  const allowedAliases = useMemo(() => (draft.allowedAliases || []).filter(Boolean), [draft.allowedAliases]);
  const activeMailbox = useMemo(
    () => mailboxes.find((mailbox) => mailbox.id === activeMailboxId) || null,
    [activeMailboxId, mailboxes]
  );
  const activeMailboxTitle = (activeMailbox?.displayName || activeMailbox?.mailboxAddress || "selected inbox").trim();

  const handleMailboxSelection = (value: string) => {
    setActiveMailboxId(value);
    const params = new URLSearchParams(location.search);
    if (value) {
      params.set("mailboxId", value);
    } else {
      params.delete("mailboxId");
    }
    const nextSearch = params.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : ""
      },
      { replace: true }
    );
  };

  const validateAliasAgainstMailbox = async (alias: string): Promise<SenderAliasValidation> => {
    if (!teamId || !activeMailboxId) {
      return {
        valid: false,
        reason: "missing_alias",
        message: "Connect an Outlook mailbox in Inbox setup before adding from addresses."
      };
    }

    const validateSenderAlias = httpsCallable<
      { teamId: string; mailboxId: string; alias: string },
      SenderAliasValidation
    >(functions, "validateMicrosoftSenderAlias");

    const result = await validateSenderAlias({
      teamId,
      mailboxId: activeMailboxId,
      alias
    });

    return result.data;
  };

  const handleAddAlias = async () => {
    const normalized = normalizeAlias(aliasInput);
    if (!isValidEmail(normalized)) {
      setMessage("Enter a valid from address (e.g. support@yourdomain.com)");
      return;
    }
    if (allowedAliases.includes(normalized)) {
      setMessage("From address already added.");
      return;
    }

    setValidatingAlias(true);
    try {
      const validation = await validateAliasAgainstMailbox(normalized);
      if (!validation.valid) {
        setMessage(validation.message || "This from address cannot be used with the connected Outlook mailbox.");
        return;
      }
    } catch (err: any) {
      setMessage(err?.message || "Failed to validate from address against Outlook mailbox.");
      return;
    } finally {
      setValidatingAlias(false);
    }

    const next = [...allowedAliases, normalized];
    setDraft((prev) => ({
      ...prev,
      allowedAliases: next,
      defaultAlias: prev.defaultAlias || normalized
    }));
    setAliasInput("");
    setMessage(null);
  };

  const handleRemoveAlias = (alias: string) => {
    const next = allowedAliases.filter((item) => item !== alias);
    setDraft((prev) => ({
      ...prev,
      allowedAliases: next,
      defaultAlias: prev.defaultAlias === alias ? next[0] || "" : prev.defaultAlias
    }));
  };

  const handleSave = async () => {
    if (!teamId) return;
    setSaving(true);
    setMessage(null);
    try {
      const nextAliases = allowedAliases;
      if (nextAliases.length > 0 && !activeMailboxId) {
        throw new Error("Connect an Outlook mailbox in Inbox setup before saving from addresses.");
      }

      if (nextAliases.length > 0) {
        const validations = await Promise.all(nextAliases.map((alias) => validateAliasAgainstMailbox(alias)));
        const invalid = validations.filter((result) => !result.valid);
        if (invalid.length > 0) {
          const invalidAliases = invalid.map((result) => result.alias).filter(Boolean).join(", ");
          throw new Error(
            invalid[0]?.message ||
            `One or more from addresses are not valid for the connected mailbox: ${invalidAliases || "unknown address"}`
          );
        }
      }

      let nextDefault = draft.defaultAlias || nextAliases[0] || "";
      if (nextAliases.length > 0 && !nextAliases.includes(nextDefault)) {
        nextDefault = nextAliases[0] || "";
      }
      await saveSettings({
        fromName: draft.fromName || "",
        allowedAliases: nextAliases,
        defaultAlias: nextDefault,
        signatureHtml: draft.signatureHtml || "",
        signatureText: draft.signatureText || "",
        oooEnabled: Boolean(draft.oooEnabled),
        oooMessage: draft.oooMessage || "",
        deliverabilityStatus: draft.deliverabilityStatus
      });
      setMessage(activeMailbox ? `Saved sending settings for ${activeMailbox.displayName || activeMailbox.mailboxAddress}.` : "Saved sending settings.");
    } catch (err: any) {
      setMessage(err?.message || "Failed to save email settings.");
    } finally {
      setSaving(false);
    }
  };

  const deliverability = draft.deliverabilityStatus || { spf: "unknown", dkim: "unknown", dmarc: "unknown" };
  const lastCheckedLabel = formatTimestamp(deliverability.lastCheckedAt);
  const providerChecks = deliverability.providerChecks || {};
  const mailboxConnectionStatus = getConnectionStatus(
    providerChecks.microsoftMailboxConnected === true,
    (providerChecks.mailboxStatus as string | null | undefined) || null
  );
  const sendAsDescriptor =
    providerChecks.microsoftSendAs === true
      ? getSendingIdentityStatus({ valid: true, reason: "ok" })
      : getSendingIdentityStatus({ valid: false, reason: "send_as_not_granted" });

  const handleRecheck = async () => {
    if (!teamId) return;
    setChecking(true);
    setMessage(null);
    try {
      const verifyDeliverability = httpsCallable<
        { teamId: string; domain?: string },
        {
          success?: boolean;
          status?: {
            spf?: DeliverabilityState;
            dkim?: DeliverabilityState;
            dmarc?: DeliverabilityState;
            lastCheckedAt?: number;
            domain?: string;
            providerChecks?: {
              microsoftMailboxConnected?: boolean;
              microsoftSendAs?: boolean;
              defaultMailboxId?: string | null;
              mailboxStatus?: string | null;
              mailboxAddress?: string | null;
              connectedMailboxCount?: number;
              sendAsReadyMailboxCount?: number;
            };
          };
        }
      >(functions, "verifyEmailDeliverability");

      const fallbackAlias = draft.defaultAlias || allowedAliases[0] || "";
      const senderDomain = domainFromAlias(fallbackAlias);
      const result = await verifyDeliverability({
        teamId,
        ...(senderDomain ? { domain: senderDomain } : {})
      });

      const status = result.data?.status;
      if (status) {
        setDraft((prev) => ({
          ...prev,
          deliverabilityStatus: {
            ...(prev.deliverabilityStatus || {}),
            ...status
          }
        }));
      }

      const missing = ["spf", "dkim", "dmarc"].filter(
        (key) => (status as any)?.[key] !== "ok"
      );
      if (missing.length === 0) {
        setMessage(`Deliverability verified${status?.domain ? ` for ${status.domain}` : ""}.`);
      } else {
        setMessage(`Deliverability check found missing records: ${missing.join(", ").toUpperCase()}.`);
      }
    } catch (err: any) {
      setMessage(err?.message || "Failed to refresh deliverability.");
    } finally {
      setChecking(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Email settings</CardTitle>
          <CardDescription>Configure from address, signatures, and reply behavior for this inbox.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading email settings...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="border-emerald-500/30 bg-emerald-500/5">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="text-sm font-semibold text-slate-100">Guided setup is the primary path</p>
            <p className="text-xs text-slate-300">
              Use Inbox setup to configure Team Inbox connection, from address, and visibility in one flow.
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Setup flow: confirm Team Inbox, connect Outlook, choose from address, then apply visibility.
            </p>
          </div>
          <Button size="sm" onClick={() => navigate("/settings?section=channels-inbox-setup")}>
            Open Inbox setup
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-3">
          <div className="rounded-md border border-white/10 bg-white/5 p-3">
            <p className="text-xs font-semibold text-slate-100">Connection</p>
            <p className="mt-1 text-xs text-slate-400">Managed in Inbox setup and Integrations.</p>
          </div>
          <div className="rounded-md border border-white/10 bg-white/5 p-3">
            <p className="text-xs font-semibold text-slate-100">From address</p>
            <p className="mt-1 text-xs text-slate-400">Configured here for customer-facing address, signature, and reply behavior.</p>
          </div>
          <div className="rounded-md border border-white/10 bg-white/5 p-3">
            <p className="text-xs font-semibold text-slate-100">Visibility</p>
            <p className="mt-1 text-xs text-slate-400">Managed in Inbox setup and Team Inboxes routing rules.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-4 w-4" />
            Email settings for {activeMailboxTitle}
          </CardTitle>
          <CardDescription>
            Email management for this inbox. Primary configuration remains in Inbox setup.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <div className="text-sm text-red-500">{error}</div>}
          {mailboxes.length === 0 && (
            <div className="rounded-xl border border-dashed border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              This inbox does not have a connected mailbox yet. Start with Inbox setup to connect Outlook and save your first inbox.
              <div className="mt-2">
                <Button size="sm" variant="outline" onClick={() => navigate("/settings?section=channels-inbox-setup")}>
                  Open Inbox setup
                </Button>
              </div>
            </div>
          )}
          <div className="rounded-md border border-white/10 bg-white/5 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline" className="border-white/15 text-slate-200">
                {mailboxOwnershipLabel(activeMailbox?.type)}
              </Badge>
              {activeMailbox?.mailboxAddress && (
                <Badge variant="secondary" className="text-slate-100">
                  {activeMailbox.mailboxAddress}
                </Badge>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-300">
              {activeMailbox
                ? `Editing sending settings for ${activeMailbox.displayName || activeMailbox.mailboxAddress}.`
                : "Select a mailbox to edit sending settings for that inbox."}
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Connected mailbox</Label>
              <Select
                value={activeMailboxId}
                onValueChange={handleMailboxSelection}
                disabled={!isAdmin || mailboxes.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="No Outlook mailbox connected" />
                </SelectTrigger>
                <SelectContent>
                  {mailboxes.map((mailbox) => (
                    <SelectItem key={mailbox.id} value={mailbox.id}>
                      {(mailbox.displayName || mailbox.mailboxAddress).trim()} ({mailboxTypeLabel(mailbox.type)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-md border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
              {activeMailbox ? (
                <>
                  From addresses are validated against{" "}
                  <strong>{activeMailbox.displayName || activeMailbox.mailboxAddress}</strong> (
                  {mailboxTypeLabel(activeMailbox.type).toLowerCase()}).
                </>
              ) : (
                <>Connect Outlook in Inbox setup first, then select a mailbox for this inbox.</>
              )}
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="email-from-name">From name</Label>
              <Input
                id="email-from-name"
                value={draft.fromName || ""}
                onChange={(event) => setDraft((prev) => ({ ...prev, fromName: event.target.value }))}
                placeholder="Adealo Support"
                disabled={!isAdmin}
              />
            </div>
            <div className="space-y-2">
              <Label>Default from address</Label>
              <Select
                value={draft.defaultAlias || ""}
                onValueChange={(value) => setDraft((prev) => ({ ...prev, defaultAlias: value }))}
                disabled={!isAdmin || allowedAliases.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select default from address" />
                </SelectTrigger>
                <SelectContent>
                  {allowedAliases.map((alias) => (
                    <SelectItem key={alias} value={alias}>
                      {alias}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Available from addresses</Label>
            <div className="flex flex-wrap gap-2">
              {allowedAliases.length === 0 && (
                <span className="text-xs text-muted-foreground">No from addresses added yet.</span>
              )}
              {allowedAliases.map((alias) => (
                <div
                  key={alias}
                  className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-100"
                >
                  {alias}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleRemoveAlias(alias)}
                      className="text-slate-300 hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={aliasInput}
                  onChange={(event) => setAliasInput(event.target.value)}
                  placeholder="support@yourdomain.com"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleAddAlias()}
                  disabled={validatingAlias}
                >
                  {validatingAlias ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                      Validating...
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 mr-1" />
                      Add from address
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Signature</CardTitle>
          <CardDescription>HTML signature with plain text fallback.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="signature-html">Signature (HTML)</Label>
              <Textarea
                id="signature-html"
                value={draft.signatureHtml || ""}
                onChange={(event) => setDraft((prev) => ({ ...prev, signatureHtml: event.target.value }))}
                placeholder="<strong>Adealo Support</strong><br/>help@adealo.com"
                rows={6}
                disabled={!isAdmin}
              />
            </div>
            <div className="space-y-2">
              <Label>Preview</Label>
              <div
                className="min-h-[150px] rounded-md border border-white/10 bg-white/5 p-3 text-sm text-slate-100"
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(draft.signatureHtml || "<em>No signature configured.</em>")
                }}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="signature-text">Signature (plain text)</Label>
            <Textarea
              id="signature-text"
              value={draft.signatureText || ""}
              onChange={(event) => setDraft((prev) => ({ ...prev, signatureText: event.target.value }))}
              placeholder="Adealo Support\nhelp@adealo.com"
              rows={4}
              disabled={!isAdmin}
            />
            {isAdmin && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDraft((prev) => ({ ...prev, signatureText: htmlToText(prev.signatureHtml || "") }))}
              >
                Generate text from HTML
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Out of office</CardTitle>
          <CardDescription>Disable automated replies when your team is away.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-100">OOO auto-replies</p>
              <p className="text-xs text-slate-400">Prevents automated responses when enabled.</p>
            </div>
            <Switch
              checked={Boolean(draft.oooEnabled)}
              onCheckedChange={(value) => setDraft((prev) => ({ ...prev, oooEnabled: value }))}
              disabled={!isAdmin}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ooo-message">OOO message (optional)</Label>
            <Textarea
              id="ooo-message"
              value={draft.oooMessage || ""}
              onChange={(event) => setDraft((prev) => ({ ...prev, oooMessage: event.target.value }))}
              placeholder="We're currently away but will respond as soon as we're back."
              rows={3}
              disabled={!isAdmin}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deliverability checklist</CardTitle>
          <CardDescription>
            DNS checks are for custom sending domains. Outlook cards below show mailbox connection and send permissions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-400">Domain deliverability (optional)</p>
            <p className="mt-1 text-xs text-slate-500">Only needed when your sending domain requires DNS authentication checks.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-white/10 bg-white/5 p-4">
              <p className="text-xs text-slate-400">SPF</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-sm text-slate-100">Sender Policy Framework</span>
                <StatusBadge status={(deliverability.spf || "unknown") as DeliverabilityState} />
              </div>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/5 p-4">
              <p className="text-xs text-slate-400">DKIM</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-sm text-slate-100">DomainKeys Identified Mail</span>
                <StatusBadge status={(deliverability.dkim || "unknown") as DeliverabilityState} />
              </div>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/5 p-4">
              <p className="text-xs text-slate-400">DMARC</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-sm text-slate-100">Domain Message Authentication</span>
                <StatusBadge status={(deliverability.dmarc || "unknown") as DeliverabilityState} />
              </div>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-400">Outlook connection and permissions</p>
            <p className="mt-1 text-xs text-slate-500">These checks confirm mailbox access and Microsoft Send As capability.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-white/5 p-4">
              <p className="text-xs text-slate-400">Outlook mailbox</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-sm text-slate-100">Mailbox connected</span>
                <Badge variant={mailboxConnectionStatus.tone}>{mailboxConnectionStatus.label}</Badge>
              </div>
              {providerChecks.mailboxAddress && (
                <p className="mt-2 text-xs text-slate-400 truncate">{providerChecks.mailboxAddress}</p>
              )}
              <p className="mt-2 text-xs text-slate-400">{mailboxConnectionStatus.description}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/5 p-4">
              <p className="text-xs text-slate-400">Outlook permissions</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-sm text-slate-100">Send As capability</span>
                <Badge variant={sendAsDescriptor.tone}>{sendAsDescriptor.label}</Badge>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Ready mailboxes: {providerChecks.sendAsReadyMailboxCount || 0}/{providerChecks.connectedMailboxCount || 0}
              </p>
              <p className="mt-2 text-xs text-slate-400">{sendAsDescriptor.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span>Last checked: {lastCheckedLabel}</span>
            <Button size="sm" variant="outline" onClick={handleRecheck} disabled={!isAdmin || checking}>
              {checking && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Re-check
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        {message && <span className="text-sm text-slate-300">{message}</span>}
        <Button onClick={handleSave} disabled={!isAdmin || saving || validatingAlias}>
          {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          Save settings
        </Button>
      </div>
    </div>
  );
}

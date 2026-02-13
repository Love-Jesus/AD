import { useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { Loader2, Plus, Trash2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/useAuth";
import { isTeamAdmin } from "@/services/teamMembers";
import { useEmailSettings } from "@/hooks/useEmailSettings";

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

type DeliverabilityState = "unknown" | "ok" | "missing";

const formatTimestamp = (value?: number | null) => {
  if (!value) return "Never checked";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never checked";
  return date.toLocaleString();
};

const StatusBadge = ({ status }: { status: DeliverabilityState }) => {
  const label = status === "ok" ? "Detected" : status === "missing" ? "Missing" : "Unknown";
  const variant = status === "ok" ? "default" : status === "missing" ? "destructive" : "secondary";
  return <Badge variant={variant}>{label}</Badge>;
};

export function EmailSettings() {
  const { user } = useAuth();
  const { teamId, settings, loading, error, saveSettings } = useEmailSettings();
  const [isAdmin, setIsAdmin] = useState(false);
  const [draft, setDraft] = useState(settings);
  const [aliasInput, setAliasInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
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

  const allowedAliases = useMemo(() => (draft.allowedAliases || []).filter(Boolean), [draft.allowedAliases]);

  const handleAddAlias = () => {
    const normalized = normalizeAlias(aliasInput);
    if (!isValidEmail(normalized)) {
      setMessage("Enter a valid email alias (e.g. support@yourdomain.com)");
      return;
    }
    if (allowedAliases.includes(normalized)) {
      setMessage("Alias already added.");
      return;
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
      setMessage("Saved email settings.");
    } catch (err: any) {
      setMessage(err?.message || "Failed to save email settings.");
    } finally {
      setSaving(false);
    }
  };

  const deliverability = draft.deliverabilityStatus || { spf: "unknown", dkim: "unknown", dmarc: "unknown" };
  const lastCheckedLabel = formatTimestamp(deliverability.lastCheckedAt);

  const handleRecheck = async () => {
    if (!teamId) return;
    setChecking(true);
    setMessage(null);
    try {
      await saveSettings({
        deliverabilityStatus: {
          ...deliverability,
          lastCheckedAt: Date.now()
        }
      });
      setMessage("Deliverability status refreshed.");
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
          <CardDescription>Configure sender identity and signatures.</CardDescription>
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
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-4 w-4" />
            Sender identity
          </CardTitle>
          <CardDescription>Control the name and aliases used on outbound email.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <div className="text-sm text-red-500">{error}</div>}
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
              <Label>Default alias</Label>
              <Select
                value={draft.defaultAlias || ""}
                onValueChange={(value) => setDraft((prev) => ({ ...prev, defaultAlias: value }))}
                disabled={!isAdmin || allowedAliases.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select default alias" />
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
            <Label>Allowed aliases</Label>
            <div className="flex flex-wrap gap-2">
              {allowedAliases.length === 0 && (
                <span className="text-xs text-muted-foreground">No aliases added yet.</span>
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
                <Button type="button" variant="outline" size="sm" onClick={handleAddAlias}>
                  <Plus className="h-4 w-4 mr-1" />
                  Add alias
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
          <CardDescription>Visibility into DNS records required for trusted delivery.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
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
        <Button onClick={handleSave} disabled={!isAdmin || saving}>
          {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          Save settings
        </Button>
      </div>
    </div>
  );
}

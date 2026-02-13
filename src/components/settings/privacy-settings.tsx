import { useEffect, useState } from "react";
import { Loader2, Trash2, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { isTeamAdmin } from "@/services/teamMembers";
import { usePrivacySettings } from "@/hooks/usePrivacySettings";
import { deleteUserData, updatePrivacySettings } from "@/services/privacy";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

const RETENTION_OPTIONS = [30, 90, 180];
const AUDIT_OPTIONS = [180, 365, 730];

export function PrivacySettings() {
  const { user } = useAuth();
  const { teamId, settings, loading, error } = usePrivacySettings();
  const [isAdmin, setIsAdmin] = useState(false);
  const [retentionDays, setRetentionDays] = useState(String(settings.retentionDays));
  const [auditRetentionDays, setAuditRetentionDays] = useState(String(settings.auditRetentionDays || 365));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [deleteEmail, setDeleteEmail] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteResult, setDeleteResult] = useState<string | null>(null);

  useEffect(() => {
    setRetentionDays(String(settings.retentionDays || 90));
    setAuditRetentionDays(String(settings.auditRetentionDays || 365));
  }, [settings.retentionDays, settings.auditRetentionDays]);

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

  const handleSave = async () => {
    if (!teamId) return;
    setSaving(true);
    setMessage(null);
    try {
      await updatePrivacySettings(teamId, {
        retentionDays: Number(retentionDays),
        auditRetentionDays: Number(auditRetentionDays)
      });
      setMessage("Privacy settings saved.");
    } catch (err: any) {
      setMessage(err?.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!teamId) return;
    if (!deleteEmail.trim()) {
      setDeleteResult("Enter an email to delete.");
      return;
    }
    if (confirmText !== "DELETE") {
      setDeleteResult("Type DELETE to confirm.");
      return;
    }
    setDeleteBusy(true);
    setDeleteResult(null);
    try {
      const result = await deleteUserData(teamId, deleteEmail.trim());
      const conv = result.deletedConversations ?? 0;
      const sessions = result.deletedSessions ?? 0;
      setDeleteResult(`Deleted ${conv} conversations and ${sessions} sessions.`);
      setDeleteEmail("");
      setConfirmText("");
    } catch (err: any) {
      setDeleteResult(err?.message || "Failed to delete user data.");
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Privacy</CardTitle>
          <CardDescription>Retention and deletion controls.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading privacy settings...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Data retention</CardTitle>
          <CardDescription>Automatically remove old conversations and messages.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <div className="text-sm text-red-500">{error}</div>}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Conversation retention</Label>
              <Select value={retentionDays} onValueChange={setRetentionDays} disabled={!isAdmin}>
                <SelectTrigger>
                  <SelectValue placeholder="Select retention window" />
                </SelectTrigger>
                <SelectContent>
                  {RETENTION_OPTIONS.map((days) => (
                    <SelectItem key={days} value={String(days)}>
                      {days} days
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-slate-400">Applies to conversations, messages, and session summaries.</p>
            </div>
            <div className="space-y-2">
              <Label>Audit log retention</Label>
              <Select value={auditRetentionDays} onValueChange={setAuditRetentionDays} disabled={!isAdmin}>
                <SelectTrigger>
                  <SelectValue placeholder="Select audit retention" />
                </SelectTrigger>
                <SelectContent>
                  {AUDIT_OPTIONS.map((days) => (
                    <SelectItem key={days} value={String(days)}>
                      {days} days
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-slate-400">Audit logs can be kept longer for compliance.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {message && <span className="text-sm text-slate-300">{message}</span>}
            <Button onClick={handleSave} disabled={!isAdmin || saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save retention
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            Delete user data
          </CardTitle>
          <CardDescription>Irreversibly remove a visitor’s conversations and identity.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="delete-email">User email</Label>
            <Input
              id="delete-email"
              placeholder="visitor@company.com"
              value={deleteEmail}
              onChange={(event) => setDeleteEmail(event.target.value)}
              disabled={!isAdmin}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="delete-confirm">Type DELETE to confirm</Label>
            <Input
              id="delete-confirm"
              placeholder="DELETE"
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              disabled={!isAdmin}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={!isAdmin || deleteBusy}
            >
              {deleteBusy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              <Trash2 className="h-4 w-4 mr-2" />
              Delete user data
            </Button>
            {deleteResult && <Badge variant="secondary">{deleteResult}</Badge>}
          </div>
          <Textarea
            value="This action deletes identity records, sessions, and messages tied to this email. It cannot be undone."
            readOnly
            className="text-xs text-slate-400"
          />
        </CardContent>
      </Card>
    </div>
  );
}

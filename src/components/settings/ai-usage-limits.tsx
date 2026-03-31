import { useEffect, useMemo, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/firebase";

type AiUsageLimits = {
  enabled?: boolean;
  dailyRequestLimit?: number;
  dailyTokenLimit?: number;
  action?: "handoff" | "message";
};

const getDateKey = () => {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
};

export function AIUsageLimits({ teamId }: { teamId: string | null }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [limits, setLimits] = useState<AiUsageLimits>({
    enabled: false,
    dailyRequestLimit: 1000,
    dailyTokenLimit: 0,
    action: "handoff",
  });
  const [usage, setUsage] = useState<{ aiRequests?: number; aiTokens?: number }>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState<string | null>(null);

  useEffect(() => {
    if (!teamId) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const teamSnap = await getDoc(doc(db, "teams", teamId));
        const teamData = teamSnap.exists() ? teamSnap.data() || {} : {};
        const existing = (teamData.aiUsageLimits || {}) as AiUsageLimits;
        if (active) {
          const nextLimits = {
            enabled: existing.enabled ?? false,
            dailyRequestLimit: existing.dailyRequestLimit ?? 1000,
            dailyTokenLimit: existing.dailyTokenLimit ?? 0,
            action: (existing.action as "handoff" | "message") || "handoff",
          };
          setLimits(nextLimits);
          setLastSavedSnapshot(JSON.stringify(nextLimits));
        }

        const usageSnap = await getDoc(doc(db, "teamUsageDaily", `${teamId}_${getDateKey()}`));
        if (usageSnap.exists() && active) {
          const data = usageSnap.data() || {};
          setUsage({
            aiRequests: data.aiRequests || 0,
            aiTokens: data.aiTokens || 0,
          });
        } else if (active) {
          setUsage({ aiRequests: 0, aiTokens: 0 });
        }
      } catch {
        if (active) {
          setError("Unable to load AI usage limits.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [teamId]);

  const usageSummary = useMemo(() => {
    const reqLimit = Number(limits.dailyRequestLimit || 0);
    const tokenLimit = Number(limits.dailyTokenLimit || 0);
    const reqUsage = Number(usage.aiRequests || 0);
    const tokenUsage = Number(usage.aiTokens || 0);
    return {
      reqUsage,
      tokenUsage,
      reqLimit,
      tokenLimit,
      reqExceeded: reqLimit > 0 && reqUsage >= reqLimit,
      tokenExceeded: tokenLimit > 0 && tokenUsage >= tokenLimit,
    };
  }, [limits.dailyRequestLimit, limits.dailyTokenLimit, usage]);

  const normalizedLimits = useMemo<AiUsageLimits>(
    () => ({
      enabled: Boolean(limits.enabled),
      dailyRequestLimit: Number(limits.dailyRequestLimit || 0),
      dailyTokenLimit: Number(limits.dailyTokenLimit || 0),
      action: limits.action || "handoff",
    }),
    [limits]
  );

  useEffect(() => {
    if (!teamId || loading || saving) return;
    const snapshot = JSON.stringify(normalizedLimits);
    if (lastSavedSnapshot === null || snapshot === lastSavedSnapshot) return;

    const timeoutId = window.setTimeout(async () => {
      setSaving(true);
      setError(null);
      setSuccess(null);
      try {
        await setDoc(doc(db, "teams", teamId), { aiUsageLimits: normalizedLimits }, { merge: true });
        setLastSavedSnapshot(snapshot);
        setSuccess("AI usage limits updated.");
      } catch {
        setError("Failed to save AI usage limits.");
      } finally {
        setSaving(false);
      }
    }, 400);

    return () => window.clearTimeout(timeoutId);
  }, [teamId, loading, saving, normalizedLimits, lastSavedSnapshot]);

  if (!teamId) {
    return <div className="text-sm text-slate-400">Select a workspace to configure AI usage limits.</div>;
  }

  if (loading) {
    return <div className="text-sm text-slate-400">Loading AI usage limits…</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4">
        <div>
          <p className="text-sm font-medium text-white">Usage caps</p>
          <p className="text-xs text-slate-400">
            Limit daily AI volume and auto-handoff when the cap is reached.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400">Enable limits</span>
          <Switch
            checked={Boolean(limits.enabled)}
            onCheckedChange={(checked) => setLimits((prev) => ({ ...prev, enabled: checked }))}
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label>Daily AI request limit</Label>
          <Input
            type="number"
            min={0}
            value={limits.dailyRequestLimit ?? 0}
            onChange={(event) =>
              setLimits((prev) => ({ ...prev, dailyRequestLimit: Number(event.target.value) }))
            }
          />
          <p className="text-xs text-slate-400">
            Today: {usageSummary.reqUsage} / {usageSummary.reqLimit || "∞"} requests
          </p>
        </div>
        <div className="space-y-2">
          <Label>Daily token limit (optional)</Label>
          <Input
            type="number"
            min={0}
            value={limits.dailyTokenLimit ?? 0}
            onChange={(event) =>
              setLimits((prev) => ({ ...prev, dailyTokenLimit: Number(event.target.value) }))
            }
          />
          <p className="text-xs text-slate-400">
            Today: {usageSummary.tokenUsage} / {usageSummary.tokenLimit || "∞"} tokens
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label>When limits are exceeded</Label>
        <Select
          value={limits.action || "handoff"}
          onValueChange={(value) => setLimits((prev) => ({ ...prev, action: value as AiUsageLimits["action"] }))}
        >
          <SelectTrigger className="bg-white/5">
            <SelectValue placeholder="Select action" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="handoff">Hand off to a human agent</SelectItem>
            <SelectItem value="message">Show an unavailable message</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {(usageSummary.reqExceeded || usageSummary.tokenExceeded) && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4" />
          AI usage is currently at or above the configured limits.
        </div>
      )}

      {error && <div className="text-xs text-red-400">{error}</div>}
      {success && <div className="text-xs text-emerald-300">{success}</div>}
      {saving && <div className="text-xs text-slate-400">Saving…</div>}
    </div>
  );
}

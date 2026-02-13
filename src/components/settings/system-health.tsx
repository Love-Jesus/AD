import { useEffect, useMemo, useState } from "react";
import { doc, getDoc, collection, query, limit, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";

type HealthItem = {
  label: string;
  status: "ok" | "warn" | "error";
  detail?: string;
};

const statusClasses: Record<HealthItem["status"], string> = {
  ok: "border-emerald-400/30 bg-emerald-400/10 text-emerald-100",
  warn: "border-amber-400/30 bg-amber-400/10 text-amber-100",
  error: "border-rose-400/30 bg-rose-400/10 text-rose-100",
};

const formatDate = (value?: any) => {
  if (!value) return "Never";
  if (typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
    return value;
  }
  if (value?.toDate) {
    return value.toDate().toLocaleString();
  }
  return "Unknown";
};

const getDateKey = () => {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
};

export function SystemHealth({ teamId }: { teamId: string | null }) {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<HealthItem[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string>("—");

  useEffect(() => {
    if (!teamId) return;
    let active = true;

    const load = async () => {
      setLoading(true);
      try {
        const teamSnap = await getDoc(doc(db, "teams", teamId));
        const teamData = teamSnap.exists() ? teamSnap.data() || {} : {};
        const helpSettings = (teamData.knowledge?.helpCenter || {}) as Record<string, any>;

        const emailSnap = await getDoc(doc(db, "teams", teamId, "emailSettings", "default"));
        const emailData = emailSnap.exists() ? emailSnap.data() || {} : {};

        const usageSnap = await getDoc(doc(db, "teamUsageDaily", `${teamId}_${getDateKey()}`));
        const usageData = usageSnap.exists() ? usageSnap.data() || {} : {};

        const rulesSnap = await getDocs(query(collection(db, "teams", teamId, "rules"), limit(1)));
        const hasRules = !rulesSnap.empty;

        const aiLimits = (teamData.aiUsageLimits || {}) as Record<string, any>;
        const aiLimitEnabled = aiLimits.enabled === true;
        const reqLimit = Number(aiLimits.dailyRequestLimit || 0);
        const tokenLimit = Number(aiLimits.dailyTokenLimit || 0);
        const reqUsed = Number(usageData.aiRequests || 0);
        const tokensUsed = Number(usageData.aiTokens || 0);

        const aiStatus = aiLimitEnabled && ((reqLimit > 0 && reqUsed >= reqLimit) || (tokenLimit > 0 && tokensUsed >= tokenLimit))
          ? "warn"
          : "ok";

        const knowledgeScore = Number(teamData.knowledge_health_score || 0);
        const knowledgeStatus = knowledgeScore >= 70 ? "ok" : knowledgeScore >= 40 ? "warn" : "error";

        const helpStatus =
          helpSettings.publicEnabled === false ? "warn" :
          helpSettings.customDomain && helpSettings.customDomainVerified ? "ok" :
          helpSettings.customDomain ? "warn" : "ok";

        const emailStatus = emailData.defaultAlias ? "ok" : "warn";
        const billingStatus = teamData.subscriptionStatus || "unknown";
        const billingHealth =
          billingStatus === "active" || billingStatus === "trialing" ? "ok" :
          billingStatus === "past_due" || billingStatus === "unpaid" ? "error" : "warn";

        const nextItems: HealthItem[] = [
          {
            label: "AI usage",
            status: aiStatus,
            detail: aiLimitEnabled
              ? `${reqUsed}/${reqLimit || "∞"} requests • ${tokensUsed}/${tokenLimit || "∞"} tokens`
              : "Limits disabled",
          },
          {
            label: "Knowledge coverage",
            status: knowledgeStatus,
            detail: `Score ${knowledgeScore || 0} • Last run ${formatDate(teamData.knowledge_health_last_run)}`
          },
          {
            label: "Help Center",
            status: helpStatus,
            detail: helpSettings.customDomainVerified
              ? `Domain verified (${helpSettings.customDomain})`
              : helpSettings.customDomain
                ? `Domain pending (${helpSettings.customDomain})`
                : "Using adealo.com host"
          },
          {
            label: "Email",
            status: emailStatus,
            detail: emailData.defaultAlias ? `From ${emailData.defaultAlias}` : "No sender alias set"
          },
          {
            label: "Automation rules",
            status: hasRules ? "ok" : "warn",
            detail: hasRules ? "Rules configured" : "No rules yet"
          },
          {
            label: "Billing",
            status: billingHealth,
            detail: billingStatus ? `Status: ${billingStatus}` : "Status unknown"
          }
        ];

        if (active) {
          setItems(nextItems);
          setLastUpdated(new Date().toLocaleTimeString());
        }
      } catch (err) {
        if (active) {
          setItems([
            { label: "System health", status: "error", detail: "Unable to load status." }
          ]);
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

  const content = useMemo(() => {
    if (loading) {
      return <div className="text-sm text-slate-400">Loading system health…</div>;
    }
    return (
      <div className="space-y-3">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 p-4"
          >
            <div>
              <p className="text-sm font-medium text-slate-200">{item.label}</p>
              {item.detail && <p className="text-xs text-slate-400">{item.detail}</p>}
            </div>
            <span className={`rounded-full border px-3 py-1 text-xs ${statusClasses[item.status]}`}>
              {item.status === "ok" ? "Healthy" : item.status === "warn" ? "Attention" : "Action needed"}
            </span>
          </div>
        ))}
        <p className="text-[11px] text-slate-500">Last checked: {lastUpdated}</p>
      </div>
    );
  }, [items, lastUpdated, loading]);

  return <div>{content}</div>;
}

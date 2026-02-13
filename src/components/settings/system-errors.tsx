import { useEffect, useState } from "react";
import { collection, getDocs, orderBy, query, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getCurrentUserId } from "@/services/permissions";
import { isTeamAdmin } from "@/services/teamMembers";

type OpsEvent = {
  id: string;
  type?: string;
  severity?: "info" | "warn" | "error";
  source?: string;
  message?: string;
  createdAt?: any;
};

const formatDate = (value?: any) => {
  if (!value) return "—";
  if (value?.toDate) {
    return value.toDate().toLocaleString();
  }
  if (typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
    return value;
  }
  return "—";
};

const severityStyles: Record<string, string> = {
  info: "border-slate-400/30 bg-slate-400/10 text-slate-100",
  warn: "border-amber-400/30 bg-amber-400/10 text-amber-100",
  error: "border-rose-400/30 bg-rose-400/10 text-rose-100",
};

export function SystemErrors({ teamId }: { teamId: string | null }) {
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<OpsEvent[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!teamId) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const ref = collection(db, "teams", teamId, "ops_events");
        const snap = await getDocs(query(ref, orderBy("createdAt", "desc"), limit(50)));
        const rows = snap.docs.map((doc) => ({ ...(doc.data() as OpsEvent), id: doc.id }));
        if (active) setEvents(rows);
      } catch {
        if (active) setEvents([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [teamId]);

  useEffect(() => {
    let active = true;
    const checkAdmin = async () => {
      if (!teamId) {
        if (active) setIsAdmin(false);
        return;
      }
      const userId = getCurrentUserId();
      if (!userId) {
        if (active) setIsAdmin(false);
        return;
      }
      try {
        const allowed = await isTeamAdmin(userId, teamId);
        if (active) setIsAdmin(allowed);
      } catch {
        if (active) setIsAdmin(false);
      }
    };
    checkAdmin();
    return () => {
      active = false;
    };
  }, [teamId]);

  if (loading) {
    return <div className="text-sm text-slate-400">Loading recent system errors…</div>;
  }

  if (events.length === 0) {
    return <div className="text-sm text-slate-400">No recent system errors.</div>;
  }

  return (
    <div className="space-y-3">
      {events.map((event) => {
        const severity = event.severity || "error";
        return (
          <div
            key={event.id}
            className="rounded-xl border border-white/10 bg-white/5 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-200">
                  {event.type || "system.error"}
                </p>
                <p className="text-xs text-slate-400">
                  {event.source || "unknown"} • {formatDate(event.createdAt)}
                </p>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs ${severityStyles[severity]}`}>
                {severity}
              </span>
            </div>
            {event.message && (
              <p className="mt-2 text-xs text-slate-300">
                {isAdmin ? event.message : `Error occurred (ref: ${event.id}).`}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query
} from "firebase/firestore";
import { db } from "@/lib/firebase";

type AuditLogProps = {
  teamId: string | null;
};

type AuditEvent = {
  id: string;
  type: string;
  actorUserId?: string | null;
  targetId?: string | null;
  diffSummary?: string | null;
  createdAt?: any;
};

type ActorProfile = {
  id: string;
  name: string;
  email?: string;
};

const formatTimestamp = (value?: any) => {
  if (!value) return "—";
  if (value?.toDate) {
    return value.toDate().toLocaleString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString();
};

const formatActionLabel = (value: string) => {
  if (!value) return "Unknown action";
  return value
    .replace(/_/g, " ")
    .replace(/\./g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

export function AuditLog({ teamId }: AuditLogProps) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [actors, setActors] = useState<Record<string, ActorProfile>>({});
  const actorCache = useRef<Record<string, ActorProfile>>({});

  useEffect(() => {
    if (!teamId) {
      setEvents([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const ref = collection(db, "teams", teamId, "audit_events");
    const q = query(ref, orderBy("createdAt", "desc"), limit(100));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() || {};
          return {
            id: docSnap.id,
            type: data.type || "unknown",
            actorUserId: data.actorUserId || null,
            targetId: data.targetId || null,
            diffSummary: data.diffSummary || null,
            createdAt: data.createdAt
          } as AuditEvent;
        });
        setEvents(next);
        setLoading(false);
      },
      () => {
        setEvents([]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [teamId]);

  useEffect(() => {
    if (!events.length) return;
    const missing = Array.from(
      new Set(
        events
          .map((event) => event.actorUserId)
          .filter((id): id is string => Boolean(id))
      )
    ).filter((id) => !actorCache.current[id]);

    if (!missing.length) return;

    const loadActors = async () => {
      const results: Record<string, ActorProfile> = {};
      await Promise.all(
        missing.map(async (userId) => {
          try {
            const snap = await getDoc(doc(db, "users", userId));
            if (snap.exists()) {
              const data = snap.data() || {};
              const name =
                data.displayName ||
                data.name ||
                data.email ||
                `User ${userId.slice(0, 6)}`;
              results[userId] = { id: userId, name, email: data.email };
            } else {
              results[userId] = { id: userId, name: `User ${userId.slice(0, 6)}` };
            }
          } catch {
            results[userId] = { id: userId, name: `User ${userId.slice(0, 6)}` };
          }
        })
      );

      actorCache.current = { ...actorCache.current, ...results };
      setActors((prev) => ({ ...prev, ...results }));
    };

    loadActors();
  }, [events]);

  const rows = useMemo(() => {
    return events.map((event) => {
      const actorId = event.actorUserId || "";
      const actor = actorId ? actors[actorId] || actorCache.current[actorId] : null;
      return {
        ...event,
        actorName: actor?.name || (actorId ? `User ${actorId.slice(0, 6)}` : "System")
      };
    });
  }, [events, actors]);

  if (!teamId) {
    return <div className="text-sm text-muted-foreground">Select a workspace to view audit history.</div>;
  }

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading audit activity…</div>;
  }

  if (!rows.length) {
    return <div className="text-sm text-muted-foreground">No audit activity yet.</div>;
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-12 gap-3 rounded-xl border border-border bg-muted/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        <div className="col-span-4">Action</div>
        <div className="col-span-3">Actor</div>
        <div className="col-span-3">Time</div>
        <div className="col-span-2">Target</div>
      </div>
      <div className="space-y-2">
        {rows.map((event) => (
          <div
            key={event.id}
            className="grid grid-cols-12 gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground"
          >
            <div className="col-span-4">
              <div className="font-medium text-foreground">{formatActionLabel(event.type)}</div>
              {event.diffSummary && (
                <div className="text-xs text-muted-foreground">{event.diffSummary}</div>
              )}
            </div>
            <div className="col-span-3 text-sm text-muted-foreground">{event.actorName}</div>
            <div className="col-span-3 text-xs text-muted-foreground">{formatTimestamp(event.createdAt)}</div>
            <div className="col-span-2 text-xs text-muted-foreground">
              {event.targetId ? event.targetId.slice(0, 12) : "—"}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

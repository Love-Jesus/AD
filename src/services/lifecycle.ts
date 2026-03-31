import { doc, getDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

import { auth, db, functions } from "@/lib/firebase";

export type ActivationStep =
  | "workspace_created"
  | "messenger_created"
  | "agent_created"
  | "agent_assigned"
  | "widget_installed"
  | "first_conversation_started"
  | "first_agent_reply_sent";

export type TeamLifecycleState = {
  teamId: string;
  funnel?: Partial<Record<ActivationStep, any>>;
  activationStep?: ActivationStep | null;
  activationProgress?: number;
  nextBestStep?: ActivationStep | null;
  stuckStep?: ActivationStep | null;
  stuckReason?: string | null;
  lastEventName?: string | null;
  lastEventAt?: any;
  activatedAt?: any;
};

const isPermissionDeniedError = (error: unknown): boolean => {
  if (!error) return false;
  const asAny = error as { code?: string; message?: string };
  if (typeof asAny.code === "string" && asAny.code.includes("permission-denied")) {
    return true;
  }
  const message = typeof asAny.message === "string" ? asAny.message.toLowerCase() : "";
  return message.includes("permission") || message.includes("insufficient permissions") || message.includes("denied");
};

export const getTeamLifecycleState = async (teamId: string): Promise<TeamLifecycleState | null> => {
  if (!teamId) return null;
  try {
    const snap = await getDoc(doc(db, "teams", teamId, "lifecycle", "state"));
    if (!snap.exists()) return null;
    return snap.data() as TeamLifecycleState;
  } catch (error) {
    const uid = auth.currentUser?.uid || null;
    const debug: Record<string, unknown> = {
      teamId,
      uid,
      currentTeamId: typeof window !== "undefined" ? localStorage.getItem("currentTeamId") : null,
    };

    if (uid) {
      try {
        const membershipSnap = await getDoc(doc(db, "teamMembers", uid));
        debug.membershipExists = membershipSnap.exists();
        debug.membership = membershipSnap.exists() ? membershipSnap.data() : null;
      } catch (membershipError) {
        debug.membershipError = membershipError instanceof Error ? membershipError.message : String(membershipError);
      }
    }

    if (typeof window !== "undefined") {
      (window as any).__ADEALO_LIFECYCLE_DEBUG = debug;
    }
    if (isPermissionDeniedError(error)) {
      console.warn("Lifecycle state read blocked by Firestore rules; continuing without lifecycle state", debug);
      return null;
    }
    console.error("Failed to load lifecycle state with debug context", debug, error);
    return null;
  }
};

type TrackCanonicalEventPayload = {
  eventName: string;
  teamId?: string;
  widgetId?: string | null;
  agentId?: string | null;
  sessionId?: string | null;
  dedupeKey?: string | null;
  properties?: Record<string, unknown>;
  occurredAt?: number;
};

export const trackCanonicalEvent = async (payload: TrackCanonicalEventPayload): Promise<void> => {
  const callable = httpsCallable(functions, "trackCanonicalEvent");
  await callable(payload);
};

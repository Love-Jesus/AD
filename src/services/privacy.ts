import { httpsCallable } from "firebase/functions";
import { doc, onSnapshot } from "firebase/firestore";
import { functions, db } from "@/lib/firebase";

export type PrivacySettings = {
  retentionDays: number;
  auditRetentionDays?: number;
  updatedAt?: any;
  updatedBy?: string | null;
};

export const listenToPrivacySettings = (
  teamId: string,
  onNext: (settings: PrivacySettings) => void,
  onError?: (err: Error) => void
) => {
  const ref = doc(db, "teams", teamId, "privacySettings", "default");
  return onSnapshot(
    ref,
    (snap) => {
      const data = (snap.data() || {}) as Partial<PrivacySettings>;
      onNext({
        retentionDays: data.retentionDays ?? 90,
        auditRetentionDays: data.auditRetentionDays ?? 365,
        updatedAt: data.updatedAt,
        updatedBy: data.updatedBy
      });
    },
    (err) => {
      if (onError) onError(err as Error);
    }
  );
};

export const updatePrivacySettings = async (teamId: string, settings: PrivacySettings) => {
  const callable = httpsCallable(functions, "updatePrivacySettings");
  await callable({ teamId, settings });
};

export const deleteUserData = async (teamId: string, email: string) => {
  const callable = httpsCallable(functions, "deleteUserData");
  const result = await callable({ teamId, email });
  return result.data as { success: boolean; deletedConversations?: number; deletedSessions?: number };
};

export const deleteOwnAccount = async () => {
  const callable = httpsCallable(functions, "deleteOwnAccount");
  const result = await callable({});
  return result.data as { success: boolean };
};

export const exportConversation = async (payload: {
  teamId: string;
  widgetId: string;
  sessionId: string;
}) => {
  const callable = httpsCallable(functions, "exportConversation");
  const result = await callable(payload);
  return result.data as { filename: string; content: string };
};

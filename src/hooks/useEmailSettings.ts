import { useCallback, useEffect, useState } from "react";
import { doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { getPrimaryTeamId } from "@/services/getUserTeams";

export type DeliverabilityStatus = {
  spf?: "unknown" | "ok" | "missing";
  dkim?: "unknown" | "ok" | "missing";
  dmarc?: "unknown" | "ok" | "missing";
  lastCheckedAt?: number | null;
};

export type EmailSettings = {
  fromName?: string;
  allowedAliases?: string[];
  defaultAlias?: string;
  signatureHtml?: string;
  signatureText?: string;
  oooEnabled?: boolean;
  oooMessage?: string;
  deliverabilityStatus?: DeliverabilityStatus;
  updatedAt?: any;
  updatedBy?: string | null;
};

const SETTINGS_DOC_ID = "default";

const DEFAULT_STATUS: DeliverabilityStatus = {
  spf: "unknown",
  dkim: "unknown",
  dmarc: "unknown",
  lastCheckedAt: null
};

const DEFAULT_SETTINGS: EmailSettings = {
  fromName: "",
  allowedAliases: [],
  defaultAlias: "",
  signatureHtml: "",
  signatureText: "",
  oooEnabled: false,
  oooMessage: "",
  deliverabilityStatus: DEFAULT_STATUS
};

export const useEmailSettings = () => {
  const { user } = useAuth();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [settings, setSettings] = useState<EmailSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    let mounted = true;

    getPrimaryTeamId()
      .then((id) => {
        if (!mounted) return;
        if (!id) {
          setError("No team selected");
          setLoading(false);
          return;
        }
        setTeamId(id);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err?.message || "Failed to load team");
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (!teamId) return;
    const ref = doc(db, "teams", teamId, "emailSettings", SETTINGS_DOC_ID);
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        const data = (snap.data() || {}) as EmailSettings;
        setSettings({
          ...DEFAULT_SETTINGS,
          ...data,
          deliverabilityStatus: {
            ...DEFAULT_STATUS,
            ...(data.deliverabilityStatus || {})
          }
        });
        setLoading(false);
      },
      (err) => {
        setError(err?.message || "Failed to load email settings");
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [teamId]);

  const saveSettings = useCallback(
    async (updates: Partial<EmailSettings>) => {
      if (!teamId) return;
      const ref = doc(db, "teams", teamId, "emailSettings", SETTINGS_DOC_ID);
      await setDoc(
        ref,
        {
          ...updates,
          updatedAt: serverTimestamp(),
          updatedBy: user?.uid || null
        },
        { merge: true }
      );
    },
    [teamId, user?.uid]
  );

  return { teamId, settings, loading, error, saveSettings };
};

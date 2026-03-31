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
  domain?: string;
  dkimSelector?: string | null;
  checks?: {
    spfHost?: string;
    dmarcHost?: string;
    dkimHosts?: string[];
    spfRecords?: string[];
    dmarcRecords?: string[];
    dkimRecords?: string[];
  };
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

const normalizeMailboxId = (mailboxId?: string | null): string | null => {
  const normalized = (mailboxId || "").trim();
  return normalized || null;
};

export const getMailboxEmailSettingsDocId = (mailboxId?: string | null): string => {
  const normalizedMailboxId = normalizeMailboxId(mailboxId);
  if (!normalizedMailboxId) return SETTINGS_DOC_ID;
  return `mailbox_${normalizedMailboxId}`;
};

const mergeEmailSettings = (base: EmailSettings, override: EmailSettings): EmailSettings => ({
  ...DEFAULT_SETTINGS,
  ...base,
  ...override,
  deliverabilityStatus: {
    ...DEFAULT_STATUS,
    ...(base.deliverabilityStatus || {}),
    ...(override.deliverabilityStatus || {})
  }
});

export const useEmailSettings = (mailboxId?: string | null) => {
  const { user } = useAuth();
  const normalizedMailboxId = normalizeMailboxId(mailboxId);
  const scopedDocId = getMailboxEmailSettingsDocId(normalizedMailboxId);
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
    setLoading(true);
    setError(null);

    const defaultRef = doc(db, "teams", teamId, "emailSettings", SETTINGS_DOC_ID);

    if (scopedDocId === SETTINGS_DOC_ID) {
      const unsubscribe = onSnapshot(
        defaultRef,
        (snap) => {
          const data = (snap.data() || {}) as EmailSettings;
          setSettings(mergeEmailSettings({}, data));
          setLoading(false);
        },
        (err) => {
          setError(err?.message || "Failed to load sending settings");
          setLoading(false);
        }
      );
      return () => unsubscribe();
    }

    const scopedRef = doc(db, "teams", teamId, "emailSettings", scopedDocId);
    let baseSettings: EmailSettings = {};
    let scopedSettings: EmailSettings = {};
    let baseReady = false;
    let scopedReady = false;

    const applyMergedSettings = () => {
      setSettings(mergeEmailSettings(baseSettings, scopedSettings));
      if (baseReady && scopedReady) {
        setLoading(false);
      }
    };

    const unsubscribeDefault = onSnapshot(
      defaultRef,
      (snap) => {
        baseSettings = (snap.data() || {}) as EmailSettings;
        baseReady = true;
        applyMergedSettings();
      },
      (err) => {
        setError(err?.message || "Failed to load default sending settings");
        setLoading(false);
      }
    );

    const unsubscribeScoped = onSnapshot(
      scopedRef,
      (snap) => {
        scopedSettings = (snap.data() || {}) as EmailSettings;
        scopedReady = true;
        applyMergedSettings();
      },
      (err) => {
        setError(err?.message || "Failed to load inbox sending settings");
        setLoading(false);
      }
    );

    return () => {
      unsubscribeDefault();
      unsubscribeScoped();
    };
  }, [scopedDocId, teamId]);

  const saveSettings = useCallback(
    async (updates: Partial<EmailSettings>) => {
      if (!teamId) return;
      const ref = doc(db, "teams", teamId, "emailSettings", scopedDocId);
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
    [scopedDocId, teamId, user?.uid]
  );

  return { teamId, settings, loading, error, saveSettings, scopedDocId };
};

import { useCallback, useEffect, useMemo, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { ChevronRight, Loader2, Mail, ShieldCheck, User, Users } from "lucide-react";
import { db, functions } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { type Team } from "@/services/teams";
import { updateTeamInboxConfiguration } from "@/services/microsoftMail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";
import {
  getConnectionStatus,
  getRoutingEligibilityStatus,
  getSendingIdentityStatus,
  getVisibilityStatus
} from "@/config/inbox-status";

type InboxMode = "team" | "personal";

type MailboxRecord = {
  id: string;
  mailboxAddress: string;
  displayName?: string;
  type?: "shared" | "personal" | "unknown";
  status?: string;
  mailboxAliases?: string[];
  requiredCapabilities?: { read?: boolean; sendAs?: boolean };
};

type SenderAliasEvaluation = {
  valid?: boolean;
  reason?: "ok" | "missing_alias" | "alias_not_on_mailbox" | "send_as_not_granted";
  message?: string;
  alias?: string;
};

type InboxSetupFlowProps = {
  team: Team | null;
  onTeamUpdated: (patch: Partial<Team>) => void;
  onOpenSection?: (sectionId: string) => void;
};

const SETTINGS_DOC_ID = "default";
const PERSONAL_INBOX_SETUP_ENABLED =
  String((import.meta as any)?.env?.VITE_ENABLE_PERSONAL_INBOX_SETUP || "").toLowerCase() === "true";
const mailboxSettingsDocId = (mailboxId?: string | null) => {
  const normalized = (mailboxId || "").trim();
  if (!normalized) return SETTINGS_DOC_ID;
  return `mailbox_${normalized}`;
};

const normalizeEmail = (value: string) => value.trim().toLowerCase();

const sortedMailboxes = (items: MailboxRecord[]) => {
  const typeRank = (type?: string) => {
    if (type === "shared") return 0;
    if (type === "personal") return 1;
    return 2;
  };
  return [...items].sort((a, b) => {
    const diff = typeRank(a.type) - typeRank(b.type);
    if (diff !== 0) return diff;
    return (a.displayName || a.mailboxAddress).localeCompare(b.displayName || b.mailboxAddress);
  });
};

const mailboxTypeLabel = (type?: MailboxRecord["type"]) => {
  if (type === "shared") return "Team Inbox";
  if (type === "personal") return "Personal Inbox";
  return "Mailbox";
};

export function InboxSetupFlow({ team, onTeamUpdated, onOpenSection }: InboxSetupFlowProps) {
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [mode, setMode] = useState<InboxMode>("team");
  const [mailboxes, setMailboxes] = useState<MailboxRecord[]>([]);
  const [selectedMailboxId, setSelectedMailboxId] = useState("");
  const [mailboxAddressInput, setMailboxAddressInput] = useState("");
  const [microsoftConnectionId, setMicrosoftConnectionId] = useState<string | null>(null);
  const [loadingMailboxes, setLoadingMailboxes] = useState(false);
  const [connectingMicrosoft, setConnectingMicrosoft] = useState(false);
  const [testingMailbox, setTestingMailbox] = useState(false);
  const [checkingIdentities, setCheckingIdentities] = useState(false);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [fromName, setFromName] = useState("");
  const [defaultAlias, setDefaultAlias] = useState("");
  const [identityChecks, setIdentityChecks] = useState<Record<string, SenderAliasEvaluation>>({});
  const [teamInboxName, setTeamInboxName] = useState("Support");
  const [teamRoutingMode, setTeamRoutingMode] = useState<"manual" | "default_owner" | "round_robin">("manual");

  const teamId = team?.id || null;
  const setupMode: InboxMode = PERSONAL_INBOX_SETUP_ENABLED ? mode : "team";

  useEffect(() => {
    if (!PERSONAL_INBOX_SETUP_ENABLED && mode !== "team") {
      setMode("team");
    }
  }, [mode]);

  const loadMailboxes = useCallback(async () => {
    if (!teamId) return;
    setLoadingMailboxes(true);
    try {
      const mailboxQuery = query(collection(db, "mailboxes"), where("teamId", "==", teamId));
      const mailboxSnap = await getDocs(mailboxQuery);
      const rows = mailboxSnap.docs.map((snap) => {
        const data = snap.data() as Omit<MailboxRecord, "id">;
        return {
          id: snap.id,
          mailboxAddress: data.mailboxAddress || "",
          displayName: data.displayName || data.mailboxAddress || "",
          type: data.type || "unknown",
          status: data.status || "connected",
          mailboxAliases: Array.isArray(data.mailboxAliases) ? data.mailboxAliases : [],
          requiredCapabilities: data.requiredCapabilities || { read: true, sendAs: false }
        } satisfies MailboxRecord;
      });
      const next = sortedMailboxes(rows);
      setMailboxes(next);

      const preferred = (team?.defaultMailboxId && next.find((box) => box.id === team.defaultMailboxId)) || next[0];
      if (preferred) {
        setSelectedMailboxId(preferred.id);
        setMailboxAddressInput(preferred.mailboxAddress);
      } else {
        setSelectedMailboxId("");
      }
    } finally {
      setLoadingMailboxes(false);
    }
  }, [team?.defaultMailboxId, teamId]);

  const loadEmailSettings = useCallback(async () => {
    if (!teamId) return;
    const defaultRef = doc(db, "teams", teamId, "emailSettings", SETTINGS_DOC_ID);
    const scopedDocId = mailboxSettingsDocId(selectedMailboxId);
    const defaultSnap = await getDoc(defaultRef);
    const defaultSettings = (defaultSnap.data() || {}) as {
      fromName?: string;
      defaultAlias?: string;
    };
    let scopedSettings: { fromName?: string; defaultAlias?: string } = {};
    if (scopedDocId !== SETTINGS_DOC_ID) {
      const scopedSnap = await getDoc(doc(db, "teams", teamId, "emailSettings", scopedDocId));
      scopedSettings = (scopedSnap.data() || {}) as {
        fromName?: string;
        defaultAlias?: string;
      };
    }
    const mergedSettings = {
      ...defaultSettings,
      ...scopedSettings
    };
    setFromName(mergedSettings.fromName || "");
    setDefaultAlias(mergedSettings.defaultAlias || "");
  }, [selectedMailboxId, teamId]);

  useEffect(() => {
    if (!teamId) return;
    void loadMailboxes();
    void loadEmailSettings();
  }, [loadEmailSettings, loadMailboxes, teamId]);

  const selectedMailbox = useMemo(
    () => mailboxes.find((mailbox) => mailbox.id === selectedMailboxId) || null,
    [mailboxes, selectedMailboxId]
  );
  const mailboxOptionsForMode = useMemo(() => {
    if (setupMode === "team") return mailboxes.filter((mailbox) => mailbox.type !== "personal");
    return mailboxes.filter((mailbox) => mailbox.type === "personal");
  }, [mailboxes, setupMode]);
  const selectedMailboxEligible = useMemo(() => {
    if (!selectedMailbox) return false;
    if (setupMode === "team") return selectedMailbox.type !== "personal";
    return selectedMailbox.type === "personal";
  }, [setupMode, selectedMailbox]);
  const mailboxSelectionHint = useMemo(() => {
    if (!selectedMailbox) return "Select a mailbox to continue.";
    if (team?.defaultMailboxId && selectedMailbox.id === team.defaultMailboxId) {
      return "Preselected from your workspace default mailbox.";
    }
    if (mailboxOptionsForMode[0]?.id === selectedMailbox.id) {
      return "Preselected from the first eligible mailbox.";
    }
    return "You changed this mailbox selection.";
  }, [mailboxOptionsForMode, selectedMailbox, team?.defaultMailboxId]);

  useEffect(() => {
    if (mailboxOptionsForMode.length === 0) {
      setSelectedMailboxId("");
      return;
    }
    if (!selectedMailboxEligible) {
      setSelectedMailboxId(mailboxOptionsForMode[0].id);
      setMailboxAddressInput(mailboxOptionsForMode[0].mailboxAddress);
    }
  }, [mailboxOptionsForMode, selectedMailboxEligible]);

  const candidateIdentities = useMemo(() => {
    if (!selectedMailbox) return [];
    const set = new Set<string>();
    const add = (value?: string) => {
      const normalized = normalizeEmail(value || "");
      if (normalized.includes("@")) set.add(normalized);
    };
    add(selectedMailbox.mailboxAddress);
    for (const alias of selectedMailbox.mailboxAliases || []) add(alias);
    return Array.from(set);
  }, [selectedMailbox]);

  const readyIdentities = useMemo(
    () =>
      candidateIdentities.filter((alias) => {
        const evaluation = identityChecks[alias];
        return evaluation?.valid === true;
      }),
    [candidateIdentities, identityChecks]
  );

  useEffect(() => {
    if (readyIdentities.length === 0) {
      setDefaultAlias("");
      return;
    }
    if (!readyIdentities.includes(defaultAlias)) {
      setDefaultAlias(readyIdentities[0]);
    }
  }, [defaultAlias, readyIdentities]);

  const trustedOauthMessage = (
    event: MessageEvent,
    expectedType: "microsoft-oauth",
    popup: Window | null
  ) => {
    const trustedOrigins = new Set([window.location.origin]);
    const configuredFrontend = (import.meta as any)?.env?.VITE_FRONTEND_URL as string | undefined;
    if (configuredFrontend) {
      try {
        trustedOrigins.add(new URL(configuredFrontend).origin);
      } catch {
        // ignored
      }
    }
    if (!trustedOrigins.has(event.origin)) return false;
    if (popup && event.source !== popup) return false;
    if (!event.data || typeof event.data !== "object") return false;
    return (event.data as { type?: string }).type === expectedType;
  };

  const connectMicrosoft = async () => {
    if (!teamId) return;
    setConnectingMicrosoft(true);
    try {
      const getAuthUrl = httpsCallable<
        { teamId: string; mailboxType: "shared" | "personal" },
        { auth_url?: string }
      >(functions, "getMicrosoftAuthUrl");
      const result = await getAuthUrl({ teamId, mailboxType: setupMode === "team" ? "shared" : "personal" });
      const authUrl = result.data?.auth_url;
      if (!authUrl) throw new Error("Missing Microsoft auth URL");

      const popup = window.open(authUrl, "microsoftSetupOAuth", "width=600,height=700");
      if (!popup) {
        throw new Error("Popup blocked. Allow popups to connect Microsoft.");
      }

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          window.removeEventListener("message", handleMessage);
          reject(new Error("Microsoft connection timed out."));
        }, 300000);

        const handleMessage = (event: MessageEvent) => {
          if (!trustedOauthMessage(event, "microsoft-oauth", popup)) return;
          clearTimeout(timeout);
          window.removeEventListener("message", handleMessage);

          const payload = event.data as { error?: string; connection_id?: string };
          if (payload.error) {
            reject(new Error(payload.error));
            return;
          }
          if (payload.connection_id) {
            setMicrosoftConnectionId(payload.connection_id);
          }
          resolve();
        };

        window.addEventListener("message", handleMessage);
      });

      toast({
        title: "Microsoft connected",
        description: "Connection granted. Now choose a mailbox and test access."
      });
    } catch (error: any) {
      toast({
        title: "Could not connect Microsoft",
        description: error?.message || "Try again.",
        type: "error"
      });
    } finally {
      setConnectingMicrosoft(false);
    }
  };

  const testAndConnectMailbox = async () => {
    if (!teamId) return;
    const targetAddress = normalizeEmail(mailboxAddressInput);
    if (!targetAddress) {
      toast({ title: "Mailbox address required", description: "Enter the Outlook mailbox address.", type: "warning" });
      return;
    }
    if (!microsoftConnectionId && !selectedMailboxId) {
      toast({
        title: "Connect Microsoft first",
        description: "Authorize Microsoft before testing mailbox access.",
        type: "warning"
      });
      return;
    }

    setTestingMailbox(true);
    try {
      const testMailbox = httpsCallable<
        {
          teamId: string;
          mailboxAddress: string;
          connectionId?: string | null;
          mailboxId?: string;
          testMode: "draft";
          setAsDefault: boolean;
          mailboxType: "shared" | "personal";
        },
        { mailboxId: string; mailboxAddress: string; type?: "shared" | "personal" }
      >(functions, "testMicrosoftMailbox");

      const result = await testMailbox({
        teamId,
        mailboxAddress: targetAddress,
        connectionId: microsoftConnectionId,
        mailboxId: selectedMailboxId || undefined,
        testMode: "draft",
        setAsDefault: setupMode === "team",
        mailboxType: setupMode === "team" ? "shared" : "personal"
      });

      setSelectedMailboxId(result.data.mailboxId);
      setMailboxAddressInput(result.data.mailboxAddress || targetAddress);
      await loadMailboxes();
      toast({
        title: "Mailbox connected",
        description: `Mailbox saved as ${setupMode === "team" ? "Team Inbox eligible" : "Personal only"}.`
      });
    } catch (error: any) {
      toast({
        title: "Could not connect mailbox",
        description: error?.message || "Check mailbox access and try again.",
        type: "error"
      });
    } finally {
      setTestingMailbox(false);
    }
  };

  const validateIdentities = useCallback(async () => {
    if (!teamId || !selectedMailboxId || candidateIdentities.length === 0) {
      setIdentityChecks({});
      return;
    }
    setCheckingIdentities(true);
    try {
      const validateAlias = httpsCallable<
        { teamId: string; mailboxId: string; alias: string },
        SenderAliasEvaluation
      >(functions, "validateMicrosoftSenderAlias");

      const results = await Promise.all(
        candidateIdentities.map(async (alias) => {
          const response = await validateAlias({ teamId, mailboxId: selectedMailboxId, alias });
          return [alias, response.data] as const;
        })
      );

      setIdentityChecks(Object.fromEntries(results));
    } catch (error: any) {
      toast({
        title: "Identity check failed",
        description: error?.message || "Could not validate sender identities.",
        type: "error"
      });
    } finally {
      setCheckingIdentities(false);
    }
  }, [candidateIdentities, selectedMailboxId, teamId]);

  useEffect(() => {
    if (step !== 3) return;
    void validateIdentities();
  }, [step, validateIdentities]);

  const saveSendingIdentity = async () => {
    if (!teamId) return false;
    if (readyIdentities.length === 0) {
      toast({
        title: "No usable sending identities",
        description: "Resolve Microsoft sending restrictions before continuing.",
        type: "warning"
      });
      return false;
    }

    setSavingIdentity(true);
    try {
      const payload = {
        fromName: fromName.trim() || selectedMailbox?.displayName || "Support",
        allowedAliases: readyIdentities,
        defaultAlias: defaultAlias || readyIdentities[0],
        updatedAt: serverTimestamp(),
        updatedBy: user?.uid || null
      };
      const writes: Promise<unknown>[] = [
        setDoc(doc(db, "teams", teamId, "emailSettings", SETTINGS_DOC_ID), payload, { merge: true })
      ];
      if (selectedMailboxId) {
        writes.push(
          setDoc(
            doc(db, "teams", teamId, "emailSettings", mailboxSettingsDocId(selectedMailboxId)),
            payload,
            { merge: true }
          )
        );
      }
      await Promise.all(writes);
      toast({
        title: "From address saved",
        description: "Outgoing address policy is now configured."
      });
      return true;
    } catch (error: any) {
      toast({
        title: "Could not save from address",
        description: error?.message || "Try again.",
        type: "error"
      });
      return false;
    } finally {
      setSavingIdentity(false);
    }
  };

  const applyVisibilityAndRouting = async () => {
    if (!teamId || !selectedMailbox) return;
    setSavingVisibility(true);
    try {
      const currentInboxes = Array.isArray(team?.teamInboxes) ? [...team.teamInboxes] : [];
      const activeInboxes = currentInboxes.filter((inbox) => inbox?.status !== "invalid");
      let nextActiveInboxes = activeInboxes;

      if (setupMode === "team") {
        if (selectedMailbox.type === "personal") {
          throw new Error("Personal mailbox cannot be used for Team Inbox routing.");
        }
        const existingIndex = activeInboxes.findIndex((inbox) => inbox.mailboxId === selectedMailbox.id);
        const inboxPayload = {
          id: existingIndex >= 0 ? activeInboxes[existingIndex].id : `inbox_${Date.now().toString(36)}`,
          name: teamInboxName.trim() || "Support",
          channelType: "email" as const,
          mailboxId: selectedMailbox.id,
          mailboxAddress: selectedMailbox.mailboxAddress,
          mailboxDisplayName: selectedMailbox.displayName || selectedMailbox.mailboxAddress,
          routingMode: teamRoutingMode,
          defaultAssigneeUserId:
            existingIndex >= 0 ? activeInboxes[existingIndex].defaultAssigneeUserId || "" : ""
        };
        if (existingIndex >= 0) {
          nextActiveInboxes[existingIndex] = inboxPayload;
        } else {
          nextActiveInboxes = [...activeInboxes, inboxPayload];
        }
      } else {
        nextActiveInboxes = activeInboxes.filter((inbox) => inbox.mailboxId !== selectedMailbox.id);
      }

      const response = await updateTeamInboxConfiguration({
        teamId,
        defaultMailboxId: setupMode === "team" ? selectedMailbox.id : undefined,
        teamInboxes: nextActiveInboxes.map((inbox) => ({
          id: inbox.id,
          name: inbox.name,
          channelType: inbox.channelType || "email",
          mailboxId: inbox.mailboxId,
          mailboxAddress: inbox.mailboxAddress,
          mailboxDisplayName: inbox.mailboxDisplayName,
          routingMode: inbox.routingMode || "manual",
          defaultAssigneeUserId: inbox.defaultAssigneeUserId || ""
        }))
      });
      onTeamUpdated({
        ...(setupMode === "team"
          ? { defaultMailboxId: response.defaultMailboxId || selectedMailbox.id }
          : {}),
        teamInboxes: response.teamInboxes as Team["teamInboxes"]
      });

      toast({
        title: "Inbox setup complete",
        description:
          setupMode === "team"
            ? "Team Inbox routing is configured and ready."
            : "Personal mailbox is configured as Personal only."
      });
    } catch (error: any) {
      toast({
        title: "Could not apply setup",
        description: error?.message || "Try again.",
        type: "error"
      });
    } finally {
      setSavingVisibility(false);
    }
  };

  const connectionStatus = getConnectionStatus(Boolean(selectedMailbox), selectedMailbox?.status);
  const currentVisibilityStatus = selectedMailbox ? getVisibilityStatus(selectedMailbox?.type || null) : null;
  const currentRoutingStatus = selectedMailbox ? getRoutingEligibilityStatus(selectedMailbox?.type || null) : null;
  const plannedVisibilityStatus = setupMode === "team" ? getVisibilityStatus("shared") : getVisibilityStatus("personal");
  const plannedRoutingStatus = setupMode === "team" ? getRoutingEligibilityStatus("shared") : getRoutingEligibilityStatus("personal");
  const setupSummaryVisibility = setupMode === "team" ? "Team Inbox planned" : "Personal only planned";
  const setupSummaryStrip = (
    <div className="rounded-lg border border-white/10 bg-white/5 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Setup summary</p>
      <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-300">
        <span className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5">
          <span className="font-semibold text-slate-100">Connection:</span> {selectedMailbox?.mailboxAddress || "Not selected"}
        </span>
        <span className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5">
          <span className="font-semibold text-slate-100">From address:</span> {defaultAlias || "Not selected"}
        </span>
        <span className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5">
          <span className="font-semibold text-slate-100">Visibility:</span> {setupSummaryVisibility}
        </span>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Guided Inbox Setup</CardTitle>
          <CardDescription>
            One flow for Connection, From Address, and Visibility. Team Inbox is default for support.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 md:grid-cols-4">
              {[
                { index: 1, label: PERSONAL_INBOX_SETUP_ENABLED ? "Choose type" : "Confirm type" },
                { index: 2, label: "Connect Outlook" },
                { index: 3, label: "From address" },
                { index: 4, label: "Visibility & routing" }
              ].map((item) => (
              <button
                key={item.index}
                type="button"
                onClick={() => setStep(item.index as 1 | 2 | 3 | 4)}
                className={`rounded-lg border px-3 py-2 text-left text-sm ${
                  step === item.index ? "border-emerald-400/60 bg-emerald-500/10" : "border-white/10 bg-white/5"
                }`}
              >
                <div className="text-xs text-slate-400">Step {item.index}</div>
                <div className="text-slate-100">{item.label}</div>
              </button>
            ))}
          </div>
          {setupSummaryStrip}
        </CardContent>
      </Card>

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>{PERSONAL_INBOX_SETUP_ENABLED ? "Step 1: Choose Inbox Type" : "Step 1: Confirm Team Inbox"}</CardTitle>
            <CardDescription>
              {PERSONAL_INBOX_SETUP_ENABLED
                ? "Team Inbox is default for support. Personal Inbox stays personal only."
                : "Team Inbox is the primary setup for support and shared team ownership."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className={`grid gap-3 ${PERSONAL_INBOX_SETUP_ENABLED ? "md:grid-cols-2" : "md:grid-cols-1"}`}>
              <button
                type="button"
                onClick={() => setMode("team")}
                className={`w-full rounded-lg border p-4 text-left ${setupMode === "team" ? "border-emerald-400/50 bg-emerald-500/10" : "border-white/10 bg-white/5"}`}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                  <Users className="h-4 w-4" />
                  Team Inbox
                </div>
                <p className="mt-1 text-xs text-slate-300">Shared ownership, team visibility, Team Inbox routing and filtering.</p>
              </button>
              {PERSONAL_INBOX_SETUP_ENABLED && (
                <button
                  type="button"
                  onClick={() => setMode("personal")}
                  className={`w-full rounded-lg border p-4 text-left ${setupMode === "personal" ? "border-amber-400/50 bg-amber-500/10" : "border-white/10 bg-white/5"}`}
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                    <User className="h-4 w-4" />
                    Personal Inbox
                  </div>
                  <p className="mt-1 text-xs text-slate-300">Personal ownership. Not eligible for Team Inbox routing.</p>
                </button>
              )}
            </div>
            {!PERSONAL_INBOX_SETUP_ENABLED && (
              <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
                Personal Inbox setup is disabled in this launch mode. Use Team Inbox for shared support operations.
              </div>
            )}
            <div className="rounded-lg border border-white/10 bg-white/5 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Current selection</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge variant={plannedVisibilityStatus.tone}>{plannedVisibilityStatus.label}</Badge>
                <Badge variant={plannedRoutingStatus.tone}>{plannedRoutingStatus.label}</Badge>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {PERSONAL_INBOX_SETUP_ENABLED
                  ? "You can switch inbox type any time before Apply setup."
                  : "Team Inbox is fixed for this setup flow."}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">What this setup configures</p>
              <div className="mt-2 space-y-1">
                <p><span className="font-semibold text-slate-100">Connection:</span> Which Outlook mailbox Microsoft granted access to.</p>
                <p><span className="font-semibold text-slate-100">From address:</span> Which address customers see on outgoing email.</p>
                <p><span className="font-semibold text-slate-100">Visibility:</span> Who can use it and whether it is Team Inbox routable.</p>
              </div>
            </div>
            <div className="pt-2">
              <Button onClick={() => setStep(2)}>
                Continue <ChevronRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Step 2: Connect Outlook</CardTitle>
            <CardDescription>Authorize Microsoft, then test and save the mailbox for this inbox type.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Current status</p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={connectionStatus.tone}>{connectionStatus.label}</Badge>
                {currentVisibilityStatus && <Badge variant={currentVisibilityStatus.tone}>{currentVisibilityStatus.label}</Badge>}
                {currentRoutingStatus && <Badge variant={currentRoutingStatus.tone}>{currentRoutingStatus.label}</Badge>}
                {!selectedMailbox && <Badge variant="secondary">No mailbox selected</Badge>}
              </div>
            </div>
            <p className="text-xs text-slate-400">{connectionStatus.description}</p>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Planned setup</p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={plannedVisibilityStatus.tone}>{plannedVisibilityStatus.label}</Badge>
                <Badge variant={plannedRoutingStatus.tone}>{plannedRoutingStatus.label}</Badge>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void connectMicrosoft()} disabled={connectingMicrosoft}>
                {connectingMicrosoft && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Connect Microsoft
              </Button>
              {onOpenSection && (
                <Button variant="outline" onClick={() => onOpenSection("integrations")}>
                  Open integrations
                </Button>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="setup-mailbox-address">Mailbox address</Label>
                <Input
                  id="setup-mailbox-address"
                  value={mailboxAddressInput}
                  onChange={(event) => setMailboxAddressInput(event.target.value)}
                  placeholder={setupMode === "team" ? "support@company.com" : "john@company.com"}
                />
              </div>
              <div className="space-y-2">
                <Label>Available connected mailboxes</Label>
                <Select
                  value={selectedMailboxId}
                  onValueChange={setSelectedMailboxId}
                  disabled={loadingMailboxes || mailboxOptionsForMode.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={loadingMailboxes ? "Loading..." : "Select connected mailbox"} />
                  </SelectTrigger>
                  <SelectContent>
                    {mailboxOptionsForMode.map((mailbox) => (
                      <SelectItem key={mailbox.id} value={mailbox.id}>
                        {(mailbox.displayName || mailbox.mailboxAddress).trim()} ({mailboxTypeLabel(mailbox.type)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-slate-400">{mailboxSelectionHint}</p>
                {mailboxOptionsForMode.length === 0 && !loadingMailboxes && (
                  <p className="text-xs text-amber-300">
                    {setupMode === "team"
                      ? "No Team Inbox mailboxes found. Connect a Team Inbox mailbox in Outlook."
                      : "No Personal Inbox mailboxes found. Connect your personal work mailbox."}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void testAndConnectMailbox()} disabled={testingMailbox}>
                {testingMailbox && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Test and save mailbox
              </Button>
              <Button
                variant="outline"
                onClick={() => setStep(3)}
                disabled={!selectedMailbox || !selectedMailboxEligible}
              >
                Continue to from address
              </Button>
            </div>
            {!selectedMailboxEligible && selectedMailbox && (
              <p className="text-xs text-amber-300">
                {setupMode === "team"
                  ? "Team Inbox requires a Team Inbox mailbox. This selected mailbox is Personal Inbox."
                  : "Personal Inbox requires a Personal Inbox mailbox. This selected mailbox is Team Inbox."}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Step 3: Choose From Address</CardTitle>
            <CardDescription>Customers see this address in outbound email. Status comes from Microsoft capability checks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-slate-400">This is the email customers will see when your team replies.</p>
            <div className="space-y-2">
              <Label htmlFor="setup-from-name">From name</Label>
              <Input
                id="setup-from-name"
                value={fromName}
                onChange={(event) => setFromName(event.target.value)}
                placeholder="Support Team"
              />
              <p className="text-xs text-slate-400">
                If blank, we will use the mailbox display name automatically.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Available from addresses</Label>
                <Button size="sm" variant="outline" onClick={() => void validateIdentities()} disabled={checkingIdentities}>
                  {checkingIdentities && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                  Re-check
                </Button>
              </div>
              <div className="space-y-2">
                {candidateIdentities.map((alias) => {
                  const evaluation = identityChecks[alias] || {};
                  const status = getSendingIdentityStatus(evaluation);
                  return (
                    <div key={alias} className="rounded-lg border border-white/10 bg-white/5 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm text-slate-100">{alias}</span>
                        <Badge variant={status.tone}>{status.label}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{evaluation.message || status.description}</p>
                    </div>
                  );
                })}
                {candidateIdentities.length === 0 && (
                  <p className="text-xs text-slate-400">No addresses detected yet. Connect and test a mailbox first.</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Default from address</Label>
              <Select value={defaultAlias} onValueChange={setDefaultAlias} disabled={readyIdentities.length === 0}>
                <SelectTrigger>
                  <SelectValue placeholder="Select ready from address" />
                </SelectTrigger>
                <SelectContent>
                  {readyIdentities.map((alias) => (
                    <SelectItem key={alias} value={alias}>
                      {alias}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-slate-400">
                {readyIdentities.length === 0
                  ? "Select a mailbox first to detect ready addresses."
                  : defaultAlias === readyIdentities[0]
                  ? "Preselected from the first Ready to send from address."
                  : "You changed the default from address."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={async () => {
                  const saved = await saveSendingIdentity();
                  if (saved) setStep(4);
                }}
                disabled={savingIdentity}
              >
                {savingIdentity && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save and continue
              </Button>
              <Button variant="outline" onClick={() => setStep(2)}>
                Back
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle>Step 4: Set Visibility and Routing</CardTitle>
            <CardDescription>
              {PERSONAL_INBOX_SETUP_ENABLED
                ? "Decide whether this mailbox is team-routable or Personal only."
                : "Set shared Team Inbox visibility and routing for this mailbox."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-white/10 bg-white/5 p-3">
              <div className="flex items-center gap-2 text-sm text-slate-100">
                <Mail className="h-4 w-4" />
                {selectedMailbox?.displayName || selectedMailbox?.mailboxAddress || "No mailbox selected"}
              </div>
              {!selectedMailbox && (
                <p className="mt-2 text-xs text-amber-300">
                  Mailbox not selected yet. Go back to Step 2 and choose a mailbox.
                </p>
              )}
              <div className="mt-2 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Current status</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={connectionStatus.tone}>{connectionStatus.label}</Badge>
                  {currentVisibilityStatus && <Badge variant={currentVisibilityStatus.tone}>{currentVisibilityStatus.label}</Badge>}
                  {currentRoutingStatus && <Badge variant={currentRoutingStatus.tone}>{currentRoutingStatus.label}</Badge>}
                </div>
              </div>
              <div className="mt-3 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Planned visibility</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={plannedVisibilityStatus.tone}>{plannedVisibilityStatus.label}</Badge>
                  <Badge variant={plannedRoutingStatus.tone}>{plannedRoutingStatus.label}</Badge>
                </div>
              </div>
            </div>

            {setupMode === "team" ? (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="setup-team-inbox-name">Team inbox name</Label>
                  <Input
                    id="setup-team-inbox-name"
                    value={teamInboxName}
                    onChange={(event) => setTeamInboxName(event.target.value)}
                    placeholder="Support"
                  />
                  <p className="text-xs text-slate-400">
                    Default name is Support. Rename it before apply if needed.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Routing mode</Label>
                  <Select value={teamRoutingMode} onValueChange={(value) => setTeamRoutingMode(value as "manual" | "default_owner" | "round_robin")}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">Manual</SelectItem>
                      <SelectItem value="default_owner">Default owner</SelectItem>
                      <SelectItem value="round_robin">Round robin</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-slate-400">
                    Default routing mode is Manual.
                  </p>
                </div>
                <p className="text-xs text-slate-400">
                  Team Inbox is shared ownership and appears in Team Inbox filters.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                Personal Inbox stays Personal only. It will not be eligible for Team Inbox routing.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void applyVisibilityAndRouting()} disabled={savingVisibility || !selectedMailbox}>
                {savingVisibility && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Apply setup
              </Button>
              <Button variant="outline" onClick={() => setStep(3)}>
                Back
              </Button>
              <Button variant="ghost" onClick={() => onOpenSection?.("channels-team-inboxes")}>
                Team Inbox settings
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="flex items-start gap-2 p-4 text-xs text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-slate-300" />
          {PERSONAL_INBOX_SETUP_ENABLED
            ? "This guided flow enforces the inbox model: Team Inbox is best for shared routing, Personal Inbox stays Personal only, from address is checked against Microsoft capability, and routing context is frozen at ingest."
            : "This guided flow enforces the Team Inbox model: shared routing first, Microsoft capability checks for from address, and routing context frozen at ingest."}
        </CardContent>
      </Card>
    </div>
  );
}

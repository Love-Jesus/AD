import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle, Loader2, Send } from "lucide-react";
import { doc, setDoc, getDoc, collection, query, where, getDocs } from "firebase/firestore";
import { db, functions } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { httpsCallable } from "firebase/functions";
import { toast } from "@/components/ui/use-toast";
import { getConnectionStatus, getRoutingEligibilityStatus, getVisibilityStatus } from "@/config/inbox-status";
import { useNavigate } from "react-router-dom";
import { mapEmailSendError, toUserFacingEmailSendMessage } from "@/services/email-error-map";

interface SlackChannel {
  id: string;
  name: string;
}

interface MailboxRecord {
  id: string;
  mailboxAddress: string;
  displayName?: string;
  type?: "shared" | "personal";
  status?: string;
  connectionIds?: string[];
  requiredCapabilities?: {
    read: boolean;
    sendAs: boolean;
  };
}

const INTEGRATION_ICONS = {
  gmail: "/assets/GMAIL.webp",
  microsoft: "/assets/Microsoft.svg",
  slack: "/assets/Slack.svg",
} as const;

export function IntegrationsSettings() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [teamId, setTeamId] = useState<string | null>(null);
  
  // Google Calendar state
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleConnecting, setGoogleConnecting] = useState(false);

  // Team calendar provider state
  const [calendarProvider, setCalendarProvider] = useState<'none' | 'google' | 'microsoft'>('none');
  const [calendarConnectionId, setCalendarConnectionId] = useState<string | null>(null);
  const [calendarConnecting, setCalendarConnecting] = useState(false);
  
  // Slack state
  const [slackConnected, setSlackConnected] = useState(false);
  const [slackConnecting, setSlackConnecting] = useState(false);
  const [slackChannels, setSlackChannels] = useState<SlackChannel[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<string>("");
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [slackTeamName, setSlackTeamName] = useState<string>("");
  const [slackConnectionId, setSlackConnectionId] = useState<string | null>(null);

  // Microsoft Shared Inbox state
  const [microsoftConnecting, setMicrosoftConnecting] = useState(false);
  const [microsoftConnectionId, setMicrosoftConnectionId] = useState<string | null>(null);
  const [mailboxAddress, setMailboxAddress] = useState("");
  const [mailboxStatus, setMailboxStatus] = useState<string>("");
  const [mailboxId, setMailboxId] = useState<string | null>(null);
  const [mailboxConnectionCount, setMailboxConnectionCount] = useState<number>(0);
  const [mailboxType, setMailboxType] = useState<"shared" | "personal" | "unknown">("unknown");
  const [testingMailbox, setTestingMailbox] = useState(false);
  const [sendTestRunning, setSendTestRunning] = useState(false);
  
  const [loading, setLoading] = useState(true);
  const notify = useCallback((message: string) => {
    toast({
      title: "Integration update",
      description: message,
      type: "warning"
    });
  }, []);

  const loadSlackChannels = useCallback(async (teamId: string, connectionId: string) => {
    setLoadingChannels(true);
    try {
      console.log('🔍 Loading Slack channels via Cloud Function...');
      
      const getChannels = httpsCallable(functions, 'getSlackChannels');
      const result = await getChannels({ teamId, connectionId });
      const data = result.data as { channels: SlackChannel[] };
      
      console.log('✅ Channels loaded:', data.channels);
      setSlackChannels(data.channels);
      
      if (data.channels.length === 0) {
        notify('No public channels found. All your channels might be private or archived.');
      }
    } catch (err: any) {
      console.error("❌ Error loading channels:", err);
      notify(`Failed to load channels: ${err.message}`);
    } finally {
      setLoadingChannels(false);
    }
  }, [notify]);

  const isTrustedOAuthMessage = (
    event: MessageEvent,
    expectedType: "google-oauth" | "slack-oauth" | "microsoft-oauth",
    popup: Window | null
  ) => {
    const trustedOrigins = new Set([window.location.origin]);
    const configuredFrontend = (import.meta as any)?.env?.VITE_FRONTEND_URL as string | undefined;
    if (configuredFrontend) {
      try {
        trustedOrigins.add(new URL(configuredFrontend).origin);
      } catch {
        // Ignore invalid configured frontend origin.
      }
    }
    if (!trustedOrigins.has(event.origin)) return false;
    if (popup && event.source !== popup) return false;
    if (!event.data || typeof event.data !== "object") return false;
    return (event.data as { type?: string }).type === expectedType;
  };

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    
    const init = async () => {
      try {
        const primaryTeam = await getPrimaryTeamId();
        setTeamId(primaryTeam);
        
        const snap = await getDoc(doc(db, "teams", primaryTeam));
        const data = snap.data();
        
        // Calendar provider + connection
        const provider = (data?.calendarProvider || "none") as 'none' | 'google' | 'microsoft';
        setCalendarProvider(provider);
        setCalendarConnectionId(data?.calendarConnectionId || null);
        setGoogleConnected(!!data?.calendarConnectionId && provider === 'google');
        
        // Check Slack
        const slackConnId = data?.slack_connection_id || null;
        if (data?.slack_connected || slackConnId) {
          setSlackConnected(true);
          setSlackConnectionId(slackConnId);
          setSelectedChannel(data?.slack_channel_id || "");
          setSlackTeamName(data?.slack_team_name || "");
          if (slackConnId) {
            await loadSlackChannels(primaryTeam, slackConnId);
          }
        }
        
        // Load Microsoft shared mailbox (if any)
        try {
          const mailboxQuery = query(
            collection(db, "mailboxes"),
            where("teamId", "==", primaryTeam)
          );
          const mailboxSnap = await getDocs(mailboxQuery);
          if (!mailboxSnap.empty) {
            const defaultMailboxId = typeof data?.defaultMailboxId === "string" ? data.defaultMailboxId.trim() : "";
            const selectedDocByDefault = defaultMailboxId
              ? mailboxSnap.docs.find((docItem) => {
                  const mailbox = docItem.data() as MailboxRecord;
                  return docItem.id === defaultMailboxId && mailbox.type === "shared";
                }) || null
              : null;
            const firstSharedDoc = mailboxSnap.docs.find((docItem) => {
              const mailbox = docItem.data() as MailboxRecord;
              return mailbox.type === "shared";
            }) || null;
            const selectedDoc = selectedDocByDefault || firstSharedDoc || mailboxSnap.docs[0];
            const mailboxData = selectedDoc.data() as MailboxRecord;
            setMailboxId(selectedDoc.id);
            setMailboxAddress(mailboxData.mailboxAddress || "");
            setMailboxStatus(mailboxData.status || "connected");
            setMailboxConnectionCount(mailboxData.connectionIds?.length || 1);
            setMailboxType(mailboxData.type || "unknown");
          }
        } catch (mailboxError) {
          console.error("Failed to load mailboxes:", mailboxError);
        }
      } catch (err) {
        console.error("Failed to initialize:", err);
      } finally {
        setLoading(false);
      }
    };
    
    init();
  }, [loadSlackChannels, user]);

  const connectGoogle = async () => {
    if (!teamId) {
      notify("No team selected");
      return;
    }

    setGoogleConnecting(true);
    try {
      const getAuthUrl = httpsCallable(functions, "getGoogleAuthUrl");
      const result = await getAuthUrl({ teamId });
      const data = result.data as { auth_url?: string };
      const auth_url = data.auth_url;

      if (!auth_url) {
        throw new Error("Missing auth URL");
      }

      const popup = window.open(auth_url, "googleOAuth", "width=600,height=700");
      
      if (!popup) {
        notify("Popup blocked. Please allow popups for this site.");
        setGoogleConnecting(false);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        if (!isTrustedOAuthMessage(event, "google-oauth", popup)) return;

        window.removeEventListener('message', handleMessage);

        if (event.data.error) {
          console.error("OAuth error:", event.data.error);
          notify("Failed to connect Google Calendar: " + event.data.error);
          setGoogleConnecting(false);
          return;
        }

        if (event.data.connection_id) {
          try {
            console.log('Saving calendar connection to Firestore for team:', teamId);
            await setDoc(
              doc(db, "teams", teamId),
              { calendarProvider: "google", calendarConnectionId: event.data.connection_id },
              { merge: true }
            );
            console.log('Calendar connection saved successfully');
            setGoogleConnected(true);
            setCalendarProvider("google");
            setCalendarConnectionId(event.data.connection_id);
          } catch (err) {
            console.error("Failed to save calendar connection:", err);
            notify("Failed to save calendar connection");
          }
        }
        
        setGoogleConnecting(false);
      };

      window.addEventListener('message', handleMessage);

      const timeout = setTimeout(() => {
        window.removeEventListener('message', handleMessage);
        console.log('OAuth timeout - no message received');
        setGoogleConnecting(false);
      }, 300000);

      return () => {
        clearTimeout(timeout);
        window.removeEventListener('message', handleMessage);
      };

    } catch (err) {
      console.error(err);
      notify("Failed to connect Google Calendar");
      setGoogleConnecting(false);
    }
  };

  const connectSlack = async () => {
    if (!teamId) {
      notify("No team selected");
      return;
    }

    setSlackConnecting(true);
    try {
      const getAuthUrl = httpsCallable(functions, "getSlackAuthUrl");
      const result = await getAuthUrl({ teamId });
      const data = result.data as { auth_url?: string };
      const auth_url = data.auth_url;

      if (!auth_url) {
        throw new Error("Missing auth URL");
      }

      const popup = window.open(auth_url, "slackOAuth", "width=600,height=700");
      
      if (!popup) {
        notify("Popup blocked. Please allow popups for this site.");
        setSlackConnecting(false);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        if (!isTrustedOAuthMessage(event, "slack-oauth", popup)) return;

        window.removeEventListener('message', handleMessage);

        if (event.data.error) {
          console.error("Slack OAuth error:", event.data.error);
          notify("Failed to connect Slack: " + event.data.error);
          setSlackConnecting(false);
          return;
        }

        const connectionId = event.data.connection_id as string | undefined;
        if (connectionId) {
          try {
            const snap = await getDoc(doc(db, "teams", teamId));
            const teamData = snap.data() || {};
            setSlackConnected(true);
            setSlackConnectionId(connectionId);
            setSlackTeamName(teamData.slack_team_name || "");
            setSelectedChannel(teamData.slack_channel_id || "");
            await loadSlackChannels(teamId, connectionId);
          } catch (err) {
            console.error("Failed to refresh Slack data:", err);
          }
        } else {
          console.warn("Slack OAuth completed without connection_id");
        }
        
        setSlackConnecting(false);
      };

      window.addEventListener('message', handleMessage);

      const timeout = setTimeout(() => {
        window.removeEventListener('message', handleMessage);
        console.log('Slack OAuth timeout - no message received');
        setSlackConnecting(false);
      }, 300000);

      return () => {
        clearTimeout(timeout);
        window.removeEventListener('message', handleMessage);
      };

    } catch (err) {
      console.error(err);
      notify("Failed to connect Slack");
      setSlackConnecting(false);
    }
  };

  const connectMicrosoftSharedInbox = async () => {
    if (!teamId) {
      notify("No team selected");
      return;
    }

    setMicrosoftConnecting(true);
    try {
      const getAuthUrl = httpsCallable(functions, "getMicrosoftAuthUrl");
      const result = await getAuthUrl({ teamId, mailboxType: "shared" });
      const data = result.data as { auth_url?: string };
      const authUrl = data.auth_url;

      if (!authUrl) {
        throw new Error("Missing auth URL");
      }

      const popup = window.open(authUrl, "microsoftOAuth", "width=600,height=700");

      if (!popup) {
        notify("Popup blocked. Please allow popups for this site.");
        setMicrosoftConnecting(false);
        return;
      }

      const handleMessage = (event: MessageEvent) => {
        if (!isTrustedOAuthMessage(event, "microsoft-oauth", popup)) return;
        window.removeEventListener("message", handleMessage);

        if (event.data.error) {
          console.error("Microsoft OAuth error:", event.data.error);
          notify("Failed to connect Microsoft: " + event.data.error);
          setMicrosoftConnecting(false);
          return;
        }

        if (event.data.connection_id) {
          setMicrosoftConnectionId(event.data.connection_id);
        }

        setMicrosoftConnecting(false);
      };

      window.addEventListener("message", handleMessage);

      const timeout = setTimeout(() => {
        window.removeEventListener("message", handleMessage);
        setMicrosoftConnecting(false);
      }, 300000);

      return () => {
        clearTimeout(timeout);
        window.removeEventListener("message", handleMessage);
      };
    } catch (err: any) {
      console.error("Microsoft connect error:", err);
      notify("Failed to connect Microsoft");
      setMicrosoftConnecting(false);
    }
  };

  const connectMicrosoftCalendar = async () => {
    if (!teamId) {
      notify("No team selected");
      return;
    }

    setCalendarConnecting(true);
    try {
      const getAuthUrl = httpsCallable(functions, "getMicrosoftAuthUrl");
      const result = await getAuthUrl({ teamId, includeCalendar: true });
      const data = result.data as { auth_url?: string };
      const authUrl = data.auth_url;

      if (!authUrl) {
        throw new Error("Missing auth URL");
      }

      const popup = window.open(authUrl, "microsoftCalendarOAuth", "width=600,height=700");

      if (!popup) {
        notify("Popup blocked. Please allow popups for this site.");
        setCalendarConnecting(false);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        if (!isTrustedOAuthMessage(event, "microsoft-oauth", popup)) return;
        window.removeEventListener("message", handleMessage);

        if (event.data.error) {
          console.error("Microsoft OAuth error:", event.data.error);
          notify("Failed to connect Microsoft Calendar: " + event.data.error);
          setCalendarConnecting(false);
          return;
        }

        if (event.data.connection_id) {
          await setDoc(
            doc(db, "teams", teamId),
            { calendarProvider: "microsoft", calendarConnectionId: event.data.connection_id },
            { merge: true }
          );
          setCalendarProvider("microsoft");
          setCalendarConnectionId(event.data.connection_id);
        }

        setCalendarConnecting(false);
      };

      window.addEventListener("message", handleMessage);

      const timeout = setTimeout(() => {
        window.removeEventListener("message", handleMessage);
        setCalendarConnecting(false);
      }, 300000);

      return () => {
        clearTimeout(timeout);
        window.removeEventListener("message", handleMessage);
      };
    } catch (err: any) {
      console.error("Microsoft calendar connect error:", err);
      notify("Failed to connect Microsoft Calendar");
      setCalendarConnecting(false);
    }
  };

  const testMicrosoftMailboxAccess = async (mode: "draft" | "send_self" = "draft") => {
    if (!teamId) {
      notify("No team selected");
      return;
    }

    if (!mailboxAddress.trim()) {
      notify("Please enter a mailbox address");
      return;
    }

    if (!microsoftConnectionId && !mailboxId) {
      notify("Please connect Microsoft first");
      return;
    }

    if (mode === "draft") {
      setTestingMailbox(true);
    } else {
      setSendTestRunning(true);
    }

    try {
      const testMailbox = httpsCallable(functions, "testMicrosoftMailbox");
      const result = await testMailbox({
        teamId,
        mailboxAddress: mailboxAddress.trim(),
        connectionId: microsoftConnectionId,
        mailboxId,
        testMode: mode,
        setAsDefault: false,
        mailboxType: "shared"
      });
      const data = result.data as {
        mailboxId: string;
        status: string;
        type?: "shared" | "personal";
        connectionCount: number;
        mailboxAddress: string;
        requiredCapabilities: { read: boolean; sendAs: boolean };
      };

      setMailboxId(data.mailboxId);
      setMailboxStatus(data.status || "connected");
      setMailboxConnectionCount(data.connectionCount || 1);
      setMailboxType(data.type || "unknown");
      setMailboxAddress(data.mailboxAddress || mailboxAddress.trim());

      if (data.status === "needs_admin") {
        notify("Mailbox connected, but Send As permissions are missing. Ask your admin to grant Send As.");
      }
    } catch (err: any) {
      console.error("Mailbox test failed:", err);
      const mapped = mapEmailSendError(err);
      if (mode === "send_self") {
        notify(toUserFacingEmailSendMessage(mapped));
      } else {
        notify(err?.message || "Could not complete mailbox access test. Verify mailbox access and try again.");
      }
    } finally {
      setTestingMailbox(false);
      setSendTestRunning(false);
    }
  };

  const updateSlackChannel = async (channelId: string) => {
    if (!teamId) return;
    
    try {
      const channelName = slackChannels.find(ch => ch.id === channelId)?.name || "";
      
      await setDoc(
        doc(db, "teams", teamId),
        { 
          slack_channel_id: channelId,
          slack_channel_name: channelName,
        },
        { merge: true }
      );
      
      setSelectedChannel(channelId);
      console.log('Channel updated to:', channelName);
    } catch (err) {
      console.error("Failed to update channel:", err);
      notify("Failed to update channel");
    }
  };

  const sendTestMessage = async () => {
    if (!teamId || !selectedChannel) return;
    
    setTesting(true);
    try {
      const connectionId = slackConnectionId;
      if (!connectionId) {
        notify("No Slack connection found");
        return;
      }

      console.log('📤 Sending test message via Cloud Function...');
      
      const sendMessage = httpsCallable(functions, 'sendSlackMessage');
      await sendMessage({
        teamId,
        connectionId,
        channel: selectedChannel,
        text: "🎉 Test message from Adealo! Your Slack integration is working perfectly.",
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: "*🎉 Test Message*\n\nYour Slack integration is working perfectly! You'll receive notifications here."
            }
          }
        ]
      });

      console.log('✅ Test message sent');
      toast({
        title: "Test message sent",
        description: "Check your Slack channel.",
        type: "success"
      });
    } catch (err: any) {
      console.error("❌ Error sending test message:", err);
      notify(`Failed to send test message: ${err.message}`);
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  const mailboxConnected = !!mailboxId;
  const mailboxHealthy = mailboxConnectionCount >= 2;
  const connectionStatus = getConnectionStatus(mailboxConnected, mailboxStatus || null);
  const visibilityStatus = getVisibilityStatus(mailboxType);
  const routingEligibilityStatus = getRoutingEligibilityStatus(mailboxType);
  const sendAsStatusLabel =
    !mailboxConnected ? "Not tested" : mailboxStatus === "needs_admin" ? "Needs admin action" : "Ready";
  const calendarConnected =
    calendarProvider === "google" ? googleConnected && !!calendarConnectionId : !!calendarConnectionId;

  const handleCalendarProviderChange = async (value: 'none' | 'google' | 'microsoft') => {
    setCalendarProvider(value);
    if (!teamId) return;

    if (value === "none") {
      await setDoc(
        doc(db, "teams", teamId),
        { calendarProvider: "none", calendarConnectionId: null },
        { merge: true }
      );
      setCalendarConnectionId(null);
      setGoogleConnected(false);
      return;
    }

    await setDoc(
      doc(db, "teams", teamId),
      { calendarProvider: value, calendarConnectionId: null },
      { merge: true }
    );
    setCalendarConnectionId(null);
    setGoogleConnected(false);

    if (value === "microsoft") {
      setGoogleConnected(false);
    }
  };

  const calendarIcon = calendarProvider === "microsoft" ? INTEGRATION_ICONS.microsoft : INTEGRATION_ICONS.gmail;
  const calendarLabel = calendarProvider === "microsoft" ? "Microsoft Calendar" : "Gmail Calendar";

  return (
    <div className="space-y-6">
      {/* Microsoft Inbox Connection */}
      <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a2030] text-slate-200">
              <img src={INTEGRATION_ICONS.microsoft} alt="Microsoft" className="h-6 w-6 object-contain" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">Microsoft connection health</h4>
              <p className="text-xs text-slate-400">
                Primary onboarding is in Inbox setup.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Use this page for connection status, permissions checks, reconnects, and test diagnostics.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-2 h-7 px-2 text-xs text-slate-300 hover:text-white"
                onClick={() => navigate("/settings?section=channels-inbox-setup")}
              >
                Open Inbox setup
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {mailboxType !== "unknown" && mailboxConnected && (
              <Badge variant="outline" className="border-white/10 text-xs text-slate-300">
                {visibilityStatus.label}
              </Badge>
            )}
            {mailboxConnected && (
              <>
                <Badge variant={connectionStatus.tone} className="gap-1 text-xs">
                  <CheckCircle className="h-3 w-3" />
                  {connectionStatus.label}
                </Badge>
                <Badge variant={routingEligibilityStatus.tone} className="text-xs">
                  {routingEligibilityStatus.label}
                </Badge>
                {mailboxHealthy ? (
                  <Badge className="border border-white/10 bg-white/5 text-xs text-slate-200">Healthy (2+ users)</Badge>
                ) : (
                  <Badge variant="outline" className="border-white/10 text-xs text-slate-300">Add 2nd user</Badge>
                )}
              </>
            )}
            <Button onClick={connectMicrosoftSharedInbox} size="sm" variant={mailboxConnected ? "outline" : "default"} disabled={microsoftConnecting}>
              {microsoftConnecting ? (
                <>
                  <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                  {mailboxConnected ? "Reconnecting..." : "Connecting..."}
                </>
              ) : mailboxConnected ? (
                "Reconnect"
              ) : (
                "Connect"
              )}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="rounded-md border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Diagnostics scope</p>
            <p className="mt-1">
              Connection health, mailbox access tests, and Send As troubleshooting live here. Team Inbox onboarding remains in Inbox setup.
            </p>
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            <div className="rounded-md border border-white/10 bg-white/5 p-2">
              <p className="text-[11px] font-semibold text-slate-200">Connection status</p>
              <p className="mt-1 text-[11px] text-slate-400">{connectionStatus.label}</p>
            </div>
            <div className="rounded-md border border-white/10 bg-white/5 p-2">
              <p className="text-[11px] font-semibold text-slate-200">Mailbox visibility</p>
              <p className="mt-1 text-[11px] text-slate-400">{visibilityStatus.label}</p>
            </div>
            <div className="rounded-md border border-white/10 bg-white/5 p-2">
              <p className="text-[11px] font-semibold text-slate-200">Send As permission</p>
              <p className="mt-1 text-[11px] text-slate-400">{sendAsStatusLabel}</p>
            </div>
          </div>
          <Label htmlFor="mailboxAddress">Mailbox address to test</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="mailboxAddress"
              placeholder="support@company.com"
              value={mailboxAddress}
              onChange={(e) => setMailboxAddress(e.target.value)}
              className="min-w-[240px] flex-1"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => testMicrosoftMailboxAccess("draft")}
              disabled={testingMailbox}
            >
              {testingMailbox ? (
                <>
                  <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                  Testing...
                </>
              ) : (
                "Test access"
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => testMicrosoftMailboxAccess("send_self")}
              disabled={sendTestRunning}
            >
              {sendTestRunning ? (
                <>
                  <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                "Send test to me"
              )}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {routingEligibilityStatus.description}
          </p>
          <p className="text-xs text-muted-foreground">
            {connectionStatus.description}
          </p>
          <p className="text-xs text-slate-500">
            Troubleshooting: if Send As is blocked, ask your Microsoft 365 admin to grant Send As for this mailbox or selected from address.
          </p>
        </div>
      </div>

      {/* Team Calendar Integration */}
      <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a2030] text-slate-200">
              <img src={calendarIcon} alt={calendarLabel} className="h-6 w-6 object-contain" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">Team Calendar</h4>
              <p className="text-xs text-slate-400">Pick one provider for agent booking</p>
            </div>
          </div>
          {calendarConnected ? (
            <Badge className="gap-1 border border-emerald-400/30 bg-emerald-400/10 text-xs text-emerald-200">
              <CheckCircle className="h-3 w-3 text-emerald-200" />
              Connected
            </Badge>
          ) : (
            <Badge variant="outline" className="border-white/10 text-xs text-slate-300">Not connected</Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Select value={calendarProvider} onValueChange={(value) => handleCalendarProviderChange(value as 'none' | 'google' | 'microsoft')}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Select provider" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="microsoft">Microsoft</SelectItem>
              <SelectItem value="google">Google</SelectItem>
            </SelectContent>
          </Select>

          {calendarProvider === "google" && (
            <Button onClick={connectGoogle} size="sm" disabled={googleConnecting}>
              {googleConnecting ? (
                <>
                  <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                  Connecting...
                </>
              ) : (
                "Connect Google"
              )}
            </Button>
          )}

          {calendarProvider === "microsoft" && (
            <Button onClick={connectMicrosoftCalendar} size="sm" disabled={calendarConnecting}>
              {calendarConnecting ? (
                <>
                  <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                  Connecting...
                </>
              ) : (
                "Connect Microsoft"
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Slack Integration */}
      <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a2030] text-slate-200">
              <img src={INTEGRATION_ICONS.slack} alt="Slack" className="h-8 w-8 object-contain" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">Slack</h4>
              <p className="text-xs text-slate-400">
                {slackConnected && slackTeamName 
                  ? `Connected to ${slackTeamName}` 
                  : "Send notifications to Slack"}
              </p>
            </div>
          </div>
          {slackConnected ? (
            <Badge className="gap-1 border border-emerald-400/30 bg-emerald-400/10 text-xs text-emerald-200">
              <CheckCircle className="h-3 w-3 text-emerald-200" />
              Connected
            </Badge>
          ) : (
            <Badge variant="outline" className="border-white/10 text-xs text-slate-300">Not connected</Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {slackConnected ? (
            <>
              <Select 
                value={selectedChannel} 
                onValueChange={updateSlackChannel}
                disabled={loadingChannels}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Select channel..." />
                </SelectTrigger>
                <SelectContent>
                  {loadingChannels ? (
                    <div className="flex items-center justify-center p-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                  ) : (
                    slackChannels.map((channel) => (
                      <SelectItem key={channel.id} value={channel.id}>
                        #{channel.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              <Button 
                onClick={sendTestMessage} 
                size="sm" 
                variant="outline"
                disabled={!selectedChannel || testing}
              >
                {testing ? (
                  <>
                    <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="h-3 w-3 mr-2" />
                    Test
                  </>
                )}
              </Button>

            </>
          ) : (
            <Button onClick={connectSlack} size="sm" disabled={slackConnecting}>
              {slackConnecting ? (
                <>
                  <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                  Connecting...
                </>
              ) : (
                "Connect"
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

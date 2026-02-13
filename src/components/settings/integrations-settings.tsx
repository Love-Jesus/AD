import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar, CheckCircle, Loader2, MessageSquare, Send, Building2, Mail } from "lucide-react";
import { doc, setDoc, getDoc, collection, query, where, getDocs } from "firebase/firestore";
import { db, functions } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { httpsCallable } from "firebase/functions";

interface SlackChannel {
  id: string;
  name: string;
}

interface MailboxRecord {
  id: string;
  mailboxAddress: string;
  displayName?: string;
  status?: string;
  connectionIds?: string[];
  requiredCapabilities?: {
    read: boolean;
    sendAs: boolean;
  };
}

export function IntegrationsSettings() {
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
  
  // HubSpot state
  const [hubspotConnected, setHubspotConnected] = useState(false);
  const [hubspotConnecting, setHubspotConnecting] = useState(false);
  const [hubspotDomain, setHubspotDomain] = useState<string>("");
  const [hubspotConnectionId, setHubspotConnectionId] = useState<string | null>(null);

  // Microsoft Shared Inbox state
  const [microsoftConnecting, setMicrosoftConnecting] = useState(false);
  const [microsoftConnectionId, setMicrosoftConnectionId] = useState<string | null>(null);
  const [mailboxAddress, setMailboxAddress] = useState("");
  const [mailboxStatus, setMailboxStatus] = useState<string>("");
  const [mailboxId, setMailboxId] = useState<string | null>(null);
  const [mailboxConnectionCount, setMailboxConnectionCount] = useState<number>(0);
  const [testingMailbox, setTestingMailbox] = useState(false);
  const [sendTestRunning, setSendTestRunning] = useState(false);
  
  const [loading, setLoading] = useState(true);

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
        
        // Check HubSpot
        const hubspotConnId = data?.hubspot_connection_id || null;
        if (data?.hubspot_connected || hubspotConnId) {
          setHubspotConnected(true);
          setHubspotDomain(data?.hubspot_hub_domain || "");
          setHubspotConnectionId(hubspotConnId);
        }

        // Load Microsoft shared mailbox (if any)
        try {
          const mailboxQuery = query(
            collection(db, "mailboxes"),
            where("teamId", "==", primaryTeam)
          );
          const mailboxSnap = await getDocs(mailboxQuery);
          if (!mailboxSnap.empty) {
            const defaultMailboxId = data?.defaultMailboxId as string | undefined;
            const selectedDoc = defaultMailboxId
              ? mailboxSnap.docs.find(docItem => docItem.id === defaultMailboxId) || mailboxSnap.docs[0]
              : mailboxSnap.docs[0];
            const mailboxData = selectedDoc.data() as MailboxRecord;
            setMailboxId(selectedDoc.id);
            setMailboxAddress(mailboxData.mailboxAddress || "");
            setMailboxStatus(mailboxData.status || "connected");
            setMailboxConnectionCount(mailboxData.connectionIds?.length || 1);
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
  }, [user]);

  const loadSlackChannels = async (teamId: string, connectionId: string) => {
    setLoadingChannels(true);
    try {
      console.log('🔍 Loading Slack channels via Cloud Function...');
      
      const getChannels = httpsCallable(functions, 'getSlackChannels');
      const result = await getChannels({ teamId, connectionId });
      const data = result.data as { channels: SlackChannel[] };
      
      console.log('✅ Channels loaded:', data.channels);
      setSlackChannels(data.channels);
      
      if (data.channels.length === 0) {
        alert('No public channels found. All your channels might be private or archived.');
      }
    } catch (err: any) {
      console.error("❌ Error loading channels:", err);
      alert(`Failed to load channels: ${err.message}`);
    } finally {
      setLoadingChannels(false);
    }
  };

  const connectGoogle = async () => {
    if (!teamId) {
      alert("No team selected");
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
        alert("Popup blocked. Please allow popups for this site.");
        setGoogleConnecting(false);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        console.log('Received message:', event.data, 'from origin:', event.origin);
        
        if (event.data.type !== 'google-oauth') return;

        window.removeEventListener('message', handleMessage);

        if (event.data.error) {
          console.error("OAuth error:", event.data.error);
          alert("Failed to connect Google Calendar: " + event.data.error);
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
            alert("Failed to save calendar connection");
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
      alert("Failed to connect Google Calendar");
      setGoogleConnecting(false);
    }
  };

  const connectSlack = async () => {
    if (!teamId) {
      alert("No team selected");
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
        alert("Popup blocked. Please allow popups for this site.");
        setSlackConnecting(false);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        console.log('Received message:', event.data, 'from origin:', event.origin);
        
        if (event.data.type !== 'slack-oauth') return;

        window.removeEventListener('message', handleMessage);

        if (event.data.error) {
          console.error("Slack OAuth error:", event.data.error);
          alert("Failed to connect Slack: " + event.data.error);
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
      alert("Failed to connect Slack");
      setSlackConnecting(false);
    }
  };

  const connectHubSpot = async () => {
    if (!teamId) {
      alert("No team selected");
      return;
    }

    setHubspotConnecting(true);
    try {
      const getAuthUrl = httpsCallable(functions, "getHubSpotAuthUrl");
      const result = await getAuthUrl({ teamId });
      const data = result.data as { auth_url?: string };
      const auth_url = data.auth_url;

      if (!auth_url) {
        throw new Error("Missing auth URL");
      }

      const popup = window.open(auth_url, "hubspotOAuth", "width=600,height=700");
      
      if (!popup) {
        alert("Popup blocked. Please allow popups for this site.");
        setHubspotConnecting(false);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        console.log('Received message:', event.data, 'from origin:', event.origin);
        
        if (event.data.type !== 'hubspot-oauth') return;

        window.removeEventListener('message', handleMessage);

        if (event.data.error) {
          console.error("HubSpot OAuth error:", event.data.error);
          alert("Failed to connect HubSpot: " + event.data.error);
          setHubspotConnecting(false);
          return;
        }

        const connectionId = event.data.connection_id as string | undefined;
        if (connectionId) {
          try {
            const snap = await getDoc(doc(db, "teams", teamId));
            const teamData = snap.data() || {};
            setHubspotConnected(true);
            setHubspotConnectionId(connectionId);
            setHubspotDomain(teamData.hubspot_hub_domain || "");
          } catch (err) {
            console.error("Failed to refresh HubSpot data:", err);
          }
        } else {
          console.warn("HubSpot OAuth completed without connection_id");
        }
        
        setHubspotConnecting(false);
      };

      window.addEventListener('message', handleMessage);

      const timeout = setTimeout(() => {
        window.removeEventListener('message', handleMessage);
        console.log('HubSpot OAuth timeout - no message received');
        setHubspotConnecting(false);
      }, 300000);

      return () => {
        clearTimeout(timeout);
        window.removeEventListener('message', handleMessage);
      };

    } catch (err) {
      console.error(err);
      alert("Failed to connect HubSpot");
      setHubspotConnecting(false);
    }
  };

  const connectMicrosoftSharedInbox = async () => {
    if (!teamId) {
      alert("No team selected");
      return;
    }

    setMicrosoftConnecting(true);
    try {
      const getAuthUrl = httpsCallable(functions, "getMicrosoftAuthUrl");
      const result = await getAuthUrl({ teamId });
      const data = result.data as { auth_url?: string };
      const authUrl = data.auth_url;

      if (!authUrl) {
        throw new Error("Missing auth URL");
      }

      const popup = window.open(authUrl, "microsoftOAuth", "width=600,height=700");

      if (!popup) {
        alert("Popup blocked. Please allow popups for this site.");
        setMicrosoftConnecting(false);
        return;
      }

      const handleMessage = (event: MessageEvent) => {
        if (event.data.type !== "microsoft-oauth") return;
        window.removeEventListener("message", handleMessage);

        if (event.data.error) {
          console.error("Microsoft OAuth error:", event.data.error);
          alert("Failed to connect Microsoft: " + event.data.error);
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
      alert("Failed to connect Microsoft");
      setMicrosoftConnecting(false);
    }
  };

  const connectMicrosoftCalendar = async () => {
    if (!teamId) {
      alert("No team selected");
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
        alert("Popup blocked. Please allow popups for this site.");
        setCalendarConnecting(false);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        if (event.data.type !== "microsoft-oauth") return;
        window.removeEventListener("message", handleMessage);

        if (event.data.error) {
          console.error("Microsoft OAuth error:", event.data.error);
          alert("Failed to connect Microsoft Calendar: " + event.data.error);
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
      alert("Failed to connect Microsoft Calendar");
      setCalendarConnecting(false);
    }
  };

  const testMicrosoftMailboxAccess = async (mode: "draft" | "send_self" = "draft") => {
    if (!teamId) {
      alert("No team selected");
      return;
    }

    if (!mailboxAddress.trim()) {
      alert("Please enter a shared mailbox address");
      return;
    }

    if (!microsoftConnectionId && !mailboxId) {
      alert("Please connect Microsoft first");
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
        setAsDefault: true
      });
      const data = result.data as {
        mailboxId: string;
        status: string;
        connectionCount: number;
        mailboxAddress: string;
        requiredCapabilities: { read: boolean; sendAs: boolean };
      };

      setMailboxId(data.mailboxId);
      setMailboxStatus(data.status || "connected");
      setMailboxConnectionCount(data.connectionCount || 1);
      setMailboxAddress(data.mailboxAddress || mailboxAddress.trim());

      if (data.status === "needs_admin") {
        alert("Mailbox connected, but Send As permissions are missing. Ask your admin to grant Send As.");
      }
    } catch (err: any) {
      console.error("Mailbox test failed:", err);
      alert(err.message || "Failed to test mailbox access");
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
      alert("Failed to update channel");
    }
  };

  const sendTestMessage = async () => {
    if (!teamId || !selectedChannel) return;
    
    setTesting(true);
    try {
      const connectionId = slackConnectionId;
      if (!connectionId) {
        alert("No Slack connection found");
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
      alert("Test message sent successfully! Check your Slack channel.");
    } catch (err: any) {
      console.error("❌ Error sending test message:", err);
      alert(`Failed to send test message: ${err.message}`);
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
  const mailboxNeedsAdmin = mailboxStatus === "needs_admin";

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

  return (
    <div className="space-y-6">
      {/* Microsoft Shared Inbox Integration */}
      <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1a2030] text-slate-200">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">Microsoft Shared Inbox</h4>
              <p className="text-xs text-slate-400">
                Connect a shared mailbox (support@)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {mailboxConnected ? (
              <>
                {mailboxNeedsAdmin ? (
                  <Badge variant="destructive">Needs admin</Badge>
                ) : (
                  <Badge className="gap-1 border border-emerald-400/30 bg-emerald-400/10 text-xs text-emerald-200">
                    <CheckCircle className="h-3 w-3 text-emerald-200" />
                    Connected
                  </Badge>
                )}
                {mailboxHealthy ? (
                  <Badge className="border border-white/10 bg-white/5 text-xs text-slate-200">Healthy (2+ users)</Badge>
                ) : (
                  <Badge variant="outline" className="border-white/10 text-xs text-slate-300">Add 2nd user</Badge>
                )}
              </>
            ) : (
              <Button onClick={connectMicrosoftSharedInbox} size="sm" disabled={microsoftConnecting}>
                {microsoftConnecting ? (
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

        <div className="flex flex-col gap-2">
          <Label htmlFor="mailboxAddress">Shared mailbox address</Label>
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
            Shared mailbox access requires Microsoft 365 Send As and Full Access rights.
          </p>
        </div>
      </div>

      {/* Team Calendar Integration */}
      <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1a2030] text-slate-200">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">Team Calendar</h4>
              <p className="text-xs text-slate-400">Pick one provider for agent booking</p>
            </div>
          </div>
          {calendarConnectionId ? (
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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1a2030] text-slate-200">
              <MessageSquare className="h-5 w-5" />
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

      {/* HubSpot Integration */}
      <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1a2030] text-slate-200">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">HubSpot</h4>
              <p className="text-xs text-slate-400">
                {hubspotConnected && hubspotDomain 
                  ? `Connected to ${hubspotDomain}` 
                  : "Create deals and contacts automatically"}
              </p>
            </div>
          </div>
          {hubspotConnected ? (
            <Badge className="gap-1 border border-emerald-400/30 bg-emerald-400/10 text-xs text-emerald-200">
              <CheckCircle className="h-3 w-3 text-emerald-200" />
              Connected
            </Badge>
          ) : (
            <Badge variant="outline" className="border-white/10 text-xs text-slate-300">Not connected</Badge>
          )}
        </div>
        {!hubspotConnected && (
          <div className="flex justify-end">
            <Button onClick={connectHubSpot} size="sm" disabled={hubspotConnecting}>
              {hubspotConnecting ? (
                <>
                  <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                  Connecting...
                </>
              ) : (
                "Connect"
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

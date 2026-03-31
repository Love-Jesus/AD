import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { isCurrentUserSuperAdmin } from '@/services/superAdmin';
import {
  fetchOpsSnapshot,
  fetchOpsTeamDrilldown,
  setTeamAiMode,
  type OpsAiMode,
  type OpsIncident,
  type OpsSnapshot,
  type OpsTeamDrilldown
} from '@/services/opsMinimum';

const REFRESH_INTERVAL_MS = 30_000;

const severityTone: Record<string, string> = {
  info: 'bg-slate-500/15 text-slate-200 border-slate-400/30',
  warn: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
  error: 'bg-rose-500/15 text-rose-200 border-rose-400/40'
};

const modeTone: Record<OpsAiMode, string> = {
  normal: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40',
  disabled: 'bg-slate-500/15 text-slate-200 border-slate-400/30',
  degraded: 'bg-amber-500/15 text-amber-200 border-amber-400/40',
  handoff_only: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
};

const modeLabel: Record<OpsAiMode, string> = {
  normal: 'Normal',
  disabled: 'AI Off',
  degraded: 'Degraded',
  handoff_only: 'Handoff-only'
};

const formatTime = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
};

export default function OpsPage() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [snapshot, setSnapshot] = useState<OpsSnapshot | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<OpsTeamDrilldown | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modeUpdatingTeamId, setModeUpdatingTeamId] = useState<string | null>(null);

  const runSnapshotLoad = useCallback(async (asRefresh = false) => {
    if (asRefresh) setRefreshing(true);
    setError(null);
    try {
      const data = await fetchOpsSnapshot();
      setSnapshot(data);
      setSelectedTeamId((prev) => prev || data.usage.topOffenders[0]?.teamId || null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load ops snapshot.');
    } finally {
      if (asRefresh) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const allowed = await isCurrentUserSuperAdmin();
        if (!active) return;
        setAuthorized(allowed);
        if (!allowed) {
          setLoading(false);
          return;
        }
        await runSnapshotLoad(false);
      } finally {
        if (active) setLoading(false);
      }
    };

    void init();
    return () => {
      active = false;
    };
  }, [runSnapshotLoad]);

  useEffect(() => {
    if (!authorized) return;
    const timer = setInterval(() => {
      void runSnapshotLoad(true);
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [authorized, runSnapshotLoad, selectedTeamId]);

  useEffect(() => {
    if (!authorized || !selectedTeamId) {
      setDrilldown(null);
      return;
    }

    let active = true;
    setDrilldownLoading(true);
    fetchOpsTeamDrilldown(selectedTeamId)
      .then((data) => {
        if (active) setDrilldown(data);
      })
      .catch(() => {
        if (active) setDrilldown(null);
      })
      .finally(() => {
        if (active) setDrilldownLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authorized, selectedTeamId, snapshot?.generatedAt]);

  const cards = snapshot?.cards;
  const overQuotaCount = snapshot?.usage.overQuota.length || 0;
  const nearQuotaCount = snapshot?.usage.nearQuota.length || 0;
  const incidents = snapshot?.incidents || [];
  const topTeams = snapshot?.usage.topOffenders || [];

  const hasAnyAlert = useMemo(() => {
    if (!cards) return false;
    return (
      cards.aiErrors.count5m > 0 ||
      cards.emailFailures.count5m > 0 ||
      cards.widgetErrors.count5m > 0 ||
      cards.functionErrors.count5m > 0 ||
      overQuotaCount > 0
    );
  }, [cards, overQuotaCount]);

  const handleModeChange = async (teamId: string, mode: OpsAiMode) => {
    setModeUpdatingTeamId(teamId);
    try {
      await setTeamAiMode(teamId, mode);
      await runSnapshotLoad(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to update AI mode.');
    } finally {
      setModeUpdatingTeamId(null);
    }
  };

  if (loading || authorized === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading ops console...</div>;
  }

  if (!authorized) {
    return (
      <div className="p-6">
        <Card>
          <CardHeader>
            <CardTitle>Access denied</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            `/__ops` is restricted to super admins.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 p-5 md:p-7">
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-100">Ops Control Plane</h1>
            <p className="text-sm text-slate-400">
              Live launch controls for reliability, usage, and incident response.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">Hidden route: /__ops</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void runSnapshotLoad(true)}
              disabled={refreshing}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge className={hasAnyAlert ? 'bg-rose-500/20 text-rose-200' : 'bg-emerald-500/20 text-emerald-200'}>
            {hasAnyAlert ? 'Attention required' : 'Stable now'}
          </Badge>
          <Badge variant="secondary">
            Generated: {snapshot ? formatTime(snapshot.generatedAt) : '—'}
          </Badge>
          {overQuotaCount > 0 && (
            <Badge className="bg-rose-500/20 text-rose-200">
              {overQuotaCount} team{overQuotaCount === 1 ? '' : 's'} over quota
            </Badge>
          )}
          {overQuotaCount === 0 && nearQuotaCount > 0 && (
            <Badge className="bg-amber-500/20 text-amber-200">
              {nearQuotaCount} team{nearQuotaCount === 1 ? '' : 's'} near quota
            </Badge>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <LiveCard title="AI errors" fiveMin={cards?.aiErrors.count5m || 0} oneHour={cards?.aiErrors.count1h || 0} tone="ai" />
        <LiveCard
          title="Email failures"
          fiveMin={cards?.emailFailures.count5m || 0}
          oneHour={cards?.emailFailures.count1h || 0}
          tone="email"
        />
        <LiveCard
          title="Widget errors"
          fiveMin={cards?.widgetErrors.count5m || 0}
          oneHour={cards?.widgetErrors.count1h || 0}
          tone="widget"
        />
        <LiveCard
          title="Function errors"
          fiveMin={cards?.functionErrors.count5m || 0}
          oneHour={cards?.functionErrors.count1h || 0}
          tone="functions"
        />
      </div>

      <Tabs defaultValue="usage" className="space-y-4">
        <TabsList>
          <TabsTrigger value="usage">Usage & Controls</TabsTrigger>
          <TabsTrigger value="incidents">Incident Stream</TabsTrigger>
          <TabsTrigger value="team">Team Drilldown</TabsTrigger>
        </TabsList>

        <TabsContent value="usage" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Top AI usage teams (today / 7d)</CardTitle>
              <CardDescription>
                Kill switches are team-level runtime overrides and do not expose customer transcripts or prompt content.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {topTeams.length === 0 ? (
                <div className="text-sm text-slate-400">No AI usage data yet.</div>
              ) : (
                <div className="overflow-auto">
                  <table className="w-full min-w-[980px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-slate-400">
                        <th className="px-2 py-2">Team</th>
                        <th className="px-2 py-2">Today req/tokens</th>
                        <th className="px-2 py-2">7d req/tokens</th>
                        <th className="px-2 py-2">Quota</th>
                        <th className="px-2 py-2">Current mode</th>
                        <th className="px-2 py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topTeams.map((team) => (
                        <tr
                          key={team.teamId}
                          className={`border-b border-white/5 ${selectedTeamId === team.teamId ? 'bg-white/5' : ''}`}
                        >
                          <td className="px-2 py-3">
                            <button
                              className="text-left text-slate-100 hover:text-white"
                              onClick={() => setSelectedTeamId(team.teamId)}
                            >
                              <div className="font-medium">{team.teamName}</div>
                              <div className="text-xs text-slate-400">{team.teamId}</div>
                            </button>
                          </td>
                          <td className="px-2 py-3 text-slate-200">
                            {team.requestsToday.toLocaleString()} / {team.tokensToday.toLocaleString()}
                          </td>
                          <td className="px-2 py-3 text-slate-200">
                            {team.requests7d.toLocaleString()} / {team.tokens7d.toLocaleString()}
                          </td>
                          <td className="px-2 py-3">
                            {team.limitsEnabled ? (
                              <span className="text-xs text-slate-300">
                                {team.requestLimit > 0 ? `${team.requestLimit.toLocaleString()} req` : '∞ req'}
                                {' · '}
                                {team.tokenLimit > 0 ? `${team.tokenLimit.toLocaleString()} tokens` : '∞ tokens'}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500">No caps</span>
                            )}
                          </td>
                          <td className="px-2 py-3">
                            <Badge className={modeTone[team.aiMode]}>{modeLabel[team.aiMode]}</Badge>
                          </td>
                          <td className="px-2 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              <ModeButton
                                teamId={team.teamId}
                                mode="normal"
                                currentMode={team.aiMode}
                                busy={modeUpdatingTeamId === team.teamId}
                                onClick={handleModeChange}
                              />
                              <ModeButton
                                teamId={team.teamId}
                                mode="disabled"
                                currentMode={team.aiMode}
                                busy={modeUpdatingTeamId === team.teamId}
                                onClick={handleModeChange}
                              />
                              <ModeButton
                                teamId={team.teamId}
                                mode="degraded"
                                currentMode={team.aiMode}
                                busy={modeUpdatingTeamId === team.teamId}
                                onClick={handleModeChange}
                              />
                              <ModeButton
                                teamId={team.teamId}
                                mode="handoff_only"
                                currentMode={team.aiMode}
                                busy={modeUpdatingTeamId === team.teamId}
                                onClick={handleModeChange}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="incidents">
          <Card>
            <CardHeader>
              <CardTitle>Incident stream</CardTitle>
              <CardDescription>Signals only. No chat transcripts, prompts, or customer PII payloads.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {incidents.length === 0 ? (
                <div className="text-sm text-slate-400">No incidents in the current window.</div>
              ) : (
                incidents.slice(0, 50).map((incident) => <IncidentRow key={incident.id} incident={incident} />)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="team">
          <Card>
            <CardHeader>
              <CardTitle>Tenant drilldown</CardTitle>
              <CardDescription>
                Focused operational health for one workspace. Customer-visible data is intentionally excluded.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!selectedTeamId && <div className="text-sm text-slate-400">Select a team from Usage & Controls.</div>}
              {selectedTeamId && drilldownLoading && (
                <div className="text-sm text-slate-400">Loading team drilldown...</div>
              )}
              {selectedTeamId && !drilldownLoading && drilldown && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-semibold text-slate-100">{drilldown.team.name}</h3>
                      <p className="text-xs text-slate-400">{drilldown.team.id}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">Subscription: {drilldown.team.subscriptionStatus}</Badge>
                      <Badge className={modeTone[drilldown.team.aiMode]}>{modeLabel[drilldown.team.aiMode]}</Badge>
                      <a href={`/inbox/${drilldown.team.id}`}>
                        <Button variant="outline" size="sm">
                          Open inbox
                        </Button>
                      </a>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-4">
                    <MiniStat label="AI req today" value={drilldown.usage.requestsToday.toLocaleString()} />
                    <MiniStat label="AI tokens today" value={drilldown.usage.tokensToday.toLocaleString()} />
                    <MiniStat label="AI req 7d" value={drilldown.usage.requests7d.toLocaleString()} />
                    <MiniStat label="AI tokens 7d" value={drilldown.usage.tokens7d.toLocaleString()} />
                  </div>

                  <div className="grid gap-3 md:grid-cols-5">
                    <MiniStat label="AI issues (24h)" value={drilldown.errorCounts.ai} />
                    <MiniStat label="Email issues (24h)" value={drilldown.errorCounts.email} />
                    <MiniStat label="Widget issues (24h)" value={drilldown.errorCounts.widget} />
                    <MiniStat label="Function issues (24h)" value={drilldown.errorCounts.functions} />
                    <MiniStat label="Rule failures (24h)" value={drilldown.errorCounts.rules} />
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <MiniStat
                      label="Help Center"
                      value={drilldown.health.helpCenterEnabled ? 'Enabled' : 'Disabled'}
                    />
                    <MiniStat
                      label="Email auth"
                      value={`SPF ${drilldown.health.emailDeliverability.spf.toUpperCase()} · DKIM ${drilldown.health.emailDeliverability.dkim.toUpperCase()} · DMARC ${drilldown.health.emailDeliverability.dmarc.toUpperCase()}`}
                    />
                    <MiniStat
                      label="Last conversation activity"
                      value={formatTime(drilldown.health.lastConversationActivityAt)}
                    />
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-sm font-medium text-slate-300">Recent incidents</h4>
                    {drilldown.recentIncidents.length === 0 ? (
                      <div className="text-xs text-slate-500">No recent incidents.</div>
                    ) : (
                      drilldown.recentIncidents.slice(0, 10).map((incident) => (
                        <div
                          key={incident.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs"
                        >
                          <div className="text-slate-200">
                            <span className="font-medium">{incident.type}</span> · {incident.message || 'No message'}
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge className={severityTone[incident.severity] || severityTone.error}>
                              {incident.severity}
                            </Badge>
                            <span className="text-slate-400">{formatTime(incident.time)}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function LiveCard({
  title,
  fiveMin,
  oneHour,
  tone
}: {
  title: string;
  fiveMin: number;
  oneHour: number;
  tone: 'ai' | 'email' | 'widget' | 'functions';
}) {
  const iconByTone = {
    ai: <Zap className="h-4 w-4 text-cyan-300" />,
    email: <AlertTriangle className="h-4 w-4 text-amber-300" />,
    widget: <ShieldAlert className="h-4 w-4 text-indigo-300" />,
    functions: <RefreshCw className="h-4 w-4 text-slate-300" />
  };

  return (
    <Card className="border-white/10 bg-gradient-to-b from-white/5 to-transparent">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-sm text-slate-300">
          {title}
          {iconByTone[tone]}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold text-slate-100">{fiveMin}</div>
        <div className="text-xs text-slate-400">last 5m · {oneHour} in last 1h</div>
      </CardContent>
    </Card>
  );
}

function IncidentRow({ incident }: { incident: OpsIncident }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-medium text-slate-100">
            [{incident.component.toUpperCase()}] {incident.type}
          </div>
          <div className="text-xs text-slate-400">
            {incident.teamName || 'Unknown team'} · {incident.source} · {formatTime(incident.time)}
          </div>
        </div>
        <Badge className={severityTone[incident.severity] || severityTone.error}>{incident.severity}</Badge>
      </div>
      {incident.message && <p className="mt-2 text-xs text-slate-300">{incident.message}</p>}
    </div>
  );
}

function ModeButton({
  teamId,
  mode,
  currentMode,
  busy,
  onClick
}: {
  teamId: string;
  mode: OpsAiMode;
  currentMode: OpsAiMode;
  busy: boolean;
  onClick: (teamId: string, mode: OpsAiMode) => Promise<void>;
}) {
  const isActive = currentMode === mode;
  return (
    <Button
      variant={isActive ? 'default' : 'outline'}
      size="sm"
      disabled={busy || isActive}
      onClick={() => void onClick(teamId, mode)}
      className="h-7 px-2 text-[11px]"
    >
      {modeLabel[mode]}
    </Button>
  );
}

function MiniStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="mt-1 text-sm font-medium text-slate-100">{value}</div>
    </div>
  );
}

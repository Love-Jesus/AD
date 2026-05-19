import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Bot, Building2, CheckCircle2, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { getCurrentUserId } from "@/services/permissions";
import { getCurrentUserTeam, Team } from "@/services/teams";
import { isTeamAdmin } from "@/services/teamMembers";
import { getAIEntitlement } from "@/services/entitlements";
import {
  deleteAgent,
  ensureDefaultAgent,
  getAgents,
  setDefaultAgent
} from "@/services/agents";
import { AgentConfig } from "@/types/agent";

type DeleteState = {
  open: boolean;
  agent?: AgentConfig | null;
};

export default function AgentsPage() {
  const navigate = useNavigate();
  const [agents, setAgents] = useState<AgentConfig[]>([]);
  const [team, setTeam] = useState<Team | null>(null);
  const [defaultAgentId, setDefaultAgentId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteState, setDeleteState] = useState<DeleteState>({ open: false, agent: null });

  const aiAccess = useMemo(() => {
    if (!team) return false;
    return getAIEntitlement(team).canUseAI;
  }, [team]);

  const loadAgents = async (teamData: Team, admin: boolean) => {
    if (admin) {
      const { agents: loadedAgents, defaultAgentId: resolvedDefault } =
        await ensureDefaultAgent(teamData.id);
      setAgents(loadedAgents);
      setDefaultAgentId(teamData.defaultAgentId || resolvedDefault);
      return;
    }

    const loadedAgents = await getAgents(teamData.id);
    setAgents(loadedAgents);
    setDefaultAgentId(teamData.defaultAgentId || loadedAgents.find((agent) => agent.isDefault)?.id || null);
  };

  useEffect(() => {
    const bootstrap = async () => {
      try {
        setLoading(true);
        const userId = getCurrentUserId();
        if (!userId) {
          setError("You must be logged in to view agents.");
          return;
        }

        const teamData = await getCurrentUserTeam(userId);
        if (!teamData) {
          setError("No team found for this account.");
          return;
        }

        const admin = await isTeamAdmin(userId, teamData.id);
        const isAgencyPlan =
          (teamData.planType === "agency" || teamData.subscriptionTier === "enterprise") &&
          (teamData.subscriptionStatus === "active" || teamData.subscriptionStatus === "trialing");
        setTeam(teamData);
        setIsAdmin(admin);
        if (!isAgencyPlan) {
          navigate("/settings?section=channels-agents", { replace: true });
          return;
        }
        await loadAgents(teamData, admin);
      } catch (err) {
        console.error("Failed to load agents:", err);
        setError("Failed to load agents. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    bootstrap();
  }, [navigate]);

  const handleRefresh = async () => {
    if (!team) return;
    setLoading(true);
    try {
      await loadAgents(team, isAdmin);
    } catch (err) {
      console.error("Failed to refresh agents:", err);
      setError("Failed to refresh agents.");
    } finally {
      setLoading(false);
    }
  };

  const handleSetDefault = async (agentId: string) => {
    if (!team) return;
    await setDefaultAgent(team.id, agentId);
    setDefaultAgentId(agentId);
    await handleRefresh();
  };

  const handleDelete = async () => {
    if (!deleteState.agent?.id) return;
    await deleteAgent(deleteState.agent.id);
    setDeleteState({ open: false, agent: null });
    await handleRefresh();
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="animate-spin h-10 w-10 border-4 border-blue-500 rounded-full border-t-transparent" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-foreground">
        <div className="text-center space-y-3">
          <p className="text-red-400">{error}</p>
          <Button variant="outline" onClick={handleRefresh}>Retry</Button>
        </div>
      </div>
    );
  }

  if (
    team &&
    !(
      (team.planType === "agency" || team.subscriptionTier === "enterprise") &&
      (team.subscriptionStatus === "active" || team.subscriptionStatus === "trialing")
    )
  ) {
    return null;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-[-0.02em]">AI Agents</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage the agents your widgets can use. Keep one default and add specialists when needed.
              </p>
            </div>
            <Button
              onClick={() => navigate("/create-agent")}
              disabled={!isAdmin || !aiAccess}
              className="gap-2"
            >
              <Plus className="h-4 w-4" />
              Create Agent
            </Button>
          </div>

          {!aiAccess && (
            <Card className="border-amber-500/40 bg-amber-500/10">
              <CardHeader className="flex flex-row items-center gap-3">
                <ShieldAlert className="h-5 w-5 text-amber-400" />
                <div>
                  <CardTitle className="text-base text-amber-100">
                    AI agents are locked until your trial is active
                  </CardTitle>
                  <CardDescription className="text-amber-200/80">
                    Start your trial to unlock AI configuration, knowledge base, and automation.
                  </CardDescription>
                </div>
              </CardHeader>
            </Card>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Card className="border-border/70 bg-card">
              <CardContent className="flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Bot className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs text-muted-foreground">Agents</p>
                  <p className="text-lg font-semibold">{agents.length}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border-border/70 bg-card">
              <CardContent className="flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs text-muted-foreground">Default agent</p>
                  <p className="truncate text-lg font-semibold">
                    {agents.find((agent) => agent.id === defaultAgentId || agent.isDefault)?.name || "Not set"}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="border-border/70 bg-card">
              <CardContent className="flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Building2 className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs text-muted-foreground">Workspace</p>
                  <p className="truncate text-lg font-semibold">{team?.name || "Team"}</p>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="overflow-hidden border-border/70 bg-card">
            {agents.length === 0 && (
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  No agents yet. Create your first agent to start configuring AI behavior.
              </CardContent>
            )}
            {agents.map((agent) => {
              const isDefault = agent.id === defaultAgentId || agent.isDefault;
              return (
                <div key={agent.id} className="grid gap-4 border-b border-border/70 p-4 last:border-b-0 md:grid-cols-[minmax(0,1fr)_180px_220px] md:items-center">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <Bot className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-sm font-semibold text-foreground">{agent.name || "Agent"}</h2>
                        {isDefault && <Badge variant="secondary" className="rounded-full">Default</Badge>}
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {agent.agent_personality || "No personality set yet"}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1 text-sm">
                    <p className="text-xs text-muted-foreground">Agent name</p>
                    <p className="truncate font-medium text-foreground">{agent.agent_name || "Unnamed"}</p>
                    <p className="truncate text-xs text-muted-foreground">{agent.company_name || "Company not set"}</p>
                  </div>
                  <div className="flex items-center justify-start gap-2 md:justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate(`/create-agent/${agent.id}`)}
                      className="gap-2"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    {isAdmin && !isDefault && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => agent.id && handleSetDefault(agent.id)}
                      >
                        Set default
                      </Button>
                    )}
                    {isAdmin && !isDefault && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteState({ open: true, agent })}
                        aria-label="Delete agent"
                        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                    </div>
                </div>
              );
            })}
          </Card>
        </div>
      </main>

      <Dialog open={deleteState.open} onOpenChange={(open) => setDeleteState({ open, agent: deleteState.agent })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete agent</DialogTitle>
            <DialogDescription>
              This will permanently remove{" "}
              <span className="font-semibold">{deleteState.agent?.name || "this agent"}</span>. This action
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteState({ open: false, agent: null })}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Delete agent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

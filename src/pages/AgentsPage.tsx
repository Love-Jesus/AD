import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Trash2, Plus, ShieldAlert } from "lucide-react";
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
        <div className="p-8 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">AI Agents</h1>
              <p className="text-sm text-muted-foreground">
                Create and manage multiple AI agents for different widget experiences.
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

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {agents.length === 0 && (
              <Card className="border border-dashed border-muted/50 bg-muted/20">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  No agents yet. Create your first agent to start configuring AI behavior.
                </CardContent>
              </Card>
            )}
            {agents.map((agent) => {
              const isDefault = agent.id === defaultAgentId || agent.isDefault;
              return (
                <Card key={agent.id} className="border border-muted/40 bg-background/60">
                  <CardHeader className="space-y-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">{agent.name || "Agent"}</CardTitle>
                      {isDefault && <Badge variant="secondary">Default</Badge>}
                    </div>
                    <CardDescription>
                      {agent.agent_personality || "No personality set yet"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm text-muted-foreground">
                    <div>
                      <span className="font-medium text-foreground">AI Name:</span>{" "}
                      {agent.agent_name || "Unnamed"}
                    </div>
                    <div>
                      <span className="font-medium text-foreground">Company:</span>{" "}
                      {agent.company_name || "Not set"}
                    </div>
                  </CardContent>
                  <CardFooter className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/create-agent/${agent.id}`)}
                      >
                        Edit
                      </Button>
                      {isAdmin && !isDefault && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => agent.id && handleSetDefault(agent.id)}
                        >
                          Set Default
                        </Button>
                      )}
                    </div>
                    {isAdmin && !isDefault && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteState({ open: true, agent })}
                        aria-label="Delete agent"
                      >
                        <Trash2 className="h-4 w-4 text-red-400" />
                      </Button>
                    )}
                  </CardFooter>
                </Card>
              );
            })}
          </div>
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

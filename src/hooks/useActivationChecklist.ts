import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";

import { db } from "@/lib/firebase";
import { getAIEntitlement } from "@/services/entitlements";
import { TeamLifecycleState, getTeamLifecycleState } from "@/services/lifecycle";
import { getTeamMembers } from "@/services/teamMembers";

export type ActivationChecklistStepId = "channels" | "teammates" | "agent" | "content";

export type ActivationChecklistStep = {
  id: ActivationChecklistStepId;
  title: string;
  description: string;
  targetSection: string;
  complete: boolean;
};

export type UseActivationChecklistResult = {
  loading: boolean;
  steps: ActivationChecklistStep[];
  completedCount: number;
  progressPercent: number;
  nextStep: ActivationChecklistStep | null;
};

const CHECKLIST_DEFINITIONS: Array<
  Omit<ActivationChecklistStep, "complete"> & {
    id: ActivationChecklistStepId;
  }
> = [
  {
    id: "channels",
    title: "Connect your customer channels",
    description: "Set up Messenger and install it on your website.",
    targetSection: "channels-messenger",
  },
  {
    id: "teammates",
    title: "Invite your team",
    description: "Add teammates so conversations can be handled together.",
    targetSection: "team-members",
  },
  {
    id: "agent",
    title: "Configure your AI agent",
    description: "Your first AI agent is ready. Review behavior and default routing.",
    targetSection: "channels-agents",
  },
  {
    id: "content",
    title: "Add knowledge and help content",
    description: "Upload knowledge and publish Help Center articles.",
    targetSection: "ai-knowledge",
  },
];

export function useActivationChecklist(teamId: string | null): UseActivationChecklistResult {
  const [lifecycle, setLifecycle] = useState<TeamLifecycleState | null>(null);
  const [teamData, setTeamData] = useState<Record<string, any> | null>(null);
  const [teammateCount, setTeammateCount] = useState(0);
  const [hasHelpContent, setHasHelpContent] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      if (!teamId) {
        if (!alive) return;
        setLifecycle(null);
        setTeamData(null);
        setTeammateCount(0);
        setHasHelpContent(false);
        return;
      }

      setLoading(true);
      try {
        const [lifecycleState, teamSnap, members, helpSnap] = await Promise.all([
          getTeamLifecycleState(teamId).catch(() => null),
          getDoc(doc(db, "teams", teamId)).catch(() => null),
          getTeamMembers(teamId).catch(() => []),
          getDocs(
            query(
              collection(db, "teams", teamId, "help_articles"),
              where("status", "==", "published"),
              limit(1)
            )
          ).catch(() => null),
        ]);

        if (!alive) return;

        setLifecycle(lifecycleState);
        setTeamData(teamSnap?.exists() ? (teamSnap.data() as Record<string, any>) : null);
        setTeammateCount(Array.isArray(members) ? members.length : 0);
        setHasHelpContent(Boolean(helpSnap && !helpSnap.empty));
      } finally {
        if (alive) setLoading(false);
      }
    };

    void load();
    return () => {
      alive = false;
    };
  }, [teamId]);

  const steps = useMemo<ActivationChecklistStep[]>(() => {
    const funnel = lifecycle?.funnel || {};
    const aiEntitlement = getAIEntitlement(teamData || null);
    const hasKnowledgeContent =
      Number(teamData?.knowledge_health_total || 0) > 0 ||
      Number(teamData?.knowledge_health_hit_count || 0) > 0 ||
      Boolean(teamData?.knowledge_health_last_run);

    const channelsDone =
      (Boolean(funnel.messenger_created) || Boolean(teamData?.trialStartTrigger)) &&
      (Boolean(funnel.widget_installed) || teamData?.installStatus === "installed");

    const teammatesDone = teammateCount > 1;
    const agentDone =
      Boolean(funnel.agent_created) ||
      Boolean(funnel.agent_assigned) ||
      Boolean(teamData?.defaultAgentId);
    const contentDone = hasHelpContent || hasKnowledgeContent;

    return CHECKLIST_DEFINITIONS.map((step) => {
      if (step.id === "channels") return { ...step, complete: channelsDone };
      if (step.id === "teammates") return { ...step, complete: teammatesDone };
      if (step.id === "agent") return { ...step, complete: agentDone };
      return {
        ...step,
        description: aiEntitlement.canUseAI
          ? "Upload knowledge and publish Help Center articles."
          : "Publish Help Center articles.",
        targetSection: aiEntitlement.canUseAI ? "ai-knowledge" : "help-center",
        complete: contentDone,
      };
    });
  }, [hasHelpContent, lifecycle?.funnel, teamData, teammateCount]);

  const completedCount = steps.filter((step) => step.complete).length;
  const progressPercent = Math.round((completedCount / Math.max(steps.length, 1)) * 100);
  const nextStep = steps.find((step) => !step.complete) || null;

  return {
    loading,
    steps,
    completedCount,
    progressPercent,
    nextStep,
  };
}

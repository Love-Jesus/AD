import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, ChevronUp, Circle } from "lucide-react";
import { collection, doc, limit, onSnapshot, query, where } from "firebase/firestore";

import { db } from "@/lib/firebase";
import { getAIEntitlement } from "@/services/entitlements";
import { TeamLifecycleState, getTeamLifecycleState } from "@/services/lifecycle";

export type SetupStepId =
  | "messenger"
  | "agent"
  | "content"
  | "install"
  | "go_live";

type GetSetupPanelProps = {
  teamId: string | null;
  compact?: boolean;
  storageKey?: string;
  onStepAction: (stepId: SetupStepId) => void;
};

type SetupStep = {
  id: SetupStepId;
  title: string;
  description: string;
  completed: boolean;
  ctaLabel: string;
};

const toBool = (value: any) => Boolean(value);

export function GetSetupPanel({
  teamId,
  compact = false,
  storageKey = "get-setup-panel-expanded",
  onStepAction,
}: GetSetupPanelProps) {
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const floatingRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState<boolean>(() => {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return false;
    return stored === "true";
  });
  const [lifecycle, setLifecycle] = useState<TeamLifecycleState | null>(null);
  const [teamData, setTeamData] = useState<Record<string, any> | null>(null);
  const [hasHelpContent, setHasHelpContent] = useState(false);
  const [expandedStepId, setExpandedStepId] = useState<SetupStepId | null>(null);
  const [floatingLeft, setFloatingLeft] = useState(16);
  const [floatingWidth, setFloatingWidth] = useState(720);
  const [floatingBottom, setFloatingBottom] = useState(24);

  useEffect(() => {
    localStorage.setItem(storageKey, expanded ? "true" : "false");
  }, [expanded, storageKey]);

  useEffect(() => {
    let alive = true;
    let unsubTeam = () => {};
    let unsubHelp = () => {};

    const load = async () => {
      if (!teamId) {
        if (alive) {
          setLifecycle(null);
          setTeamData(null);
          setHasHelpContent(false);
        }
        return;
      }

      const lifecycleState = await getTeamLifecycleState(teamId).catch(() => null);
      if (alive) setLifecycle(lifecycleState);

      unsubTeam = onSnapshot(doc(db, "teams", teamId), (snap) => {
        if (!alive) return;
        setTeamData(snap.exists() ? (snap.data() || {}) : null);
      });

      const q = query(
        collection(db, "teams", teamId, "help_articles"),
        where("status", "==", "published"),
        limit(1)
      );
      unsubHelp = onSnapshot(
        q,
        (snap) => {
          if (!alive) return;
          setHasHelpContent(!snap.empty);
        },
        () => {
          if (!alive) return;
          setHasHelpContent(false);
        }
      );
    };

    void load();
    return () => {
      alive = false;
      unsubTeam();
      unsubHelp();
    };
  }, [teamId]);

  const steps = useMemo<SetupStep[]>(() => {
    const funnel = lifecycle?.funnel || {};
    const aiEntitlement = getAIEntitlement(teamData || null);
    const hasKnowledgeContent =
      Number(teamData?.knowledge_health_total || 0) > 0 ||
      Number(teamData?.knowledge_health_hit_count || 0) > 0 ||
      toBool(teamData?.knowledge_health_last_run);
    const contentDone = hasHelpContent || hasKnowledgeContent;

    const messengerDone =
      (toBool(funnel?.messenger_created) || toBool(teamData?.trialStartTrigger)) &&
      (toBool(funnel?.widget_installed) || teamData?.installStatus === "installed");
    const agentDone =
      toBool(funnel?.agent_assigned) ||
      toBool(teamData?.defaultAgentId) ||
      toBool(funnel?.agent_created);
    const goLiveDone =
      toBool(funnel?.first_agent_reply_sent) ||
      toBool(teamData?.firstConversationHandledAt);

    return [
      {
        id: "messenger",
        title: "Connect your customer channels",
        description: "Set up Messenger and email in one place.",
        completed: messengerDone,
        ctaLabel: "Set up channels",
      },
      {
        id: "agent",
        title: "Configure your AI agent",
        description: "Your first AI agent is ready. Review behavior and default routing.",
        completed: agentDone,
        ctaLabel: "Configure agent",
      },
      {
        id: "content",
        title: "Add knowledge and help content",
        description: aiEntitlement.canUseAI
          ? "Upload knowledge and publish Help Center articles."
          : "Publish Help Center content.",
        completed: contentDone,
        ctaLabel: aiEntitlement.canUseAI ? "Add content" : "Open Help Center",
      },
      {
        id: "go_live",
        title: "Go live in inbox",
        description: "Receive a first message and send the first reply.",
        completed: goLiveDone,
        ctaLabel: "Go live",
      },
    ];
  }, [hasHelpContent, lifecycle?.funnel, teamData]);

  const completedCount = steps.filter((step) => step.completed).length;
  const nextStep = steps.find((step) => !step.completed);
  const defaultExpandedStepId = nextStep?.id || steps[0]?.id || null;
  const collapsedHint = nextStep?.description || "All setup steps complete.";

  useEffect(() => {
    setExpandedStepId((previous) => {
      if (previous && steps.some((step) => step.id === previous && !step.completed)) {
        return previous;
      }
      return defaultExpandedStepId;
    });
  }, [defaultExpandedStepId, steps]);

  useEffect(() => {
    if (!compact || !expanded) return;

    const updateFloatingPosition = () => {
      const viewportWidth = window.innerWidth;
      const maxWidth = Math.min(840, viewportWidth - 32);
      const anchorBounds = anchorRef.current?.getBoundingClientRect();
      const nextLeft = anchorBounds
        ? Math.min(Math.max(anchorBounds.left, 16), Math.max(16, viewportWidth - maxWidth - 16))
        : 16;
      const nextBottom = anchorBounds
        ? Math.max(window.innerHeight - anchorBounds.top + 12, 20)
        : 24;
      setFloatingWidth(maxWidth);
      setFloatingLeft(nextLeft);
      setFloatingBottom(nextBottom);
    };

    updateFloatingPosition();
    window.addEventListener("resize", updateFloatingPosition);
    window.addEventListener("scroll", updateFloatingPosition, true);
    return () => {
      window.removeEventListener("resize", updateFloatingPosition);
      window.removeEventListener("scroll", updateFloatingPosition, true);
    };
  }, [compact, expanded]);

  useEffect(() => {
    if (!compact || !expanded) return;

    const closeIfOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const withinAnchor = anchorRef.current?.contains(target);
      const withinFloating = floatingRef.current?.contains(target);
      if (!withinAnchor && !withinFloating) {
        setExpanded(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpanded(false);
      }
    };

    document.addEventListener("mousedown", closeIfOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeIfOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [compact, expanded]);

  const stepList = (
    <div className="mt-4 border-t border-[#d4d4d7] pt-2">
      {steps.map((step, index) => {
        const isExpanded = step.id === expandedStepId && !step.completed;
        return (
          <div
            key={step.id}
            className={`border-b border-[#d4d4d7] transition-colors duration-200 last:border-b-0 ${index === 0 ? "pt-2" : ""}`}
          >
            <div className="py-4">
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setExpandedStepId(step.id)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  {step.completed ? (
                    <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1f1f23] text-white">
                      <Check className="h-4 w-4" strokeWidth={3} />
                    </span>
                  ) : (
                    <Circle className="mt-0.5 h-8 w-8 shrink-0 text-[#c3c3c6]" strokeWidth={1.8} />
                  )}
                  <span className="min-w-0 text-[18px] font-semibold leading-[1.3] tracking-[-0.02em] text-[#1c1c1f]">
                    {step.title}
                  </span>
                </button>

                {!isExpanded && !step.completed && (
                  <button
                    type="button"
                    onClick={() => setExpandedStepId(step.id)}
                    className="mt-0.5 inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#aaaaae] transition hover:bg-[#dfdfe2] hover:text-[#67676c]"
                    aria-label={`Expand ${step.title}`}
                  >
                    <ChevronRight className="h-6 w-6" />
                  </button>
                )}
              </div>

              <div
                className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out ${
                  isExpanded ? "mt-3 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="overflow-hidden">
                  <div className="pl-11 pr-2">
                    <div className="max-w-[640px] text-[16px] leading-[1.4] tracking-[-0.01em] text-[#2f2f33]">
                      {step.description}
                    </div>
                    <button
                      type="button"
                      onClick={() => onStepAction(step.id)}
                      className="mt-4 inline-flex h-14 items-center rounded-full bg-[#1f1f23] px-7 text-[16px] font-semibold tracking-[-0.01em] text-white transition hover:bg-[#0e0e11]"
                    >
                      {step.ctaLabel}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <div
        ref={anchorRef}
        className="rounded-[30px] border border-[#d6d6da] bg-[#ececee] px-4 py-4 shadow-[0_8px_22px_rgba(0,0,0,0.14)]"
      >
        <button
          type="button"
          onClick={() => setExpanded((previous) => !previous)}
          className="m-0 flex w-full appearance-none items-center justify-between gap-3 border-0 bg-transparent p-0 text-left outline-none"
        >
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <Circle className="h-6 w-6 text-[#c8c8cc]" strokeWidth={1.8} />
              <span className="whitespace-nowrap text-[17px] leading-none font-semibold tracking-[-0.02em] text-[#1a1a1d]">
                Get set up
              </span>
              {!compact && (
                <>
                  <span className="text-[17px] font-medium text-[#86868a]">•</span>
                  <span className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.02em] text-[#86868a]">
                    {completedCount} / {steps.length} steps
                  </span>
                </>
              )}
            </span>
            {!expanded && (
              <span className="mt-2 block text-[14px] leading-[1.35] tracking-[-0.005em] text-[#2f2f33]">
                {collapsedHint}
              </span>
            )}
          </span>
          {expanded ? (
            <ChevronUp className="h-6 w-6 text-[#59595d]" />
          ) : (
            <ChevronDown className="h-6 w-6 text-[#59595d]" />
          )}
        </button>

        {!compact && (
          <div
            className={`overflow-hidden transition-all duration-300 ease-out ${expanded ? "max-h-[900px] opacity-100" : "max-h-0 opacity-0"}`}
          >
            {stepList}
          </div>
        )}
      </div>

      {compact && (
        <div
          ref={floatingRef}
          style={{
            left: floatingLeft,
            width: floatingWidth,
            bottom: floatingBottom,
          }}
          className={`fixed z-[120] rounded-[34px] border border-[#d6d6da] bg-[#ececee] px-7 py-6 shadow-[0_22px_72px_rgba(0,0,0,0.32)] transition-all duration-300 ease-out ${
            expanded ? "pointer-events-auto translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
          }`}
        >
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="m-0 flex w-full appearance-none items-center justify-between gap-3 border-0 bg-transparent p-0 text-left outline-none"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Circle className="h-7 w-7 shrink-0 text-[#c8c8cc]" strokeWidth={1.8} />
              <span className="whitespace-nowrap text-[24px] leading-none font-semibold tracking-[-0.02em] text-[#1a1a1d]">
                Get set up
              </span>
              <span className="text-[24px] font-medium leading-none text-[#86868a]">•</span>
              <span className="whitespace-nowrap text-[24px] leading-none font-semibold tracking-[-0.02em] text-[#86868a]">
                {completedCount} / {steps.length} steps
              </span>
            </span>
            <ChevronDown className="h-7 w-7 text-[#59595d]" />
          </button>
          {stepList}
        </div>
      )}
    </>
  );
}

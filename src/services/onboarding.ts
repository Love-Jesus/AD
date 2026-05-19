import { getDoc, doc } from "firebase/firestore";

import { db } from "@/lib/firebase";
import { ensureDefaultAgent } from "@/services/agents";
import { createTrialSubscription } from "@/services/stripe";
import { addTeamMember, getTeamMemberByUserId } from "@/services/teamMembers";
import { createTeam, getTeamById, getTeamByOwnerId, updateTeam } from "@/services/teams";
import { createUserProfile, getUserProfile, updateUserProfile } from "@/services/users";
import { ensurePrimaryWidget, updateWidgetRouting } from "@/services/widgets";

export type WorkspaceTrialPlan = "core" | "autonomous" | "agency";

export type ProvisionWorkspaceAndTrialInput = {
  uid: string;
  email: string;
  displayName: string;
  companyName: string;
  companySize?: string;
  planType?: WorkspaceTrialPlan;
  trialStartTrigger?:
    | "signup"
    | "login_repair"
    | "copied_embed"
    | "sent_to_dev"
    | "install_detected"
    | "published";
};

export type ProvisionWorkspaceAndTrialResult = {
  teamId: string;
  subscriptionStatus: string | null;
  trialStarted: boolean;
  trialActivationError: string | null;
  createdWorkspace: boolean;
  workspaceDefaultsReady: boolean;
  workspaceDefaultsError: string | null;
};

const ENTITLED_STATUSES = new Set(["trialing", "active", "past_due", "unpaid", "incomplete"]);

const isActiveMembershipStatus = (status?: string | null) =>
  !status || (status !== "removed" && status !== "invited");

export const provisionWorkspaceAndTrial = async (
  input: ProvisionWorkspaceAndTrialInput
): Promise<ProvisionWorkspaceAndTrialResult> => {
  const email = (input.email || "").trim().toLowerCase();
  const displayName = (input.displayName || "").trim() || email.split("@")[0] || "User";
  const planType = input.planType || "core";

  const profile = await getUserProfile(input.uid);
  if (!profile) {
    await createUserProfile({
      uid: input.uid,
      email,
      displayName,
      trialType: planType === "autonomous" ? "autonomous" : "core",
    });
  } else {
    const profilePatch: Record<string, unknown> = {};
    if (!profile.displayName && displayName) profilePatch.displayName = displayName;
    if (!profile.email && email) profilePatch.email = email;
    if (Object.keys(profilePatch).length > 0) {
      await updateUserProfile(input.uid, profilePatch);
    }
  }

  let createdWorkspace = false;
  let teamId: string | null = null;

  try {
    const membership = await getTeamMemberByUserId(input.uid);
    if (membership?.teamId && isActiveMembershipStatus(membership.status)) {
      teamId = membership.teamId;
    }
  } catch (membershipError) {
    console.warn("Membership lookup failed during provisioning, continuing:", membershipError);
  }

  if (!teamId) {
    try {
      const ownedTeam = await getTeamByOwnerId(input.uid);
      if (ownedTeam?.id) {
        teamId = ownedTeam.id;
        await addTeamMember(input.uid, teamId, "admin");
      }
    } catch (ownedTeamError) {
      console.warn("Owner workspace lookup failed during provisioning, continuing:", ownedTeamError);
    }
  }

  if (!teamId) {
    const fallbackTeamName = input.companyName.trim() || `${displayName.split(" ")[0] || "Personal"}'s Workspace`;
    teamId = await createTeam(fallbackTeamName, input.uid, "free", planType);
    await addTeamMember(input.uid, teamId, "admin");
    createdWorkspace = true;
  }

  const team = await getTeamById(teamId);
  if (!team) {
    throw new Error("Failed to load workspace after provisioning.");
  }

  const companyName = input.companyName.trim();
  if (companyName) {
    const updates: Record<string, unknown> = {};
    if (!team.companyName) updates.companyName = companyName;
    if (!team.name || team.name.endsWith("Workspace")) updates.name = companyName;
    if (input.companySize && !team.companySize) updates.companySize = input.companySize;
    if (Object.keys(updates).length > 0) {
      await updateTeam(teamId, updates);
    }
  }

  let workspaceDefaultsReady = true;
  let workspaceDefaultsError: string | null = null;

  try {
    const { defaultAgentId } = await ensureDefaultAgent(teamId);
    const { widget: primaryWidget } = await ensurePrimaryWidget({
      teamId,
      teamName: companyName || team.name || displayName,
    });

    if (defaultAgentId && primaryWidget.id) {
      const currentRouting = primaryWidget.routing || {
        firstResponder: "human" as const,
        aiState: "off" as const,
        talkToHumanEnabled: false,
        agentId: null,
      };

      if (currentRouting.agentId !== defaultAgentId) {
        await updateWidgetRouting(primaryWidget.id, {
          ...currentRouting,
          firstResponder: currentRouting.firstResponder ?? "human",
          aiState: currentRouting.aiState ?? "off",
          talkToHumanEnabled: currentRouting.talkToHumanEnabled ?? false,
          agentId: defaultAgentId,
        });
      }
    }
  } catch (resourceProvisionError) {
    workspaceDefaultsReady = false;
    workspaceDefaultsError =
      resourceProvisionError instanceof Error
        ? resourceProvisionError.message
        : String(resourceProvisionError);
    console.error("Workspace defaults provisioning failed:", resourceProvisionError);
  }

  let trialStarted = false;
  let trialActivationError: string | null = null;
  let subscriptionStatus = team.subscriptionStatus || null;

  if (!ENTITLED_STATUSES.has(subscriptionStatus || "")) {
    try {
      const trial = await createTrialSubscription({
        planType,
        trialStartTrigger: input.trialStartTrigger || "signup",
      });
      trialStarted = true;
      subscriptionStatus = trial.status;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes("already has an active subscription")) {
        trialStarted = false;
      } else {
        trialActivationError = message;
      }

      const freshTeam = await getDoc(doc(db, "teams", teamId));
      if (freshTeam.exists()) {
        subscriptionStatus = (freshTeam.data()?.subscriptionStatus as string | null) || subscriptionStatus;
      }
    }
  }

  return {
    teamId,
    subscriptionStatus,
    trialStarted,
    trialActivationError,
    createdWorkspace,
    workspaceDefaultsReady,
    workspaceDefaultsError,
  };
};

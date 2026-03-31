import { getFunctions, httpsCallable } from "firebase/functions";
import { logger } from "@/utils/logger";

type EnsureTeamAuthMirrorResponse = {
  ok: boolean;
  mirroredTeams: string[];
};

export const ensureTeamAuthMirror = async (teamId: string): Promise<EnsureTeamAuthMirrorResponse | null> => {
  if (!teamId) return null;

  try {
    const functions = getFunctions();
    const callable = httpsCallable<{ teamId: string }, EnsureTeamAuthMirrorResponse>(
      functions,
      "ensureTeamAuthMirror"
    );
    const result = await callable({ teamId });
    return result.data;
  } catch (error) {
    logger.warn("Failed to ensure team_auth mirror membership", {
      teamId,
      message: (error as { message?: string })?.message || String(error)
    });
    return null;
  }
};

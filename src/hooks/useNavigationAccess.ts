import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

import { auth, db } from "@/lib/firebase";
import { getTeamMemberByUserId } from "@/services/teamMembers";
import { getCurrentUserTeam } from "@/services/teams";

const isActiveMembership = (status?: string) =>
  !status || (status !== "removed" && status !== "invited");

export type NavigationAccessState = {
  isAdmin: boolean;
  hasTeam: boolean;
  isPremium: boolean;
  loading: boolean;
};

const INITIAL_STATE: NavigationAccessState = {
  isAdmin: false,
  hasTeam: false,
  isPremium: false,
  loading: true,
};

export const useNavigationAccess = (): NavigationAccessState => {
  const [state, setState] = useState<NavigationAccessState>(INITIAL_STATE);
  const [userId, setUserId] = useState<string | null>(
    auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.uid : null
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUserId(user && !user.isAnonymous ? user.uid : null);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let cancelled = false;

    const resolveAccess = async () => {
      if (!userId) {
        if (!cancelled) {
          setState({ ...INITIAL_STATE, loading: false });
        }
        return;
      }

      try {
        const [userSnap, teamMember, team] = await Promise.all([
          getDoc(doc(db, "users", userId)),
          getTeamMemberByUserId(userId),
          getCurrentUserTeam(userId),
        ]);

        const globalRole = userSnap.exists() ? userSnap.data()?.role : null;
        const isGlobalAdmin = globalRole === "admin" || globalRole === "super_admin";
        const isTeamOwner =
          (typeof team?.ownerId === "string" && team.ownerId === userId) ||
          teamMember?.teamOwnerId === userId;
        const isTeamAdmin =
          Boolean(teamMember?.role === "admin") && isActiveMembership(teamMember?.status);
        const hasTeam = Boolean(team?.id || teamMember?.teamId);

        const subscriptionStatus = team?.subscriptionStatus;
        const subscriptionTier = team?.subscriptionTier;
        const planType = team?.planType;
        const isPremium = Boolean(
          subscriptionStatus === "active" ||
            subscriptionStatus === "trialing" ||
            (typeof subscriptionTier === "string" && subscriptionTier !== "free") ||
            (typeof planType === "string" && planType.length > 0)
        );

        if (!cancelled) {
          setState({
            isAdmin: isGlobalAdmin || isTeamOwner || isTeamAdmin,
            hasTeam,
            isPremium,
            loading: false,
          });
        }
      } catch (error) {
        console.error("Failed to resolve navigation access:", error);
        if (!cancelled) {
          setState({ ...INITIAL_STATE, loading: false });
        }
      }
    };

    void resolveAccess();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return state;
};

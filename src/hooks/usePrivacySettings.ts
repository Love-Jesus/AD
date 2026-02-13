import { useEffect, useState } from "react";
import { useAuth } from "@/lib/useAuth";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { listenToPrivacySettings, PrivacySettings } from "@/services/privacy";

export const usePrivacySettings = () => {
  const { user } = useAuth();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [settings, setSettings] = useState<PrivacySettings>({ retentionDays: 90, auditRetentionDays: 365 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let active = true;
    getPrimaryTeamId()
      .then((id) => {
        if (!active) return;
        if (!id) {
          setError("No team selected");
          setLoading(false);
          return;
        }
        setTeamId(id);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || "Failed to load team");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!teamId) return;
    const unsubscribe = listenToPrivacySettings(
      teamId,
      (next) => {
        setSettings(next);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [teamId]);

  return { teamId, settings, loading, error };
};

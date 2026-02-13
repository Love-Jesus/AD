/**
 * Custom hook for dashboard analytics
 * Provides real-time dashboard metrics and data
 */

import { useState, useEffect, useCallback } from 'react';
import { useTeamContext } from '@/hooks/useTeamContext';
import { dashboardAnalytics, DashboardMetrics } from '@/services/dashboardAnalytics';

export interface UseDashboardAnalyticsReturn {
  metrics: DashboardMetrics | null;
  loading: boolean;
  error: string | null;
  refreshMetrics: () => Promise<void>;
  timePeriod: string;
  setTimePeriod: (period: string) => void;
}

export const useDashboardAnalytics = (): UseDashboardAnalyticsReturn => {
  const { currentTeamId, isInitialized, loading: teamLoading } = useTeamContext();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timePeriod, setTimePeriod] = useState('30d');

  // Initialize analytics service
  useEffect(() => {
    const initializeAnalytics = async () => {
      // Wait for team context to be fully initialized
      if (teamLoading || !isInitialized) {
        console.log('Waiting for team context to initialize...');
        return;
      }

      if (!currentTeamId) {
        console.error('Dashboard analytics error: No team ID found');
        setError('No team ID found');
        setLoading(false);
        return;
      }

      try {
        setError(null); // Clear any previous errors
        await dashboardAnalytics.initialize(currentTeamId);
        console.log('Dashboard analytics initialized for team:', currentTeamId);
      } catch (err) {
        console.error('Failed to initialize analytics:', err);
        setError('Failed to initialize analytics');
        setLoading(false);
      }
    };

    initializeAnalytics();
  }, [currentTeamId, isInitialized, teamLoading]);

  // Fetch metrics when team or time period changes
  useEffect(() => {
    const fetchMetrics = async () => {
      if (!currentTeamId || !isInitialized) return;

      try {
        setLoading(true);
        setError(null);
        
        console.log('Fetching dashboard metrics for team:', currentTeamId, 'period:', timePeriod);
        const dashboardMetrics = await dashboardAnalytics.getDashboardMetrics(timePeriod);
        setMetrics(dashboardMetrics);
      } catch (err) {
        console.error('Error fetching dashboard metrics:', err);
        setError(err instanceof Error ? err.message : 'Failed to fetch metrics');
      } finally {
        setLoading(false);
      }
    };

    if (currentTeamId && isInitialized) {
      fetchMetrics();
    }
  }, [currentTeamId, isInitialized, timePeriod]); // Direct dependencies

  // Create fetchMetrics callback for manual refresh
  const fetchMetricsCallback = useCallback(async () => {
    if (!currentTeamId || !isInitialized) return;

    try {
      setLoading(true);
      setError(null);
      
      const dashboardMetrics = await dashboardAnalytics.getDashboardMetrics(timePeriod);
      setMetrics(dashboardMetrics);
    } catch (err) {
      console.error('Error fetching dashboard metrics:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch metrics');
    } finally {
      setLoading(false);
    }
  }, [currentTeamId, isInitialized, timePeriod]);

  // Set up real-time listeners (only once when we have metrics)
  useEffect(() => {
    if (!currentTeamId || !metrics) return;

    const unsubscribe = dashboardAnalytics.setupRealTimeListeners((updatedMetrics) => {
      setMetrics(prevMetrics => {
        if (!prevMetrics) return prevMetrics;
        
        return {
          ...prevMetrics,
          ...updatedMetrics
        };
      });
    });

    return unsubscribe;
  }, [currentTeamId]); // Only depend on teamId, not metrics to prevent re-setup

  // Refresh metrics manually
  const refreshMetrics = useCallback(async () => {
    await fetchMetricsCallback();
  }, [fetchMetricsCallback]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      dashboardAnalytics.cleanup();
    };
  }, []);

  return {
    metrics,
    loading,
    error,
    refreshMetrics,
    timePeriod,
    setTimePeriod
  };
};

export default useDashboardAnalytics;

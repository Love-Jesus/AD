import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';

export type OpsAiMode = 'normal' | 'disabled' | 'degraded' | 'handoff_only';

export type OpsMetricCard = {
  count5m: number;
  count1h: number;
};

export type OpsTopOffender = {
  teamId: string;
  teamName: string;
  aiMode: OpsAiMode;
  requestsToday: number;
  tokensToday: number;
  requests7d: number;
  tokens7d: number;
  requestLimit: number;
  tokenLimit: number;
  limitsEnabled: boolean;
};

export type OpsIncident = {
  id: string;
  time: string;
  component: 'ai' | 'email' | 'widget' | 'functions';
  teamId: string | null;
  teamName: string;
  severity: 'info' | 'warn' | 'error';
  type: string;
  source: string;
  message: string;
};

export type OpsSnapshot = {
  generatedAt: string;
  cards: {
    aiErrors: OpsMetricCard;
    emailFailures: OpsMetricCard;
    widgetErrors: OpsMetricCard;
    functionErrors: OpsMetricCard;
  };
  usage: {
    topOffenders: OpsTopOffender[];
    nearQuota: Array<OpsTopOffender & { ratio: number }>;
    overQuota: Array<OpsTopOffender & { ratio: number }>;
  };
  incidents: OpsIncident[];
};

export type OpsTeamDrilldown = {
  team: {
    id: string;
    name: string;
    subscriptionStatus: string;
    aiMode: OpsAiMode;
  };
  usage: {
    requestsToday: number;
    tokensToday: number;
    requests7d: number;
    tokens7d: number;
  };
  errorCounts: {
    ai: number;
    email: number;
    widget: number;
    functions: number;
    rules: number;
  };
  health: {
    helpCenterEnabled: boolean;
    helpCenterDomainVerified: boolean;
    emailDeliverability: {
      spf: string;
      dkim: string;
      dmarc: string;
      lastCheckedAt: number | null;
    };
    lastConversationActivityAt: string | null;
  };
  recentIncidents: Array<{
    id: string;
    time: string | null;
    type: string;
    source: string;
    severity: 'info' | 'warn' | 'error';
    component: 'ai' | 'email' | 'widget' | 'functions';
    message: string;
  }>;
};

export async function fetchOpsSnapshot(): Promise<OpsSnapshot> {
  const callable = httpsCallable<{}, OpsSnapshot>(functions, 'opsGetMinimumSnapshot');
  const result = await callable({});
  return result.data;
}

export async function fetchOpsTeamDrilldown(teamId: string): Promise<OpsTeamDrilldown> {
  const callable = httpsCallable<{ teamId: string }, OpsTeamDrilldown>(functions, 'opsGetTeamDrilldown');
  const result = await callable({ teamId });
  return result.data;
}

export async function setTeamAiMode(teamId: string, mode: OpsAiMode): Promise<void> {
  const callable = httpsCallable<{ teamId: string; mode: OpsAiMode }, { success: boolean }>(
    functions,
    'opsSetTeamAiMode'
  );
  await callable({ teamId, mode });
}

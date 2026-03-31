import { httpsCallable } from "firebase/functions";

import { auth, functions } from "@/lib/firebase";
import { getFunctionsBaseUrl } from "@/lib/runtime-config";

export type OpsVerificationCheck = {
  name: string;
  ok: boolean;
  details?: string;
};

export type OpsVerificationResult = {
  status: "PASS" | "FAIL";
  checks: OpsVerificationCheck[];
  generatedAt: number;
  teamId?: string | null;
  widgetId?: string | null;
};

export const getOpsActivationSnapshot = async () => {
  const callable = httpsCallable(functions, "opsGetActivationSnapshot");
  const result = await callable({});
  return result.data as {
    totals: {
      users: number;
      workspaces: number;
      widgets: number;
      trialsActive: number;
      paidActive: number;
      activated: number;
      activationRate: number;
    };
    stuckBreakdown: Record<string, number>;
    rows: Array<Record<string, any>>;
    generatedAt: number;
  };
};

export const getOpsIncidentStream = async (limit = 40) => {
  const callable = httpsCallable(functions, "opsGetIncidentStream");
  const result = await callable({ limit });
  return (result.data as { incidents: Array<Record<string, any>> }).incidents || [];
};

export const getOpsWorkspaceDrilldown = async (teamId: string) => {
  const callable = httpsCallable(functions, "opsGetWorkspaceDrilldown");
  const result = await callable({ teamId });
  return result.data as {
    team: Record<string, any>;
    lifecycle: Record<string, any> | null;
    widgets: Array<Record<string, any>>;
    agents: Array<Record<string, any>>;
    events: Array<Record<string, any>>;
    incidents: Array<Record<string, any>>;
  };
};

export const setOpsWorkspaceControls = async (
  teamId: string,
  controls: {
    widgetDisabled?: boolean;
    rateLimitPerMinute?: number | null;
    freezeOutboundEmail?: boolean;
  }
) => {
  const callable = httpsCallable(functions, "opsSetWorkspaceControls");
  const result = await callable({ teamId, controls });
  return result.data as { success: boolean; controls: Record<string, any> };
};

export const triggerOpsSentryProbeCallable = async (mode: "throw" | "message" = "message") => {
  const callable = httpsCallable(functions, "opsSentryProbe");
  const result = await callable({ mode });
  return result.data as Record<string, any>;
};

export const triggerOpsSentryProbeHttp = async (mode: "throw" | "http_500" = "throw") => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Must be signed in as super admin to run HTTP Sentry probe.");
  }

  const idToken = await user.getIdToken(true);
  const baseUrl = getFunctionsBaseUrl();
  if (!baseUrl) {
    throw new Error("Functions base URL is not configured.");
  }

  const response = await fetch(`${baseUrl}/opsSentryProbeHttp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ mode }),
  });

  const text = await response.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // Keep raw text when the response is not JSON.
  }

  return {
    ok: response.ok,
    status: response.status,
    body,
    rawText: text,
    url: `${baseUrl}/opsSentryProbeHttp`,
  };
};

export const getOpsRuntimeDiagnosticsHttp = async () => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Must be signed in as super admin to run ops diagnostics.");
  }

  const idToken = await user.getIdToken(true);
  const baseUrl = getFunctionsBaseUrl();
  if (!baseUrl) {
    throw new Error("Functions base URL is not configured.");
  }

  const response = await fetch(`${baseUrl}/opsRuntimeDiagnosticsHttp`, {
    method: "GET",
    headers: {
      authorization: `Bearer ${idToken}`,
    },
  });

  const text = await response.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // keep raw body
  }

  return {
    ok: response.ok,
    status: response.status,
    body,
    rawText: text,
    url: `${baseUrl}/opsRuntimeDiagnosticsHttp`,
  };
};

export const runOpsBillingVerification = async (teamId?: string) => {
  const callable = httpsCallable(functions, "opsVerifyBilling");
  const result = await callable({ teamId: teamId || null });
  return result.data as OpsVerificationResult;
};

export const runOpsPrivacyVerification = async (teamId: string) => {
  const callable = httpsCallable(functions, "opsVerifyPrivacy");
  const result = await callable({ teamId });
  return result.data as OpsVerificationResult;
};

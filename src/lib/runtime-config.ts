const trimTrailingSlash = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\/+$/, "");
};

const DEFAULT_WIDGET_BASE_URL = "https://widget.adealo.com";
const LEGACY_WIDGET_SCRIPT_HOSTS = new Set(["adealo.com", "www.adealo.com"]);

const normalizeWidgetScriptUrl = (value: unknown): string => {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.replace(/\/+$/, "");
    if (LEGACY_WIDGET_SCRIPT_HOSTS.has(host) && pathname === "/dist/widget.js") {
      const next = new URL(`${DEFAULT_WIDGET_BASE_URL}/widget.js`);
      next.search = parsed.search;
      return next.toString();
    }
    return parsed.toString();
  } catch {
    return trimTrailingSlash(trimmed);
  }
};

const getFirebaseProjectId = (): string =>
  ((import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) || "").trim();

const isBrowser = (): boolean => typeof window !== "undefined";

const isLocalHost = (): boolean => {
  if (!isBrowser()) return false;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
};

const isLocalFunctionsUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return value.includes("localhost:") || value.includes("127.0.0.1:");
  }
};

export const getFunctionsBaseUrl = (): string => {
  const configuredCandidates = [
    isBrowser() ? (window as any).ADEALO_FUNCTIONS_BASE_URL : undefined,
    isBrowser() ? (window as any).ADEALO_API_BASE_URL : undefined,
    import.meta.env.VITE_ADEALO_FUNCTIONS_BASE_URL as string | undefined,
    import.meta.env.VITE_API_URL as string | undefined,
  ];

  for (const candidate of configuredCandidates) {
    const normalized = trimTrailingSlash(candidate);
    if (normalized && isBrowser() && !isLocalHost() && isLocalFunctionsUrl(normalized)) {
      continue;
    }
    if (normalized) return normalized;
  }

  const projectId = getFirebaseProjectId();
  if ((import.meta as any).env?.DEV || isLocalHost()) {
    return `http://localhost:5001/${projectId || "demo-project"}/us-central1`;
  }
  return projectId ? `https://us-central1-${projectId}.cloudfunctions.net` : "";
};

export const getAppBaseUrl = (): string => {
  const configuredCandidates = [
    isBrowser() ? (window as any).ADEALO_APP_BASE_URL : undefined,
    import.meta.env.VITE_APP_BASE_URL as string | undefined,
    import.meta.env.VITE_PUBLIC_APP_URL as string | undefined,
  ];

  for (const candidate of configuredCandidates) {
    const normalized = trimTrailingSlash(candidate);
    if (normalized) return normalized;
  }

  if (isBrowser()) {
    return trimTrailingSlash(window.location.origin);
  }

  const projectId = getFirebaseProjectId();
  return projectId ? `https://${projectId}.web.app` : "";
};

export const getWidgetBaseUrl = (): string => {
  const configuredCandidates = [
    isBrowser() ? (window as any).ADEALO_WIDGET_BASE_URL : undefined,
    import.meta.env.VITE_WIDGET_BASE_URL as string | undefined,
  ];

  for (const candidate of configuredCandidates) {
    const normalized = trimTrailingSlash(candidate);
    if (normalized) return normalized;
  }

  if (isLocalHost()) {
    return getAppBaseUrl();
  }

  return DEFAULT_WIDGET_BASE_URL;
};

export const getWidgetScriptUrl = (): string => {
  const configuredCandidates = [
    isBrowser() ? (window as any).ADEALO_WIDGET_SCRIPT_URL : undefined,
    import.meta.env.VITE_WIDGET_SCRIPT_URL as string | undefined,
  ];
  const configured =
    configuredCandidates
      .map((candidate) => normalizeWidgetScriptUrl(candidate))
      .find(Boolean) || "";
  const scriptVersion = ((import.meta.env.VITE_WIDGET_SCRIPT_VERSION as string | undefined) || "").trim();
  const withVersion = (url: string): string => {
    if (!url || !scriptVersion) return url;
    return `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(scriptVersion)}`;
  };
  if (configured) return withVersion(configured);

  const widgetBaseUrl = getWidgetBaseUrl();
  if (widgetBaseUrl) {
    return withVersion(`${widgetBaseUrl}/widget.js`);
  }

  const appBaseUrl = getAppBaseUrl();
  return appBaseUrl ? withVersion(`${appBaseUrl}/dist/widget.js`) : "";
};

export const getBaselineAllowedOrigins = (): string[] => {
  const origins = new Set<string>();
  const appBase = getAppBaseUrl();

  if (appBase) {
    try {
      origins.add(new URL(appBase).origin.toLowerCase());
    } catch {
      // Ignore malformed runtime base URL.
    }
  }

  const projectId = getFirebaseProjectId();
  if (projectId) {
    origins.add(`https://${projectId}.web.app`);
    origins.add(`https://${projectId}.firebaseapp.com`);
  }

  return Array.from(origins);
};

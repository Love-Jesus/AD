type SentryInitOptions = {
  dsn: string;
  environment: string;
  release?: string;
  sendDefaultPii: boolean;
  tracesSampleRate: number;
  replaysSessionSampleRate: number;
  replaysOnErrorSampleRate: number;
  beforeSend?: (event: unknown) => unknown;
  beforeBreadcrumb?: (breadcrumb: unknown) => unknown;
  [key: string]: unknown;
};

declare global {
  interface Window {
    Sentry?: {
      init: (options: SentryInitOptions) => void;
      onLoad?: (callback: () => void) => void;
      setTag?: (key: string, value: string) => void;
      setContext?: (name: string, context: Record<string, unknown>) => void;
      captureException?: (error: unknown) => void;
    };
    __ADEALO_PLATFORM_SENTRY_INITIALIZED?: boolean;
  }
}

const DEFAULT_DSN =
  "";

const parseNumberEnv = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const clampSampleRate = (value: number, fallback: number): number => {
  if (!Number.isFinite(value)) return fallback;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
};

const parseBooleanEnv = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return fallback;
};

const resolveSentryLoaderUrl = (dsn: string, explicitUrl?: string): string | null => {
  const trimmedExplicit = explicitUrl?.trim();
  if (trimmedExplicit) return trimmedExplicit;

  try {
    const parsed = new URL(dsn);
    const publicKey = parsed.username;
    if (!publicKey) return null;
    const useDeCdn = parsed.hostname.includes(".de.sentry.io");
    const cdnHost = useDeCdn ? "js-de.sentry-cdn.com" : "js.sentry-cdn.com";
    return `https://${cdnHost}/${publicKey}.min.js`;
  } catch {
    return null;
  }
};

const scrubSensitiveKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => scrubSensitiveKeys(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  const sensitiveKeyPattern = /(authorization|cookie|token|secret|password|api[-_]?key|session)/i;
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (sensitiveKeyPattern.test(key)) {
      out[key] = "[REDACTED]";
      continue;
    }
    if (key === "url" && typeof raw === "string") {
      try {
        const url = new URL(raw);
        url.search = "";
        out[key] = url.toString();
        continue;
      } catch {
        out[key] = raw;
        continue;
      }
    }
    out[key] = scrubSensitiveKeys(raw);
  }
  return out;
};

const beforeSend = (event: unknown): unknown => scrubSensitiveKeys(event);
const beforeBreadcrumb = (breadcrumb: unknown): unknown => scrubSensitiveKeys(breadcrumb);

const loadSentryScript = async (scriptUrl: string): Promise<void> => {
  if (window.Sentry) return;

  const existing = document.querySelector<HTMLScriptElement>('script[data-adealo-platform-sentry="true"]');
  if (existing) {
    if (existing.dataset.adealoPlatformSentryLoaded === "true") {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load platform Sentry script")), {
        once: true,
      });
    });
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.crossOrigin = "anonymous";
    script.async = true;
    script.defer = true;
    script.dataset.adealoPlatformSentry = "true";
    script.onload = () => {
      script.dataset.adealoPlatformSentryLoaded = "true";
      resolve();
    };
    script.onerror = () => reject(new Error("Failed to load platform Sentry script"));
    document.head.appendChild(script);
  });
};

export const initPlatformSentry = async (): Promise<void> => {
  const dsn = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim() || DEFAULT_DSN;
  const enabledDefault = Boolean(dsn);
  const enabled = parseBooleanEnv(import.meta.env.VITE_SENTRY_ENABLED as string | undefined, enabledDefault);
  if (!enabled || !dsn || window.__ADEALO_PLATFORM_SENTRY_INITIALIZED) {
    return;
  }

  const scriptUrl = resolveSentryLoaderUrl(dsn, import.meta.env.VITE_SENTRY_LOADER_URL as string | undefined);
  if (!scriptUrl) {
    console.warn("Platform Sentry initialization skipped: unable to resolve loader script URL from DSN");
    return;
  }
  const options: SentryInitOptions = {
    dsn,
    environment: (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) || import.meta.env.MODE,
    release: (import.meta.env.VITE_SENTRY_RELEASE as string | undefined) || undefined,
    sendDefaultPii: parseBooleanEnv(import.meta.env.VITE_SENTRY_SEND_DEFAULT_PII as string | undefined, false),
    tracesSampleRate: clampSampleRate(
      parseNumberEnv(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE as string | undefined, 0.2),
      0.2
    ),
    replaysSessionSampleRate: clampSampleRate(
      parseNumberEnv(import.meta.env.VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE as string | undefined, 0.05),
      0.05
    ),
    replaysOnErrorSampleRate: clampSampleRate(
      parseNumberEnv(import.meta.env.VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE as string | undefined, 1),
      1
    ),
    beforeSend,
    beforeBreadcrumb,
  };

  try {
    await loadSentryScript(scriptUrl);
    const init = () => {
      if (!window.Sentry || window.__ADEALO_PLATFORM_SENTRY_INITIALIZED) return;
      window.Sentry.init(options);
      window.__ADEALO_PLATFORM_SENTRY_INITIALIZED = true;
      window.Sentry.setTag?.("app", "adealo-platform");
      window.Sentry.setTag?.("component", "web-app");
      window.Sentry.setContext?.("runtime", {
        mode: import.meta.env.MODE,
        host: window.location.host,
        path: window.location.pathname,
      });
    };

    if (window.Sentry?.onLoad) {
      window.Sentry.onLoad(init);
      return;
    }
    init();
  } catch (error) {
    console.warn("Platform Sentry initialization failed:", error);
  }
};

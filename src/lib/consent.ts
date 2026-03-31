export type ConsentPreferences = {
  essential: true;
  analytics: boolean;
  updatedAt: string;
  source: "banner" | "settings" | "migration";
};

const CONSENT_STORAGE_KEY = "adealo_consent_v1";
const CONSENT_EVENT_NAME = "adealo:consent-updated";

const isBrowser = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

const parseConsent = (raw: string | null): ConsentPreferences | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentPreferences>;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.essential !== true) return null;
    if (typeof parsed.analytics !== "boolean") return null;
    if (typeof parsed.updatedAt !== "string") return null;
    if (parsed.source !== "banner" && parsed.source !== "settings" && parsed.source !== "migration") {
      return null;
    }
    return parsed as ConsentPreferences;
  } catch {
    return null;
  }
};

export const getConsentPreferences = (): ConsentPreferences | null => {
  if (!isBrowser()) return null;
  return parseConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY));
};

export const hasConsentDecision = (): boolean => Boolean(getConsentPreferences());

export const hasAnalyticsConsent = (): boolean => Boolean(getConsentPreferences()?.analytics);

export const setConsentPreferences = (
  analytics: boolean,
  source: ConsentPreferences["source"] = "banner"
): ConsentPreferences => {
  const next: ConsentPreferences = {
    essential: true,
    analytics,
    updatedAt: new Date().toISOString(),
    source,
  };

  if (isBrowser()) {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent(CONSENT_EVENT_NAME, {
        detail: next,
      })
    );
  }

  return next;
};

export const CONSENT_EVENTS = {
  updated: CONSENT_EVENT_NAME,
} as const;


const parseBoolean = (value: unknown, fallback: boolean): boolean => {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return fallback;
};

/**
 * Launch flags for reducing scope to the website-support MVP.
 * Defaults intentionally bias toward hidden/frozen non-core surfaces.
 */
export const launchFlags = {
  workflows: parseBoolean(import.meta.env.VITE_FEATURE_WORKFLOWS, false),
  supportEmailChannel: parseBoolean(import.meta.env.VITE_FEATURE_SUPPORT_EMAIL, false),
  integrations: parseBoolean(import.meta.env.VITE_FEATURE_INTEGRATIONS, false),
  agencyExperience: parseBoolean(import.meta.env.VITE_FEATURE_AGENCY, false),
  advancedAutomations: parseBoolean(import.meta.env.VITE_FEATURE_AUTOMATIONS, false),
  helpCenterCustomDomains: parseBoolean(
    import.meta.env.VITE_FEATURE_HELP_CENTER_CUSTOM_DOMAINS,
    true
  ),
} as const;

import { useMemo, useState } from "react";
import { hasConsentDecision, setConsentPreferences } from "@/lib/consent";

export function CookieConsentBanner() {
  const [hidden, setHidden] = useState(false);
  const shouldShow = useMemo(() => !hidden && !hasConsentDecision(), [hidden]);

  if (!shouldShow) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[80] border-t border-border bg-background/95 p-4 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">Cookie preferences</p>
          <p className="text-xs text-muted-foreground">
            We use essential cookies for security and app functionality. Analytics/monitoring is optional and
            only enabled with your consent.
            {" "}
            <a className="underline hover:text-foreground" href="/privacy">
              Privacy policy
            </a>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-md border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/50"
            onClick={() => {
              setConsentPreferences(false, "banner");
              setHidden(true);
            }}
          >
            Essential only
          </button>
          <button
            type="button"
            className="rounded-md bg-foreground px-3 py-2 text-xs font-medium text-background hover:opacity-90"
            onClick={() => {
              setConsentPreferences(true, "banner");
              setHidden(true);
            }}
          >
            Accept all
          </button>
        </div>
      </div>
    </div>
  );
}


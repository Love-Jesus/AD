import { useMemo, useState } from "react";
import { hasConsentDecision, setConsentPreferences } from "@/lib/consent";

export function CookieConsentBanner() {
  const [hidden, setHidden] = useState(false);
  const shouldShow = useMemo(() => !hidden && !hasConsentDecision(), [hidden]);

  if (!shouldShow) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[80] p-4 sm:p-5">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 rounded-[22px] border border-[#e4e1d8] bg-[#fbfaf7]/95 p-4 shadow-[0_18px_60px_rgba(28,25,20,0.14)] backdrop-blur-xl dark:border-white/10 dark:bg-[#181a23]/95 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <p className="text-[15px] font-semibold tracking-normal text-[#171717] dark:text-white">Cookie preferences</p>
          <p className="text-[13px] leading-5 text-[#66645e] dark:text-slate-300">
            We use essential cookies for security and app functionality. Analytics/monitoring is optional and
            only enabled with your consent.
            {" "}
            <a className="font-medium text-[#171717] underline underline-offset-4 hover:text-black dark:text-white" href="/privacy">
              Privacy policy
            </a>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className="inline-flex h-10 items-center justify-center rounded-full border border-[#dedbd2] bg-white px-4 pb-[1px] text-[13px] font-medium leading-none text-[#171717] shadow-none transition-colors hover:bg-[#f5f2ea] dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
            onClick={() => {
              setConsentPreferences(false, "banner");
              setHidden(true);
            }}
          >
            Essential only
          </button>
          <button
            type="button"
            className="inline-flex h-10 items-center justify-center rounded-full bg-[#171717] px-4 pb-[1px] text-[13px] font-medium leading-none text-white shadow-none transition-colors hover:bg-[#2a2926] dark:bg-white dark:text-[#171717] dark:hover:bg-slate-100"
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

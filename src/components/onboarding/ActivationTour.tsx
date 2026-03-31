import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { auth } from "@/lib/firebase";
import { getUserProfile, updateUserProfile } from "@/services/users";

const TOUR_STORAGE_KEY = "adealo_tour_step_v1";

type TourStep = {
  path: string;
  title: string;
  content: string;
  ctaLabel: string;
};

const tourSteps: TourStep[] = [
  {
    path: "/dashboard/strategic-overview",
    title: "Welcome",
    content:
      "Welcome. This is your home for conversations and widget activity. Let's create your first widget."
    ,
    ctaLabel: "Open Dashboard"
  },
  {
    path: "/widget",
    title: "Your Widgets",
    content: "All your widgets live here. Ready to edit or launch.",
    ctaLabel: "Open Widgets"
  },
  {
    path: "/create-widget",
    title: "Create Your First Widget",
    content: "Let's build your first widget in under a minute.",
    ctaLabel: "Create Widget"
  }
];

export function ActivationTour() {
  const navigate = useNavigate();
  const location = useLocation();
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    let isMounted = true;
    const init = async () => {
      try {
        const profile = await getUserProfile(user.uid);
        if (!isMounted) return;

        const completed = Boolean(profile?.tourCompleted);
        const skipped = Boolean(profile?.tourSkipped);

        if (!completed && !skipped) {
          const stored = localStorage.getItem(TOUR_STORAGE_KEY);
          const storedStep = stored ? Number(stored) : 0;
          setStepIndex(Number.isNaN(storedStep) ? 0 : storedStep);
          setActive(true);
        }
      } catch (error) {
        console.error("Failed to load tour status:", error);
      } finally {
        if (isMounted) {
          setProfileLoaded(true);
        }
      }
    };

    void init();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    localStorage.setItem(TOUR_STORAGE_KEY, String(stepIndex));
  }, [active, stepIndex]);

  const currentStep = useMemo(() => tourSteps[stepIndex], [stepIndex]);
  const isOnStepPath = useMemo(
    () => Boolean(currentStep?.path && location.pathname.startsWith(currentStep.path)),
    [currentStep?.path, location.pathname]
  );

  const finish = async (skipped = false) => {
    setIsDismissing(true);
    const user = auth.currentUser;
    if (user) {
      try {
        if (skipped) {
          await updateUserProfile(user.uid, { tourSkipped: true });
        } else {
          await updateUserProfile(user.uid, { tourCompleted: true, tourSkipped: false });
        }
      } catch (error) {
        console.error("Failed to update tour status:", error);
      }
    }

    localStorage.removeItem(TOUR_STORAGE_KEY);
    setActive(false);
    setIsDismissing(false);
  };

  const advance = () => {
    if (stepIndex >= tourSteps.length - 1) {
      void finish(false);
      return;
    }

    setStepIndex(prev => prev + 1);
  };

  if (!profileLoaded || !active || !currentStep) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-[10000] w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-700/70 bg-slate-950/95 p-4 text-slate-100 shadow-2xl backdrop-blur">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
          Setup tour • Step {stepIndex + 1} of {tourSteps.length}
        </div>
        <button
          type="button"
          className="text-xs text-slate-400 hover:text-slate-200"
          disabled={isDismissing}
          onClick={() => void finish(true)}
        >
          Skip
        </button>
      </div>

      <h4 className="text-sm font-semibold text-white">{currentStep.title}</h4>
      <p className="mt-1 text-sm text-slate-300">{currentStep.content}</p>

      {!isOnStepPath && (
        <p className="mt-2 text-xs text-amber-300">
          You can navigate freely. For this step, open: <span className="font-medium">{currentStep.path}</span>
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded-md border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          onClick={() => navigate(currentStep.path)}
        >
          {currentStep.ctaLabel}
        </button>

        <button
          type="button"
          className="rounded-md bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-100"
          onClick={advance}
        >
          {stepIndex >= tourSteps.length - 1 ? "Finish" : "Next"}
        </button>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { auth } from "@/lib/firebase";
import { getUserProfile, updateUserProfile } from "@/services/users";

const TOUR_STORAGE_KEY = "adealo_tour_step_v1";

type TourStep = {
  element: string;
  title: string;
  content: string;
};

const tourSteps: TourStep[] = [
  {
    element: "[data-tour=\"dashboard\"]",
    title: "Welcome",
    content:
      "Welcome. This is your home for conversations and widget activity. Let's create your first widget."
  },
  {
    element: "[data-tour=\"widgets-list\"]",
    title: "Your Widgets",
    content: "All your widgets live here. Ready to edit or launch."
  },
  {
    element: "[data-tour=\"create-widget\"]",
    title: "Create Your First Widget",
    content: "Let's build your first widget in under a minute."
  }
];

export function ActivationTour() {
  const navigate = useNavigate();
  const location = useLocation();
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const tourInstanceRef = useRef<any>(null);
  const retryTimeoutRef = useRef<number | null>(null);
  const tourCompletedRef = useRef(false);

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
        tourCompletedRef.current = completed;

        if (!completed && !skipped) {
          const stored = localStorage.getItem(TOUR_STORAGE_KEY);
          const storedStep = stored ? Number(stored) : 0;
          setStepIndex(Number.isNaN(storedStep) ? 0 : storedStep);
          setActive(true);
        }
        setProfileLoaded(true);
      } catch (error) {
        console.error("Failed to load tour status:", error);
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

  const targetPath = useMemo(() => {
    if (stepIndex === 0) return "/dashboard/strategic-overview";
    return "/widget";
  }, [stepIndex]);

  useEffect(() => {
    if (!active || !profileLoaded) return;
    if (location.pathname !== targetPath) {
      navigate(targetPath, { replace: true });
    }
  }, [active, location.pathname, navigate, targetPath, profileLoaded]);

  useEffect(() => {
    if (!active || !profileLoaded) return;
    const step = tourSteps[stepIndex];
    if (!step) return;

    const startStep = async () => {
      const target = document.querySelector(step.element);
      if (!target) {
        retryTimeoutRef.current = window.setTimeout(startStep, 300);
        return;
      }

      try {
        const mod = await import("nextstepjs");
        const nextStep = (mod as any).nextStep ?? (mod as any).default ?? mod;
        if (!nextStep) return;

        if (tourInstanceRef.current?.destroy) {
          tourInstanceRef.current.destroy();
        }

        tourInstanceRef.current = nextStep({
          steps: [step],
          showSkip: true,
          onNext: () => void advance(),
          onComplete: () => void advance(),
          onSkip: () => void finish(true)
        });
      } catch (error) {
        console.error("Failed to start onboarding tour:", error);
      }
    };

    void startStep();

    return () => {
      if (retryTimeoutRef.current) {
        window.clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
    };
  }, [active, stepIndex, location.pathname, profileLoaded]);

  const finish = async (skipped = false) => {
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

    if (skipped || stepIndex >= tourSteps.length - 1) {
      navigate("/create-widget");
    }
  };

  const advance = async () => {
    if (stepIndex >= tourSteps.length - 1) {
      await finish();
      return;
    }

    setStepIndex(prev => prev + 1);
  };

  return null;
}

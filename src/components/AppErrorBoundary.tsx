import { ErrorBoundary } from "react-error-boundary";
import { ArrowLeft, RefreshCw, TriangleAlert } from "lucide-react";
import { AdealoLogo } from "@/components/adealo-logo";

function AppErrorFallback({ resetErrorBoundary }: { resetErrorBoundary: () => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 py-10 text-foreground">
      <div className="w-full max-w-[460px]">
        <div className="mb-5 flex items-center justify-center">
          <AdealoLogo className="h-7 w-auto text-foreground" />
        </div>

        <section className="rounded-[22px] border border-border/70 bg-card/95 p-6 text-center shadow-[0_24px_70px_-42px_rgba(2,6,23,0.55)] backdrop-blur-xl">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <TriangleAlert className="h-5 w-5" strokeWidth={1.9} />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-[-0.02em]">Something went wrong</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            The app hit an unexpected error. Reload the page, or go back to the previous screen.
          </p>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border/80 bg-background px-4 text-sm font-medium text-foreground shadow-none transition hover:bg-muted"
            onClick={() => window.location.reload()}
          >
              <RefreshCw className="h-4 w-4" />
            Reload
          </button>
          <button
            type="button"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-foreground bg-foreground px-4 text-sm font-medium text-background shadow-[0_14px_35px_-24px_rgba(2,6,23,0.8)] transition hover:opacity-90"
            onClick={() => {
              resetErrorBoundary();
              if (window.history.length > 1) {
                window.history.back();
              } else {
                window.location.assign("/chat");
              }
            }}
          >
              <ArrowLeft className="h-4 w-4" />
            Go back
          </button>
          </div>
        </section>
      </div>
    </div>
  );
}

export function AppErrorBoundary({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary
      FallbackComponent={AppErrorFallback}
      onError={(error, info) => {
        try {
          (window as any).Sentry?.setContext?.("react_error_boundary", {
            componentStack: info.componentStack,
          });
          (window as any).Sentry?.captureException?.(error);
        } catch {
          // Avoid cascading failures in the fallback path.
        }
        console.error("Unhandled application error:", error, info);
      }}
    >
      {children}
    </ErrorBoundary>
  );
}

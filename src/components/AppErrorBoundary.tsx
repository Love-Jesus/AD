import { ErrorBoundary } from "react-error-boundary";

function AppErrorFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The app hit an unexpected error. You can retry or reload the page.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="rounded-md border border-border px-3 py-2 text-sm"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
          <button
            type="button"
            className="rounded-md bg-foreground px-3 py-2 text-sm text-background"
            onClick={() => window.history.back()}
          >
            Go back
          </button>
        </div>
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


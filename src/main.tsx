// src/main.tsx

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./styles/scrollbar.css";
import "./styles/global-fixes.css";
import { ThemeProvider } from "./components/theme-provider";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { CONSENT_EVENTS, hasAnalyticsConsent } from "./lib/consent";
import { initPlatformSentry } from "./lib/sentry";

const sentryRequiresConsent = String(import.meta.env.VITE_SENTRY_REQUIRE_CONSENT ?? "true")
  .trim()
  .toLowerCase() !== "false";

const maybeInitSentry = () => {
  if (!sentryRequiresConsent || hasAnalyticsConsent()) {
    void initPlatformSentry();
  }
};

if (typeof window !== "undefined") {
  maybeInitSentry();
  window.addEventListener(CONSENT_EVENTS.updated, (event: Event) => {
    const detail = (event as CustomEvent<{ analytics?: boolean }>).detail;
    if (!sentryRequiresConsent || detail?.analytics) {
      void initPlatformSentry();
    }
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <ThemeProvider defaultTheme="light" storageKey="prospecting-theme">
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </ThemeProvider>
);

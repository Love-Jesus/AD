// src/App.tsx
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { auth } from './lib/firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import './components/intercom-sidebar.css'; // Import Intercom-inspired sidebar styles
import { IntercomSidebar } from '@/components/IntercomSidebar';
import { ActivationTour } from '@/components/onboarding/ActivationTour';
import { SidebarProvider } from '@/components/ui/sidebar';
import { CookieConsentBanner } from '@/components/CookieConsentBanner';
import { launchFlags } from '@/config/launch-flags';
import { getUserProfile } from '@/services/users';

const LoginPage = lazy(() => import('./pages/login'));
const DashboardHomePage = lazy(() => import('./pages/DashboardHomePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const WidgetsPage = lazy(() => import('./pages/WidgetsPage'));
const WidgetCoveragePage = lazy(() => import('./pages/WidgetCoveragePage'));
const AgentsPage = lazy(() => import('./pages/AgentsPage'));
const AgentBuilderPage = lazy(() => import('./pages/AgentBuilderPage'));
const PricingPage = lazy(() => import('./pages/PricingPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const CheckoutSuccessPage = lazy(() => import('./pages/CheckoutSuccessPage'));
const CancelSubscriptionPage = lazy(() => import('./pages/CancelSubscriptionPage'));
const AgentDashboardPage = lazy(() => import('./pages/AgentDashboardPage'));
const TeamPage = lazy(() => import('./pages/TeamPage'));
const InvitationPage = lazy(() => import('./pages/InvitationPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const OpsPage = lazy(() => import('./pages/OpsPage'));
const WidgetBuilderPage = lazy(() =>
  import('./pages/WidgetBuilderPage').then((module) => ({ default: module.WidgetBuilderPage }))
);
const OAuthExchangePage = lazy(() => import('./pages/oauth/exchange'));
const SignUpPage = lazy(() => import('./pages/SignUpPage'));

function RouteLoader() {
  return (
    <div className="flex h-screen items-center justify-center bg-background text-foreground">
      <div className="animate-spin h-12 w-12 border-4 border-blue-500 rounded-full border-t-transparent"></div>
    </div>
  );
}

function ExternalMarketingRedirect() {
  useEffect(() => {
    window.location.replace('https://adealo.com/');
  }, []);

  return <RouteLoader />;
}

function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();

  const hideActivationTour = location.pathname.startsWith('/__ops');

  return (
    <SidebarProvider>
      <div className="flex w-full h-screen overflow-hidden">
        <IntercomSidebar />
        <div className="intercom-content">
          {children}
        </div>
        {!hideActivationTour && <ActivationTour />}
      </div>
    </SidebarProvider>
  );
}

function App() {
  const [user, setUser] = useState<{ uid: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Make body visible after ensuring theme is applied
    document.body.style.visibility = 'visible';

    const updateEditorFlag = () => {
      if (window.location.pathname.startsWith('/create-widget')) {
        document.body.setAttribute('data-editor-page', 'true');
      } else {
        document.body.removeAttribute('data-editor-page');
      }
    };

    updateEditorFlag();
    window.addEventListener('popstate', updateEditorFlag);
    window.addEventListener('pushstate', updateEditorFlag);
    window.addEventListener('replacestate', updateEditorFlag);

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      if (!window.location.pathname.startsWith('/signup')) {
        const profile = await getUserProfile(currentUser.uid);
        if (!profile) {
          await signOut(auth);
          setUser(null);
          setLoading(false);
          return;
        }
      }

      setUser(currentUser);
      setLoading(false);
    });

    return () => {
      unsubscribe();
      window.removeEventListener('popstate', updateEditorFlag);
      window.removeEventListener('pushstate', updateEditorFlag);
      window.removeEventListener('replacestate', updateEditorFlag);
    };
  }, []);

  if (loading) {
    return <RouteLoader />;
  }

  return (
    <Router>
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          <Route path="/" element={user ? <Navigate to="/chat" /> : <ExternalMarketingRedirect />} />
          <Route path="/login" element={!user ? <LoginPage /> : <Navigate to="/chat" />} />
          <Route path="/signup" element={<SignUpPage />} />
          <Route path="/forgot-password" element={!user ? <ForgotPasswordPage /> : <Navigate to="/chat" />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/terms" element={<Navigate to="/terms.html" replace />} />
          <Route path="/privacy" element={<Navigate to="/privacy.html" replace />} />
          <Route path="/dashboard/*" element={user ?
            <AuthenticatedLayout>
              <DashboardHomePage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/prospecting" element={<Navigate to="/dashboard" replace />} />
          <Route path="/admin" element={<Navigate to="/settings" replace />} />
          <Route path="/settings" element={user ?
            <AuthenticatedLayout>
              <SettingsPage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/widget" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <WidgetsPage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=channels-messenger" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/widget/:widgetId/coverage" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <WidgetCoveragePage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=channels-messenger" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/agents" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <AgentsPage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=channels-agents" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/create-agent" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <AgentBuilderPage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=channels-agents" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/create-agent/:agentId" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <AgentBuilderPage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=channels-agents" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/create-widget" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <WidgetBuilderPage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=channels-messenger" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/create-widget/:widgetId" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <WidgetBuilderPage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=channels-messenger" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/leads" element={<Navigate to="/chat" replace />} />
          <Route path="/pricing" element={user ? (
            <AuthenticatedLayout>
              <PricingPage />
            </AuthenticatedLayout>
          ) : (
            <PricingPage />
          )} />
          <Route path="/checkout" element={user ?
            <AuthenticatedLayout>
              <CheckoutPage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/checkout/success" element={user ?
            <AuthenticatedLayout>
              <CheckoutSuccessPage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/account/subscription" element={<Navigate to="/settings?section=billing" replace />} />
          <Route path="/account/cancel-subscription" element={user ?
            <AuthenticatedLayout>
              <CancelSubscriptionPage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/inbox/:teamId/*" element={user ?
            <AuthenticatedLayout>
              <AgentDashboardPage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/chat" element={user ?
            <AuthenticatedLayout>
              <AgentDashboardPage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/team" element={user ?
            launchFlags.agencyExperience ? (
              <AuthenticatedLayout>
                <TeamPage />
              </AuthenticatedLayout>
            ) : (
              <Navigate to="/settings?section=team-members" replace />
            )
            : <Navigate to="/login" />}
          />
          <Route path="/__ops" element={user ?
            <AuthenticatedLayout>
              <OpsPage />
            </AuthenticatedLayout>
            : <Navigate to="/login" />}
          />
          <Route path="/invitation/:token" element={<InvitationPage />} />
          <Route path="/oauth/exchange" element={<OAuthExchangePage />} />
          <Route path="*" element={user ? <Navigate to="/chat" replace /> : <ExternalMarketingRedirect />} />
        </Routes>
        <CookieConsentBanner />
      </Suspense>
    </Router>
  );
}

export default App;

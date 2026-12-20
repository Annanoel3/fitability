import React, { useEffect, useState } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate, Outlet, Link } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { ThemeProvider } from '@/lib/ThemeContext';
import { AccessibilityProvider } from '@/lib/AccessibilityContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ProtectedRoute from '@/components/ProtectedRoute';
import { Button } from '@/components/ui/button';

import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import AppSignIn from '@/pages/AppSignIn';
import BrowserSignInGate from '@/components/auth/BrowserSignInGate';

import Onboarding from '@/pages/Onboarding';
import Dashboard from '@/pages/Dashboard';
import ExerciseLibrary from '@/pages/ExerciseLibrary';
import ProgressPage from '@/pages/ProgressPage';
import SettingsPage from '@/pages/SettingsPage';
import PrivacyPolicy from '@/pages/PrivacyPolicy';
import TermsConditions from '@/pages/TermsConditions';
import MedicalDisclaimer from '@/pages/MedicalDisclaimer';
import DataPolicy from '@/pages/DataPolicy';
import DeleteData from '@/pages/DeleteData';
import DeleteAccount from '@/pages/DeleteAccount';
import CoachChat from '@/pages/CoachChat';
import FeedbackPage from '@/pages/FeedbackPage';
import WorkoutPage from '@/pages/WorkoutPage';
import AppLayout from '@/components/layout/AppLayout';
import { initAdMob, maybeShowAdOnOpen } from '@/lib/admob';
import OneSignalInit from '@/components/shared/OneSignalInit';
import PhoneAccountBar from '@/components/account/PhoneAccountBar';
import SaveProgressPrompt from '@/components/account/SaveProgressPrompt';

function LoadingScreen() {
  return (
    <div className="fixed inset-0 flex items-center justify-center" role="status">
      <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" aria-hidden="true"></div>
      <span className="sr-only">Loading FitAbility</span>
    </div>
  );
}

// The phone app carries its own pages, so it opens even with no signal. This is what it
// shows then, instead of a sign-in screen nobody can use.
function OfflineScreen({ onRetry }) {
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    if (trying) return;
    setTrying(true);
    try { await onRetry(); } finally { setTrying(false); }
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-6">
      <div className="max-w-md w-full text-center space-y-4" role="alert">
        <h1 className="text-2xl font-heading font-bold text-foreground">No connection</h1>
        <p className="text-base text-muted-foreground">
          FitAbility could not reach the internet. Check your Wi-Fi or mobile data, then tap Try again. Your progress is safe.
        </p>
        <Button type="button" onClick={retry} disabled={trying} className="min-h-12 w-full text-base">
          {trying ? "Trying…" : "Try again"}
        </Button>
      </div>
    </div>
  );
}

// The legal pages open for everyone: inside the app's normal layout for someone who is
// signed in, and as plain pages for someone who is not (the app stores need the privacy
// policy to open without a sign-in).
function LegalShell() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <AppLayout />;
  return (
    <div className="min-h-screen bg-background">
      <main className="max-w-2xl mx-auto px-4 py-6">
        <Outlet />
        <p className="mt-8 text-sm">
          <Link to="/login" className="text-primary font-medium underline underline-offset-2">Go to the sign-in page</Link>
        </p>
      </main>
    </div>
  );
}

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, checkAppState, user, isAuthenticated } = useAuth();

  useEffect(() => { initAdMob().then(() => maybeShowAdOnOpen()); }, []);

  if (isLoadingPublicSettings || isLoadingAuth) {
    return <LoadingScreen />;
  }

  if (authError?.type === 'user_not_registered') {
    return <UserNotRegisteredError />;
  }
  if (authError?.type === 'offline') {
    return <OfflineScreen onRetry={checkAppState} />;
  }

  return (
    <>
      <OneSignalInit user={user} />
      <PhoneAccountBar />
      {isAuthenticated && <SaveProgressPrompt user={user} />}
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        {/* "Continue with Google" in the Android app: the page the app opens on the WEBSITE,
            in a browser sheet on top of itself (src/lib/browserSignIn.js). Public. */}
        <Route path="/app-sign-in" element={<AppSignIn />} />

        <Route element={<LegalShell />}>
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsConditions />} />
          <Route path="/medical-disclaimer" element={<MedicalDisclaimer />} />
          <Route path="/data-policy" element={<DataPolicy />} />
        </Route>

        <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
          <Route path="/onboarding" element={<Onboarding />} />

          <Route element={<AppLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/exercises" element={<ExerciseLibrary />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/coach" element={<CoachChat />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/delete-data" element={<DeleteData />} />
            <Route path="/delete-account" element={<DeleteAccount />} />
            <Route path="/feedback" element={<FeedbackPage />} />
            <Route path="/workout" element={<WorkoutPage />} />
          </Route>
        </Route>

        <Route path="*" element={<PageNotFound />} />
      </Routes>
    </>
  );
};

function App() {
  return (
    <ThemeProvider>
      <AccessibilityProvider>
        <AuthProvider>
          <QueryClientProvider client={queryClientInstance}>
            <Router>
              {/* Only while the Android app waits for a Google sign-in that is happening in
                  the browser sheet on top of it (components/auth/BrowserSignInGate.jsx). */}
              <BrowserSignInGate />
              <AuthenticatedApp />
            </Router>
            <Toaster />
          </QueryClientProvider>
        </AuthProvider>
      </AccessibilityProvider>
    </ThemeProvider>
  )
}

export default App

import React, { createContext, useState, useContext, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { appParams } from '@/lib/app-params';
import { createAxiosClient } from '@base44/sdk/dist/utils/axios-client';
import { BACKEND, isNativeApp } from '@/lib/phonePlatform';
import { whenSignedOut, whenSignedIn, needsSignIn, localIdentity } from '@/lib/phoneAccount';
import { signOut } from '@/lib/signOut';

// Who is signed in, and how they got in.
//
// THE PHONE APP'S PAGES ALWAYS LOAD, signal or not: packed inside the app, or (the Android
// app since Dec 21 2026) from the copy of its screens kept on the phone (src/lib/offlineCopy.js).
// "The server did not answer at all" therefore has to be told apart from "the server says
// nobody is signed in". An error with no status is the first kind: it is marked 'offline' and App.jsx shows
// a "No connection" screen with a Try again button instead of the sign-in screen.
//
// THE PHONE'S OWN ACCOUNT (no sign-up; src/lib/phoneAccount.js). A phone that holds the key
// to its own account lets itself back in when its session is missing or has ended, once
// per check, so a refused key can never go round in circles. A brand-new phone is given
// its own account the same way.
const noAnswer = (error) => isNativeApp() && !error?.status && !error?.response?.status;

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }
  const ownWayTried = useRef(false);

  const markOffline = () => {
    setIsAuthenticated(false);
    setAuthError({ type: 'offline', message: 'No connection' });
    setIsLoadingAuth(false);
    setAuthChecked(true);
  };

  const checkUserAuth = async () => {
    try {
      setIsLoadingAuth(true);
      let currentUser = await base44.auth.me();
      // An account that is only the way into a phone's own progress (someone created it for
      // that, or is creating it now) is swapped for the phone account's session BEFORE the
      // app shows anything as that account. Everyone else: 'stay', with no call made.
      for (let swaps = 0; swaps < 2; swaps++) {
        const then = await whenSignedIn(currentUser);
        if (then === 'offline') { markOffline(); return; }
        if (then !== 'swapped') break;
        currentUser = await base44.auth.me();
      }
      setUser(currentUser);
      setIsAuthenticated(true);
      setAuthError(null);
      setIsLoadingAuth(false);
      setAuthChecked(true);
    } catch (error) {
      console.error('User auth check failed');
      const status = error?.status || error?.response?.status;
      // The session ended (they last 90 days) on a phone with its own account.
      if ((status === 401 || status === 403) && (await ownWayIn())) return;
      if (noAnswer(error)) { markOffline(); return; }
      setIsLoadingAuth(false);
      setIsAuthenticated(false);
      setAuthChecked(true);
      if (status === 401 || status === 403) {
        setAuthError({ type: 'auth_required', message: 'Authentication required' });
      }
    }
  };

  // Signed out, or the session was refused: a phone with its own account gets a new session
  // with the key it keeps, and a brand-new phone gets its own account. true: it was dealt
  // with here (signed in, or "No connection"); false: carry on as signed out.
  const ownWayIn = async () => {
    if (ownWayTried.current) return false;
    ownWayTried.current = true;
    const got = await whenSignedOut();
    if (got === 'ready') {
      await checkUserAuth();
      return true;
    }
    if (got === 'offline') {
      markOffline();
      return true;
    }
    return false;
  };

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      ownWayTried.current = false;

      // First, check app public settings (with token if available).
      // This tells us if auth is required, the user is not registered, and so on.
      const appClient = createAxiosClient({
        baseURL: `${appParams.serverUrl || BACKEND}/api/apps/public`,
        headers: {
          'X-App-Id': appParams.appId
        },
        token: appParams.token, // Include token if available
        interceptResponses: true
      });

      try {
        const publicSettings = await appClient.get(`/prod/public-settings/by-id/${appParams.appId}`);
        setAppPublicSettings(publicSettings);

        if (appParams.token) {
          await checkUserAuth();
        } else if (!(await ownWayIn())) {
          setIsLoadingAuth(false);
          setIsAuthenticated(false);
          setAuthChecked(true);
        }
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        console.error('App state check failed');
        const status = appError?.status || appError?.response?.status;
        if (noAnswer(appError)) {
          setAuthError({ type: 'offline', message: 'No connection' });
        } else if (status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({ type: 'auth_required', message: 'Authentication required' });
          } else if (reason === 'user_not_registered') {
            setAuthError({ type: 'user_not_registered', message: 'User not registered for this app' });
          } else {
            setAuthError({ type: reason, message: appError.message });
          }
        } else {
          setAuthError({ type: 'unknown', message: appError.message || 'Failed to load app' });
        }
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
        setAuthChecked(true);
      }
    } catch (error) {
      console.error('Unexpected error while starting');
      setAuthError({ type: 'unknown', message: error.message || 'An unexpected error occurred' });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
      setAuthChecked(true);
    }
  };

  useEffect(() => {
    checkAppState();
    // Runs once when the app opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Every Log out button comes through here.
  // A phone account with no real sign-in can only be opened from this phone, so logging
  // out is never done blind: the "create an account first?" dialog opens instead
  // (src/components/account/SaveProgressPrompt.jsx listens for the event). Pass
  // { force: true } to sign out anyway.
  const logout = useCallback((options) => {
    const force = options && typeof options === 'object' && options.force === true;
    if (!force && needsSignIn(user) && localIdentity()) {
      try { window.dispatchEvent(new Event('fitability-ask-leave')); } catch { /* no listener */ }
      return;
    }
    const leaving = user;
    setUser(null);
    setIsAuthenticated(false);
    signOut(leaving);
  }, [user]);

  // The app has its own sign-in page at /login, on the website and inside the phone app.
  const navigateToLogin = useCallback(() => {
    if (window.location.pathname !== '/login') window.location.assign('/login');
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated,
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      authChecked,
      logout,
      navigateToLogin,
      checkUserAuth,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SimpleDialog from '@/components/workout/SimpleDialog';

/*
 * Push notifications (reminders).
 *
 * 1. Identity: when someone is signed in, the phone's push identity is logged
 *    in as that person. When they sign out (or a different person signs in),
 *    the old identity is logged out first, so reminders never go to the
 *    wrong person on a shared phone.
 * 2. Permission: the phone's "allow notifications" question is NOT asked when
 *    the app first opens. It is asked after the setup questions and the tour
 *    are finished, on a calm screen, and only after a one-line reason has
 *    been shown and the person has tapped "Yes".
 * 3. Microphone: never asked for here. The microphone is only asked for when
 *    the person turns on a voice feature (see src/lib/speechEngine.js).
 */

const ONESIGNAL_APP_ID = '067a47c8-a2c2-4307-8461-a329aaff6a2b';
const IDENTITY_KEY = 'fit_push_identity';
const ASKED_PREFIX = 'fit_notify_asked:';
const ASK_AGAIN_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ASKS = 2;
const QUIET_PATHS = ['/onboarding', '/workout', '/login', '/register', '/forgot-password', '/reset-password'];

function isRunningInCapacitor() {
  return window.Capacitor?.isNativePlatform?.() ?? false;
}

function getNotifyBridge() {
  return window.Capacitor?.Plugins?.NotifyBridge || null;
}

function externalIdFor(user) {
  if (!user) return '';
  const userEmail = user?.email;
  if (userEmail && userEmail.includes('@')) return userEmail;
  if (user?.id) return `${user.id}@fitability.app`;
  return '';
}

function readStored(key) {
  try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
}

function writeStored(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch (e) { /* ignore */ }
}

function readAsked(externalId) {
  try {
    const parsed = JSON.parse(readStored(ASKED_PREFIX + externalId) || '{}');
    return { count: Number(parsed.count) || 0, at: Number(parsed.at) || 0, answer: parsed.answer || '' };
  } catch (e) {
    return { count: 0, at: 0, answer: '' };
  }
}

function shouldAsk(externalId) {
  if (!externalId) return false;
  const asked = readAsked(externalId);
  if (asked.answer === 'yes') return false;
  if (asked.count >= MAX_ASKS) return false;
  if (asked.count > 0 && Date.now() - asked.at < ASK_AGAIN_AFTER_MS) return false;
  return true;
}

function rememberAnswer(externalId, answer) {
  const asked = readAsked(externalId);
  writeStored(ASKED_PREFIX + externalId, JSON.stringify({ count: asked.count + 1, at: Date.now(), answer }));
}

// Web: load state for the OneSignal web SDK is kept once per page.
let webInitDone = false;

async function logoutPushIdentity() {
  if (isRunningInCapacitor()) {
    const bridge = getNotifyBridge();
    if (bridge) { try { await bridge.logout(); } catch (e) { /* ignore */ } }
  } else if (window.OneSignal) {
    try { window.OneSignal.push(function () { window.OneSignal.logout(); }); } catch (e) { /* ignore */ }
  }
  writeStored(IDENTITY_KEY, '');
}

async function loginPushIdentity(externalId) {
  if (isRunningInCapacitor()) {
    const bridge = getNotifyBridge();
    if (!bridge) return;
    try {
      await bridge.login({ externalId });
      writeStored(IDENTITY_KEY, externalId);
    } catch (e) { /* tried again on the next open */ }
  } else {
    try {
      window.OneSignal = window.OneSignal || [];
      window.OneSignal.push(function () {
        if (!webInitDone) {
          webInitDone = true;
          window.OneSignal.init({ appId: ONESIGNAL_APP_ID, allowLocalhostAsSecureOrigin: true });
        }
        window.OneSignal.login(externalId);
      });
      writeStored(IDENTITY_KEY, externalId);
    } catch (e) { /* ignore */ }
  }
}

export default function OneSignalInit({ user }) {
  const location = useLocation();
  const externalId = externalIdFor(user);
  const [ready, setReady] = useState(() => window.fitabilityNotifyReady === true);
  const [showPrompt, setShowPrompt] = useState(false);
  const [asking, setAsking] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Keep the push identity in step with who is signed in.
  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      const stored = readStored(IDENTITY_KEY);
      if (!externalId) {
        // Signed out: log the old identity out, if there was one. If a sign-in is still saved on
        // this phone (the account just could not be loaded, for example with no internet), keep it.
        if (stored && !readStored('base44_access_token')) await logoutPushIdentity();
        return;
      }
      if (stored && stored !== externalId) await logoutPushIdentity(); // a different person signed in
      if (cancelled) return;
      await loginPushIdentity(externalId);
    };
    sync();
    return () => { cancelled = true; };
  }, [externalId]);

  // The Log Out button fires this just before leaving, so the identity is cleared straight away.
  useEffect(() => {
    const onLogout = () => { logoutPushIdentity(); };
    window.addEventListener('fitability-logout', onLogout);
    return () => window.removeEventListener('fitability-logout', onLogout);
  }, []);

  // AppLayout says when the setup questions and the tour are finished.
  useEffect(() => {
    const onReady = () => setReady(true);
    window.addEventListener('fitability-notify-ready', onReady);
    if (window.fitabilityNotifyReady === true) setReady(true);
    return () => window.removeEventListener('fitability-notify-ready', onReady);
  }, []);

  // Offer reminders at a calm moment: signed in, setup and tour done, not in a workout, nothing else open.
  useEffect(() => {
    if (showPrompt || !ready || !externalId) return undefined;
    if (!isRunningInCapacitor() || !getNotifyBridge()) return undefined;
    const path = (location.pathname || '').toLowerCase();
    if (QUIET_PATHS.some((p) => path === p || path.startsWith(p + '/'))) return undefined;
    if (!shouldAsk(externalId)) return undefined;
    const timer = setTimeout(() => {
      const tourStep = window.fitabilityTourStep;
      if (tourStep && tourStep !== 'done') return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return; // never on top of another pop-up
      if (mountedRef.current && shouldAsk(externalId)) setShowPrompt(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, [ready, externalId, location.pathname, showPrompt]);

  const answerYes = async () => {
    if (asking) return;
    setAsking(true);
    rememberAnswer(externalId, 'yes');
    const bridge = getNotifyBridge();
    try {
      if (bridge) await bridge.requestPermission(); // the phone's own question appears now
    } catch (e) { /* the person can still allow notifications in the phone's settings */ }
    if (mountedRef.current) { setAsking(false); setShowPrompt(false); }
  };

  const answerNotNow = () => {
    if (asking) return;
    rememberAnswer(externalId, 'later');
    setShowPrompt(false);
  };

  return (
    <SimpleDialog
      open={showPrompt}
      onClose={answerNotNow}
      title="Would you like reminders?"
      description="FitAbility can send a short reminder to your phone when you have not done a workout for a few days."
    >
      <div className="space-y-3">
        <Button type="button" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={answerYes} disabled={asking}>
          <Bell className="h-5 w-5" aria-hidden="true" />
          Yes, send me reminders
        </Button>
        <Button type="button" variant="outline" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={answerNotNow} disabled={asking}>
          Not now
        </Button>
      </div>
    </SimpleDialog>
  );
}

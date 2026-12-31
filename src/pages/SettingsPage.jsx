import React, { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { FileText, LogOut, Loader2, ChevronRight, MessageSquare, Share2, Star } from "lucide-react";
import { useTheme } from "@/lib/ThemeContext";
import { useAccessibility } from "@/lib/AccessibilityContext";
import { useAuth } from "@/lib/AuthContext";
import EquipmentEditor from "@/components/settings/EquipmentEditor";
import ProfileSettings from "@/components/settings/ProfileSettings";
import SightSettings from "@/components/settings/SightSettings";
import { SaveProgressCard } from "@/components/account/SaveProgressPrompt";
import { isPhoneAccount } from "@/lib/phoneAccount";
import { shareApp, openPlayListing } from "@/lib/shareAndRate";

const LEGAL_LINKS = [
  { path: "/privacy", label: "Privacy Policy" },
  { path: "/terms", label: "Terms & Conditions" },
  { path: "/medical-disclaimer", label: "Medical Disclaimer" },
  { path: "/data-policy", label: "Data & IP Policy" },
  { path: "/delete-data", label: "Delete my data" },
  { path: "/delete-account", label: "Delete my account" },
];

const SAVE_ERROR = "That change was not saved. Check your connection, then make the change again.";

function BulletList({ items }) {
  if (!items || items.length === 0) return <p className="text-sm text-muted-foreground mt-1">None recorded</p>;
  return (
    <ul className="list-disc pl-5 text-sm text-muted-foreground mt-1 space-y-0.5">
      {items.map((item, i) => <li key={`${i}-${item}`}>{item}</li>)}
    </ul>
  );
}

export default function SettingsPage() {
  const { dark, setDark } = useTheme();
  const { prefs, reduceMotion, updatePrefs } = useAccessibility();
  const { logout, user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saveStatus, setSaveStatus] = useState({ kind: "idle", text: "" });
  const [tourStarting, setTourStarting] = useState(false);
  const [tourError, setTourError] = useState("");
  const [shareNote, setShareNote] = useState("");
  const savedRef = useRef(null);   // the profile values we know are saved
  const pendingRef = useRef(0);    // how many saves are still running

  // Always MERGE changes into the profile state. Never replace the whole object with a partial one.
  const mergeProfile = useCallback((changes) => {
    setProfile(prev => (prev ? { ...prev, ...changes } : prev));
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const profiles = await base44.entities.UserProfile.filter({});
      const found = profiles.length > 0 ? profiles[0] : null;
      savedRef.current = found;
      setProfile(found);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  // Saves only the fields given. Answers true when the save worked.
  const updateProfile = useCallback(async (changes) => {
    const id = savedRef.current?.id;
    if (!id) return false;
    pendingRef.current += 1;
    setSaveStatus({ kind: "saving", text: "Saving…" });
    mergeProfile(changes);
    let ok = true;
    try {
      await base44.entities.UserProfile.update(id, changes);
      savedRef.current = { ...savedRef.current, ...changes };
    } catch {
      ok = false;
      // Put back the last saved values for the fields that did not save.
      const restore = {};
      Object.keys(changes).forEach(key => { restore[key] = savedRef.current?.[key]; });
      mergeProfile(restore);
    }
    pendingRef.current -= 1;
    if (!ok) setSaveStatus({ kind: "error", text: SAVE_ERROR });
    else if (pendingRef.current === 0) setSaveStatus(prev => (prev.kind === "error" ? prev : { kind: "saved", text: "Saved." }));
    return ok;
  }, [mergeProfile]);

  // Sight settings apply at once and are kept on this device by the accessibility
  // context; here they are also saved on the profile.
  const changeSightSetting = async (change) => {
    const stored = updatePrefs(change);
    const id = savedRef.current?.id;
    if (!id) return;
    pendingRef.current += 1;
    setSaveStatus({ kind: "saving", text: "Saving…" });
    let ok = true;
    try {
      await base44.entities.UserProfile.update(id, { accessibility_preferences: stored });
      savedRef.current = { ...savedRef.current, accessibility_preferences: stored };
      mergeProfile({ accessibility_preferences: stored });
    } catch {
      ok = false;
    }
    pendingRef.current -= 1;
    if (!ok) {
      setSaveStatus({
        kind: "error",
        text: "This setting is on for this device, but it was not saved to your account. Check your connection, then change the setting again.",
      });
    } else if (pendingRef.current === 0) {
      setSaveStatus(prev => (prev.kind === "error" ? prev : { kind: "saved", text: "Saved." }));
    }
  };

  const startTour = async () => {
    setTourError("");
    setTourStarting(true);
    try {
      if (savedRef.current?.id) {
        await base44.entities.UserProfile.update(savedRef.current.id, { onboarding_tour_completed: false });
      }
      // Taking the tour from Settings always starts at the beginning.
      try { localStorage.removeItem("fitability_tour_resume"); } catch { /* blocked */ }
      window.location.href = "/";
    } catch {
      setTourStarting(false);
      setTourError("The tour could not start. Check your connection, then tap Take the tour again.");
    }
  };

  const handleLogout = () => {
    // The shared sign-out from the auth context: it clears cached data, signs the phone's
    // notifications out and ends at the sign-in page. Someone using the app with no account
    // is first asked whether to create one, because logging out would leave them no way back in.
    logout();
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 min-h-[60vh]" role="status">
        <Loader2 className="w-8 h-8 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Loading your settings…</p>
      </div>
    );
  }

  if (loadError || !profile) {
    return (
      <div className="max-w-2xl mx-auto py-10 space-y-4" role="alert">
        <h1 className="text-2xl font-heading font-bold text-foreground">Settings</h1>
        <p className="text-foreground">
          {loadError
            ? "Your settings did not load. Check your connection, then tap Try again."
            : "We could not find your profile. Answer the setup questions to create it."}
        </p>
        <div className="flex flex-wrap gap-3">
          {loadError ? (
            <Button onClick={loadProfile} className="min-h-[2.75rem]">Try again</Button>
          ) : (
            <Button asChild className="min-h-[2.75rem]"><Link to="/onboarding">Go to the setup questions</Link></Button>
          )}
          <Button variant="outline" onClick={handleLogout} className="min-h-[2.75rem] gap-2">
            <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
          </Button>
        </div>
      </div>
    );
  }

  const goals = profile.goals || [];

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold text-foreground">Settings</h1>
        <p
          role={saveStatus.kind === "error" ? "alert" : "status"}
          aria-live={saveStatus.kind === "error" ? "assertive" : "polite"}
          className={`text-sm mt-1 min-h-[1.25rem] ${
            saveStatus.kind === "error" ? "text-destructive dark:text-red-300 font-medium" : "text-muted-foreground"
          }`}
        >
          {saveStatus.text}
        </p>
      </div>

      {/* Only for someone using the app with no account yet. */}
      <SaveProgressCard user={user} />

      <ProfileSettings profile={profile} onSave={updateProfile} />

      <SightSettings
        prefs={prefs}
        reduceMotion={reduceMotion}
        onChange={changeSightSetting}
        dark={dark}
        onDarkChange={v => setDark(!!v)}
      />

      {/* Goals */}
      <section aria-labelledby="goals-heading" className="bg-card rounded-2xl border border-border p-6 space-y-3">
        <h2 id="goals-heading" className="font-heading font-semibold text-foreground">Fitness goals</h2>
        {goals.length > 0
          ? <BulletList items={goals} />
          : <p className="text-sm text-muted-foreground">You have not chosen any goals yet. Tap Update goals to add some.</p>}
        <Button asChild variant="outline" className="min-h-[2.75rem]">
          <Link to="/onboarding?edit=goals">Update goals</Link>
        </Button>
      </section>

      {/* Health information */}
      <section aria-labelledby="health-heading" className="bg-card rounded-2xl border border-border p-6 space-y-3">
        <h2 id="health-heading" className="font-heading font-semibold text-foreground">Health information</h2>
        <div>
          <h3 className="text-sm font-medium text-foreground">Body limitations</h3>
          <BulletList items={profile.body_limitations} />
        </div>
        <div>
          <h3 className="text-sm font-medium text-foreground">Risk factors</h3>
          <BulletList items={profile.risk_factors} />
        </div>
        {String(profile.risk_factor_other || "").trim() ? (
          <div>
            <h3 className="text-sm font-medium text-foreground">Other things you told us</h3>
            <p className="text-sm text-muted-foreground">{String(profile.risk_factor_other).trim()}</p>
          </div>
        ) : null}
        <Button asChild variant="outline" className="min-h-[2.75rem]">
          <Link to="/onboarding?edit=health">Update health info</Link>
        </Button>
      </section>

      {/* Equipment. onUpdate MERGES the changed fields into the profile. */}
      <EquipmentEditor
        profile={profile}
        onUpdate={(changes) => {
          savedRef.current = { ...savedRef.current, ...changes };
          mergeProfile(changes);
        }}
      />

      {/* App tour */}
      <section aria-labelledby="tour-heading" className="bg-card rounded-2xl border border-border p-6 space-y-3">
        <h2 id="tour-heading" className="font-heading font-semibold text-foreground">App tour</h2>
        <p className="text-sm text-muted-foreground">Take a short guided walk through the app. It opens on the Home screen.</p>
        <Button variant="outline" onClick={startTour} disabled={tourStarting} className="min-h-[2.75rem] gap-2">
          {tourStarting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {tourStarting ? "Starting the tour…" : "Take the tour"}
        </Button>
        {tourError && <p role="alert" className="text-sm text-destructive dark:text-red-300 font-medium">{tourError}</p>}
      </section>

      {/* Legal */}
      <nav aria-labelledby="legal-heading" className="bg-card rounded-2xl border border-border overflow-hidden">
        <div className="p-4 flex items-center gap-3 border-b border-border">
          <FileText className="w-5 h-5 text-primary" aria-hidden="true" />
          <h2 id="legal-heading" className="font-heading font-semibold text-foreground">Legal, safety and your data</h2>
        </div>
        <ul>
          {LEGAL_LINKS.map(item => (
            <li key={item.path} className="border-b border-border last:border-0">
              <Link
                to={item.path}
                className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-[2.75rem] hover:bg-muted transition-colors"
              >
                <span className="text-sm font-medium text-foreground">{item.label}</span>
                <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Feedback */}
      <Link
        to="/feedback"
        className="flex items-center justify-between gap-3 bg-card rounded-2xl border border-border px-5 py-4 min-h-[2.75rem] hover:bg-muted transition-colors"
      >
        <span className="flex items-center gap-3">
          <MessageSquare className="w-5 h-5 text-primary flex-shrink-0" aria-hidden="true" />
          <span>
            <span className="block font-medium text-sm text-foreground">Send feedback</span>
            <span className="block text-xs text-muted-foreground">Tell us about a problem or an idea.</span>
          </span>
        </span>
        <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
      </Link>

      {/* Share and rate (Anna, Dec 31, 2026, from the Testers Community report) */}
      <section aria-labelledby="share-heading" className="bg-card rounded-2xl border border-border overflow-hidden">
        <h2 id="share-heading" className="sr-only">Share and rate FitAbility</h2>
        <ul>
          <li className="border-b border-border">
            <button
              type="button"
              onClick={async () => {
                setShareNote("");
                const result = await shareApp();
                if (result === "copied") setShareNote("Link copied. Paste it in a message to share FitAbility.");
                else if (result === "failed") setShareNote("Sharing didn't work on this phone. FitAbility is on Google Play under the name FitAbility.");
              }}
              className="w-full flex items-center justify-between gap-3 px-5 py-4 min-h-[2.75rem] hover:bg-muted transition-colors text-left"
            >
              <span className="flex items-center gap-3">
                <Share2 className="w-5 h-5 text-primary flex-shrink-0" aria-hidden="true" />
                <span>
                  <span className="block font-medium text-sm text-foreground">Share FitAbility</span>
                  <span className="block text-xs text-muted-foreground">Send it to someone who might like it.</span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => { setShareNote(""); openPlayListing(); }}
              className="w-full flex items-center justify-between gap-3 px-5 py-4 min-h-[2.75rem] hover:bg-muted transition-colors text-left"
            >
              <span className="flex items-center gap-3">
                <Star className="w-5 h-5 text-primary flex-shrink-0" aria-hidden="true" />
                <span>
                  <span className="block font-medium text-sm text-foreground">Rate FitAbility</span>
                  <span className="block text-xs text-muted-foreground">Leave a rating on Google Play.</span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <p role="status" aria-live="polite" className="text-sm text-foreground px-5 empty:hidden pb-4">{shareNote}</p>
      </section>

      {/* Log out */}
      <Button
        variant="outline"
        onClick={handleLogout}
        className="w-full min-h-[2.75rem] gap-2 text-destructive dark:text-red-300 border-destructive"
      >
        <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
      </Button>
      {isPhoneAccount(user) && user?.signin_added_at && (
        <p className="text-sm text-muted-foreground text-center">
          Your progress is saved to the account you created. Log in with it on any phone to open it.
        </p>
      )}
    </div>
  );
}

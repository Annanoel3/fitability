import React, { useState, useEffect, useRef } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useTheme } from "@/lib/ThemeContext";
import { useAuth } from "@/lib/AuthContext";
import {
  Heart, Home, BookOpen, TrendingUp,
  Settings, Menu, X, LogOut, Bot, Sun, Moon } from
"lucide-react";
import OnboardingTour from "@/components/onboarding/OnboardingTour";
import ScrollToTop from "@/components/ScrollToTop";

const NAV_ITEMS = [
{ path: "/", label: "Home", icon: Home },
{ path: "/coach", label: "Coach", icon: Bot },
{ path: "/exercises", label: "Library", icon: BookOpen },
{ path: "/progress", label: "Progress", icon: TrendingUp },
{ path: "/settings", label: "Settings", icon: Settings }];

/*
 * Room for bars fixed to the bottom of the screen.
 *
 * The real height of the mobile bottom navigation is measured and published
 * on the page as the CSS variable --app-bottom-nav-height (0px when the
 * navigation is hidden on wide screens). It follows large text automatically.
 *
 * - This layout pads the bottom of every page by that height plus a small gap,
 *   so page content is never hidden behind the navigation.
 * - A page that has its own fixed or sticky bottom bar places it at
 *   `bottom: var(--app-bottom-nav-height, 0px)` so it sits just above the
 *   navigation and can always be tapped.
 */
const BOTTOM_NAV_HEIGHT_VAR = "--app-bottom-nav-height";

// Tells the notification prompt (OneSignalInit) that onboarding and the tour are finished.
function signalReadyForNotifications() {
  window.fitabilityNotifyReady = true;
  window.dispatchEvent(new Event("fitability-notify-ready"));
}

export default function AppLayout() {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tourStep, setTourStep] = useState(window.fitabilityTourStep);
  const [tourProfile, setTourProfile] = useState(null);
  const [showTour, setShowTour] = useState(false);
  const { dark, toggle } = useTheme();
  const { logout } = useAuth();
  const bottomNavRef = useRef(null);
  const mainRef = useRef(null);
  const firstPageRef = useRef(true);

  useEffect(() => {
    let cancelled = false;
    const initTour = async (attempt = 0) => {
      let profiles = [];
      try {
        profiles = await base44.entities.UserProfile.filter({});
      } catch {
        // The profile could not be read (for example a short network drop as the app wakes up).
        // Try again a few times, so an unfinished tour still comes back instead of quietly
        // not showing. Each page shows its own message meanwhile.
        if (!cancelled && attempt < 4) setTimeout(() => { if (!cancelled) initTour(attempt + 1); }, 2000 * (attempt + 1));
        return;
      }
      if (cancelled) return;
      const onboardingDone = profiles.length > 0 && profiles[0].onboarding_completed === true;
      if (!onboardingDone && !/onboarding/i.test(window.location.pathname)) { window.location.href = "/onboarding"; return; }
      if (profiles.length > 0 && profiles[0].onboarding_completed && profiles[0].onboarding_tour_completed !== true) {
        setTourProfile(profiles[0]);
        setShowTour(true);
      } else if (onboardingDone) {
        signalReadyForNotifications();
      }
    };
    initTour();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const handleTourChange = (e) => {
      setTourStep(e.detail.tourStep);
    };
    window.addEventListener("fitability-tour-step-change", handleTourChange);
    return () => window.removeEventListener("fitability-tour-step-change", handleTourChange);
  }, []);

  // Measure the bottom navigation and publish its height (see the note at the top of this file).
  useEffect(() => {
    const root = document.documentElement;
    const nav = bottomNavRef.current;
    const publish = () => {
      const height = nav ? Math.ceil(nav.getBoundingClientRect().height) : 0;
      root.style.setProperty(BOTTOM_NAV_HEIGHT_VAR, `${height}px`);
    };
    publish();
    let observer = null;
    if (nav && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(publish);
      observer.observe(nav);
    }
    window.addEventListener("resize", publish);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener("resize", publish);
      root.style.removeProperty(BOTTOM_NAV_HEIGHT_VAR);
    };
  }, []);

  // Close the mobile menu when the page changes.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // When the page changes, move focus from the navigation button that was tapped to the new
  // page, so a screen reader or keyboard starts at the top of it and not back in the menu.
  // A page that already moved focus to its own heading keeps it, and the guided tour keeps its own focus.
  useEffect(() => {
    if (firstPageRef.current) { firstPageRef.current = false; return; }
    const step = window.fitabilityTourStep;
    if (step && step !== "done") return;
    const main = mainRef.current;
    if (!main || main.contains(document.activeElement)) return;
    try { main.focus({ preventScroll: true }); } catch { /* focus is optional */ }
  }, [location.pathname]);

  const handleLogout = () => {
    // The one shared sign-out (AuthContext.logout, src/lib/signOut.js): it signs the phone's
    // notifications out too, and someone with no account is first asked whether to create one.
    logout();
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Every new page opens scrolled to its top. */}
      <ScrollToTop />
      {/* Top bar */}
      <header className="sticky top-0 z-50 bg-card/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="flex min-h-11 items-center gap-2" aria-label="FitAbility, go to Home">
            <Heart className="w-7 h-7 text-primary fill-[hsl(var(--primary))]" aria-hidden="true" />
            <span className="font-heading font-bold text-xl text-foreground">FitAbility</span>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main">
            {NAV_ITEMS.map((item) => {
              const active = location.pathname === item.path;
              const tourActive = !!tourStep && tourStep !== "done";
              const isAllowed =
                (item.label === "Coach" && tourStep === "coach") ||
                (item.label === "Library" && tourStep === "library") ||
                (item.label === "Progress" && tourStep === "progress") ||
                (item.label === "Home" && tourStep === "home_end");
              const locked = tourActive && !isAllowed;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={locked ? (e) => e.preventDefault() : undefined}
                  aria-current={active ? "page" : undefined}
                  aria-disabled={locked ? "true" : undefined}
                  className={`flex min-h-11 items-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors ${
                  locked ? "opacity-40 cursor-not-allowed font-medium" :
                  active ?
                  "bg-primary text-primary-foreground font-bold underline underline-offset-4" :
                  "text-muted-foreground hover:text-foreground hover:bg-muted font-medium"}`
                  }>
                  
                  <item.icon className="w-4 h-4" aria-hidden="true" />
                  {item.label}
                </Link>);

            })}
            <button
              type="button"
              onClick={toggle}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="ml-1 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors"
              title={dark ? "Switch to light mode" : "Switch to dark mode"}>
              
              {dark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out"
              className="ml-1 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors">
              
              <LogOut className="w-5 h-5" aria-hidden="true" />
            </button>
          </nav>

          {/* Mobile menu button */}
          <button
            type="button"
            className="md:hidden flex h-11 w-11 items-center justify-center rounded-lg text-foreground"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-menu"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}>
            
            {mobileMenuOpen ? <X className="w-6 h-6" aria-hidden="true" /> : <Menu className="w-6 h-6" aria-hidden="true" />}
          </button>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen &&
        <nav id="mobile-menu" aria-label="Menu" className="md:hidden border-t border-border bg-card px-4 py-3">
            {NAV_ITEMS.map((item) => {
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 px-4 py-3 rounded-lg text-base ${
                active ? "bg-primary text-primary-foreground font-bold underline underline-offset-4" : "text-foreground font-medium"}`
                }>
                
                  <item.icon className="w-5 h-5" aria-hidden="true" />
                  {item.label}
                  {active ? <span className="sr-only">(current page)</span> : null}
                </Link>);

          })}
            <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-11 items-center gap-3 px-4 py-3 rounded-lg text-base font-medium text-foreground w-full">
            
              <LogOut className="w-5 h-5" aria-hidden="true" /> Log Out
            </button>
          </nav>
        }
      </header>

      {/* Main content. The bottom padding leaves room for the bottom navigation on every page. */}
      <main ref={mainRef} tabIndex={-1} className="flex-1 outline-none" style={{ paddingBottom: `calc(var(${BOTTOM_NAV_HEIGHT_VAR}, 0px) + 1rem)` }}>
        <div className="max-w-6xl mx-auto px-4 md:pb-6 py-4">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav
        ref={bottomNavRef}
        className="md:hidden fixed bottom-0 left-0 right-0 bg-card/95 backdrop-blur-sm border-t border-border z-50"
        aria-label="Primary">
      {/* Its real height is measured and shared as --app-bottom-nav-height (see the note at the top of this file). */}
      <div className="flex items-stretch justify-between px-1 py-2">
        {NAV_ITEMS.map((item) => {
            const active = location.pathname === item.path;
            const isPulsingCoach = item.label === "Coach" && tourStep === "coach";
            const isPulsingLibrary = item.label === "Library" && tourStep === "library";
            const isPulsingProgress = item.label === "Progress" && tourStep === "progress";
            const isPulsingHome = item.label === "Home" && tourStep === "home_end";
            const navTourActive = !!tourStep && tourStep !== "done";
            const navLocked = navTourActive && !(isPulsingCoach || isPulsingLibrary || isPulsingProgress || isPulsingHome);
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={navLocked ? (e) => e.preventDefault() : undefined}
                style={navLocked ? { opacity: 0.4 } : undefined}
                aria-current={active ? "page" : undefined}
                aria-disabled={navLocked ? "true" : undefined}
                data-tour-nav={item.label}
                data-tour-coach-nav={isPulsingCoach ? "true" : undefined}
                data-tour-library-nav={isPulsingLibrary ? "true" : undefined}
                data-tour-progress-nav={isPulsingProgress ? "true" : undefined}
                data-tour-home-nav={isPulsingHome ? "true" : undefined}
                className={`relative flex min-h-12 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-xs ${
                active ? "bg-primary/10 text-primary font-bold" : "text-muted-foreground font-medium"}`
                }>

              {/* Current page: a bar on top and bold text, so it does not depend on colour alone. */}
              {active ? <span className="absolute left-3 right-3 top-0 h-1 rounded-full bg-primary" aria-hidden="true" /> : null}
              <item.icon className="w-5 h-5" aria-hidden="true" />
              <span className={`leading-tight ${active ? "underline underline-offset-2" : ""}`}>{item.label}</span>
            </Link>);

          })}
      </div>
      </nav>

      {showTour && (
        <OnboardingTour
          profile={tourProfile}
          onComplete={() => { setShowTour(false); signalReadyForNotifications(); }}
        />
      )}

      {/* Tour pulsing styles for library, progress and home */}
      <style key={tourStep}>{`
        @keyframes icon-pulse {
          0%, 100% { transform: scale(1); }
          50%      { transform: scale(1.04); }
        }
        nav a[data-tour-coach-nav],
        nav a[data-tour-library-nav],
        nav a[data-tour-progress-nav],
        nav a[data-tour-home-nav] {
          animation: icon-pulse 1.1s ease-in-out infinite !important;
          border: 2px solid var(--tour-glow) !important;
          outline: 2px solid var(--tour-glow) !important;
          outline-offset: 2px !important;
          border-radius: 14px !important;
          color: var(--tour-glow) !important;
        }
      `}</style>
    </div>);

}

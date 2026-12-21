import React, { useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogIn, Mail, Lock, Loader2 } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import GoogleIcon from "@/components/GoogleIcon";
import { isNativeApp } from "@/lib/phonePlatform";
import { canBrowserSignIn, startBrowserSignIn, browserSignInProblem } from "@/lib/browserSignIn";

// Shown once after "Delete my account" sends the person here.
function accountWasDeleted() {
  try { return new URLSearchParams(window.location.search).get("account_deleted") === "1"; } catch { return false; }
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [deleted] = useState(accountWasDeleted);
  // Inside the phone app the pages are not at a web address Google could send the person
  // back to, so there "Continue with Google" opens the website's sign-in page in a browser
  // sheet on top of the app and the sign-in comes back locked (src/lib/browserSignIn.js).
  // An app build that cannot open that sheet does not show the button at all. Since Dec 21
  // 2026 the Android app loads the website, and Google still refuses sign-ins inside an
  // app's built-in browser, so "in the phone app" is what counts.
  const inApp = isNativeApp();
  const showGoogle = !inApp || canBrowserSignIn();
  const [googleBusy, setGoogleBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await base44.auth.loginViaEmailPassword(email, password);
      window.location.href = "/";
    } catch (err) {
      const status = err?.status || err?.response?.status;
      setError(
        !status
          ? "We could not reach the internet. Check your connection, then tap Log in again."
          : "That email and password did not match. Check both and try again, or tap Forgot password."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    // The website: the ordinary Google sign-in.
    if (!inApp) {
      base44.auth.loginWithProvider("google", "/");
      return;
    }
    // The phone app: through the browser sheet.
    if (googleBusy) return;
    setError("");
    setGoogleBusy(true);
    try {
      await startBrowserSignIn("/");
    } catch (err) {
      setError(browserSignInProblem(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <AuthLayout
      icon={LogIn}
      title="Welcome back"
      subtitle="Log in to your account"
      footer={
        <>
          Don't have an account?{" "}
          <Link to="/register" className="text-primary font-medium hover:underline">
            Create one
          </Link>
        </>
      }
    >
      {deleted && (
        <div role="status" className="mb-6 p-3 rounded-lg border border-border bg-muted text-sm text-foreground">
          Your account and your data were deleted. You are signed out on this device.
        </div>
      )}

      {showGoogle && (
        <>
          <Button
            type="button"
            variant="outline"
            className="w-full h-12 text-sm font-medium mb-6"
            onClick={handleGoogle}
            disabled={googleBusy}
          >
            {googleBusy ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                Opening Google…
              </>
            ) : (
              <>
                <GoogleIcon className="w-5 h-5 mr-2" aria-hidden="true" />
                Continue with Google
              </>
            )}
          </Button>

          <div className="relative mb-6" aria-hidden="true">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-3 text-muted-foreground">or</span>
            </div>
          </div>
        </>
      )}

      {error && (
        <div role="alert" className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm font-medium">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <Button type="submit" className="w-full h-12 font-medium" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
              Logging in…
            </>
          ) : (
            "Log in"
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}

import React from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";

export const LEGAL_COMPANY = "Mediocre at Best Dev";
export const LEGAL_EMAIL = "mediocreatbestdev@outlook.com";
export const LEGAL_EFFECTIVE_DATE = "December 20, 2026";
// Links inside legal text: underlined and in the main text colour so they are easy to read.
export const LEGAL_LINK_CLASS = "underline font-medium text-foreground";

/** Shared frame for the legal pages: back link, title, effective date, readable text. */
export default function LegalPage({ title, children }) {
  // Someone reading these pages before signing in has no Settings to go back to.
  const { isAuthenticated } = useAuth();
  return (
    <article className="max-w-3xl mx-auto py-8 px-4">
      <Link
        to={isAuthenticated ? "/settings" : "/login"}
        className="inline-flex items-center gap-1 min-h-[2.75rem] text-sm text-muted-foreground hover:text-foreground mb-4"
      >
        <ChevronLeft className="w-4 h-4" aria-hidden="true" /> {isAuthenticated ? "Back to Settings" : "Back to the sign-in page"}
      </Link>
      <h1 className="text-3xl font-heading font-bold text-foreground mb-2">{title}</h1>
      <p className="text-sm text-muted-foreground mb-8">
        <strong>Effective date:</strong> {LEGAL_EFFECTIVE_DATE}
      </p>
      <div className="space-y-6 text-sm text-foreground leading-relaxed">{children}</div>
    </article>
  );
}

export function LegalSection({ title, children }) {
  return (
    <section>
      <h2 className="text-base font-semibold text-foreground mb-2">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function LegalList({ children }) {
  return <ul className="list-disc pl-6 space-y-1">{children}</ul>;
}

export function LegalEmail() {
  return (
    <a href={`mailto:${LEGAL_EMAIL}`} className={`${LEGAL_LINK_CLASS} break-all`}>{LEGAL_EMAIL}</a>
  );
}

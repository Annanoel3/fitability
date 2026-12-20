import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, Send, CheckCircle, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { base44 } from "@/api/base44Client";

const CATEGORIES = [
  "Something is broken",
  "An idea for the app",
  "Hard to see, hear or use",
  "About a workout or exercise",
  "Something else",
];

const EMPTY_FORM = { category: "Something else", subject: "", message: "" };
const MAX_MESSAGE = 4000;

function BackLink() {
  return (
    <Link
      to="/settings"
      className="inline-flex items-center gap-1 min-h-[2.75rem] text-sm text-muted-foreground hover:text-foreground mb-4"
    >
      <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Back to Settings
    </Link>
  );
}

export default function FeedbackPage() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [messageMissing, setMessageMissing] = useState(false);
  const sentHeadingRef = useRef(null);
  const messageRef = useRef(null);

  useEffect(() => {
    if (sent) sentHeadingRef.current?.focus();
  }, [sent]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    const message = form.message.trim();
    if (!message) {
      setError("Type your message in the Message box, then tap Send feedback.");
      setMessageMissing(true);
      messageRef.current?.focus();
      return;
    }
    setSending(true);
    setError("");
    setMessageMissing(false);
    try {
      // Request shape is owned by the notifyDeveloper function: { message, category }.
      const res = await base44.functions.invoke("notifyDeveloper", {
        message: `Category: ${form.category}\nSubject: ${form.subject.trim() || "(none)"}\n\n${message}`,
        category: "feedback",
      });
      if (res?.data?.error || res?.data?.ok === false) throw new Error("not sent");
      setSent(true);
    } catch (err) {
      // The function answers problems it understands with a plain sentence (for example the daily limit).
      const fromFunction = err?.response?.data?.error;
      const plain = typeof fromFunction === "string" && fromFunction.trim().length > 0 && fromFunction.length < 300
        ? fromFunction.trim()
        : "Your message was not sent. Check your connection, then tap Send feedback again.";
      setError(`${plain} Your message is still in the box.`);
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div className="max-w-2xl mx-auto py-8 px-4 pb-20 md:pb-8">
        <BackLink />
        <div className="flex flex-col items-center justify-center py-16 text-center gap-4" role="status">
          <CheckCircle className="w-16 h-16 text-primary" aria-hidden="true" />
          <h1 ref={sentHeadingRef} tabIndex={-1} className="text-2xl font-heading font-bold text-foreground outline-none">
            Your feedback was sent
          </h1>
          <p className="text-foreground max-w-sm">Thank you. Your message is on its way to the developer.</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button asChild className="min-h-[2.75rem]">
              <Link to="/settings">Back to Settings</Link>
            </Button>
            <Button
              variant="outline"
              className="min-h-[2.75rem]"
              onClick={() => { setForm(EMPTY_FORM); setSent(false); }}
            >
              Send another message
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-8 px-4 pb-20 md:pb-8">
      <BackLink />
      <h1 className="text-3xl font-heading font-bold text-foreground mb-2">Send feedback</h1>
      <p className="text-foreground mb-2">Tell us about a problem or an idea. Your message goes to the developer by email.</p>
      <p className="text-sm text-muted-foreground mb-8">
        Your message is linked to your account, so the developer can tell which account it came from.
      </p>

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <div role="group" aria-labelledby="feedback-category-label">
          <p id="feedback-category-label" className="text-sm font-medium text-foreground mb-2">What is it about?</p>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map(cat => {
              const selected = form.category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setForm(f => ({ ...f, category: cat }))}
                  className={`inline-flex min-h-[2.75rem] items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border-2 transition-colors ${
                    selected
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card border-border text-foreground hover:border-primary"
                  }`}
                >
                  {selected && <Check className="w-4 h-4" aria-hidden="true" />}
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <Label htmlFor="feedback-subject" className="text-sm mb-1.5 block">
            Subject <span className="text-muted-foreground">(you can leave this empty)</span>
          </Label>
          <Input
            id="feedback-subject"
            value={form.subject}
            onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
            maxLength={120}
            className="h-11"
          />
        </div>

        <div>
          <Label htmlFor="feedback-message" className="text-sm mb-1.5 block">
            Message <span className="text-muted-foreground">(needed)</span>
          </Label>
          <Textarea
            id="feedback-message"
            ref={messageRef}
            value={form.message}
            onChange={e => {
              setForm(f => ({ ...f, message: e.target.value }));
              if (messageMissing) { setMessageMissing(false); setError(""); }
            }}
            rows={6}
            maxLength={MAX_MESSAGE}
            aria-required="true"
            aria-invalid={messageMissing}
            aria-describedby={error ? "feedback-error" : undefined}
          />
        </div>

        {error && (
          <p id="feedback-error" role="alert" className="text-sm font-medium text-destructive dark:text-red-300">{error}</p>
        )}

        <Button type="submit" disabled={sending} className="w-full gap-2 h-12">
          {sending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
          {sending ? "Sending…" : "Send feedback"}
        </Button>
      </form>
    </div>
  );
}

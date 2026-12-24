import React, { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Send, Bot, Loader2, CheckCircle2, Mic, ArrowDownRight, AlertTriangle } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useSpeechToText } from "@/hooks/useSpeechToText";
import { scrollBehavior } from "@/lib/motion";

// Things the coach can really do: it keeps what you say in mind for future workouts and answers
// questions. It cannot change today's workout (see base44/functions/coachChat), so no suggestion asks for that.
const SUGGESTIONS = [
"Today's workout felt too hard for me",
"My shoulder hurts today. What should I do?",
"Please make my next workouts easier",
"What exercises can I do for bad knees?"];

const LIMIT_TEXT = "You have reached today's limit for this feature. It resets tomorrow.";

function MessageBubble({ message }) {
  const isUser = message.role === "user";

  // Safety replies (stop and get help) are shown as an alert so they cannot be missed.
  if (!isUser && message.redFlag) {
    return (
      <div className="flex justify-start">
        <div role="alert" className="w-full rounded-xl border-2 border-destructive bg-destructive/10 px-4 py-3">
          <div className="flex items-center gap-2 font-heading font-bold text-base text-foreground mb-2">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 text-destructive" aria-hidden="true" />
            <span>Important safety message</span>
          </div>
          <ReactMarkdown className="prose prose-base max-w-none font-medium text-foreground [&>p]:mb-2">
            {message.content}
          </ReactMarkdown>
        </div>
      </div>);
  }

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"} `}>
      {!isUser &&
      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center mr-2 flex-shrink-0 mt-1" aria-hidden="true">
          <Bot className="w-4 h-4 text-primary" />
        </div>
      }
      <div
        className={`max-w-[80%] px-4 py-2 text-sm rounded-xl ${
        isUser ?
        "bg-primary text-primary-foreground rounded-tr-sm" :
        "bg-card border border-border rounded-tl-sm"}`
        }>
        <span className="sr-only">{isUser ? "You said: " : "Coach said: "}</span>
        {isUser ?
        <p className="whitespace-pre-wrap break-words">{message.content}</p> :

        <ReactMarkdown className="prose prose-sm max-w-none [&>p]:mb-2 [&>ul]:pl-4 [&>ul]:list-disc [&>ol]:pl-4 [&>ol]:list-decimal">
            {message.content}
          </ReactMarkdown>
        }
        {message.planUpdated &&
        <div className="flex items-center gap-1.5 mt-2 text-xs text-primary font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Workout plan updated
          </div>
        }
      </div>
    </div>);

}

// Chat history is kept on this device, one copy per signed-in person.
// Only the signed-in person's own keys are ever read, written or cleared.
const LEGACY_SHARED_KEYS = ["fitability_chat_messages", "fitability_chat_timestamp"];
const CHAT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 1 week
const chatKey = (userId) => `fitability_chat_messages_${userId}`;
const chatTimeKey = (userId) => `fitability_chat_timestamp_${userId}`;

function loadPersistedMessages(userId) {
  try {
    // The old shared copy could belong to anyone who used this device, so it is never shown.
    // It is removed once, because nobody can open it any more.
    LEGACY_SHARED_KEYS.forEach((key) => localStorage.removeItem(key));

    const ts = localStorage.getItem(chatTimeKey(userId));
    if (!ts || Date.now() - Number(ts) > CHAT_TTL_MS) {
      localStorage.removeItem(chatKey(userId));
      localStorage.removeItem(chatTimeKey(userId));
      return { messages: [], wasReset: !!ts }; // wasReset=true only if there WAS a previous session
    }
    const stored = JSON.parse(localStorage.getItem(chatKey(userId)) || "[]");
    const messages = Array.isArray(stored) ?
    stored.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string") :
    [];
    return { messages, wasReset: false };
  } catch {
    return { messages: [], wasReset: false };
  }
}

function persistMessages(userId, msgs) {
  try {
    if (!localStorage.getItem(chatTimeKey(userId))) {
      localStorage.setItem(chatTimeKey(userId), String(Date.now()));
    }
    localStorage.setItem(chatKey(userId), JSON.stringify(msgs));
  } catch {
    // The device is out of storage space. The chat still works; it just is not kept after closing.
  }
}

// Turns a failed call into a plain message that says what to do next.
function describeError(e) {
  const status = e?.status || e?.response?.status;
  const serverText = e?.data?.error || e?.response?.data?.error;
  if (status === 401) {
    return { text: "You are signed out. Please sign in again, then send your message once more.", needsSignIn: true };
  }
  if (status === 429) {
    return { text: typeof serverText === "string" && serverText ? serverText : LIMIT_TEXT };
  }
  return { text: "The coach could not answer just now. Please check your connection, then tap Try again.", canRetry: true };
}

export default function CoachChat() {
  const [userId, setUserId] = useState(null);
  const [ready, setReady] = useState(false);
  const [messages, setMessages] = useState([]);
  const [wasReset, setWasReset] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [profile, setProfile] = useState(null);
  const [tourStep, setTourStep] = useState(null);
  // The tour's "Sounds good!" was sent: the arrow and the glow on Send go away.
  const [tourSent, setTourSent] = useState(false);
  // Tour demo: typing dots show for a moment before the Coach's reply, so the reply isn't missed.
  const [tourTyping, setTourTyping] = useState(false);
  const tourTimersRef = useRef([]);
  useEffect(() => () => tourTimersRef.current.forEach(clearTimeout), []);
  const [textareaHeight, setTextareaHeight] = useState(44);
  const [notice, setNotice] = useState(null); // { text, canRetry?, needsSignIn? }
  const [retryText, setRetryText] = useState(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const hasWelcomed = useRef(false);
  const tourStepRef = useRef(null);
  // "coach_replied" is the same step waiting for Next: the tour's messages stay on screen meanwhile.
  const isTourCoachMessage = tourStep === "coach_message" || tourStep === "coach_replied";

  const mic = useSpeechToText({
    onResult: (t) => {
      setInput((prev) => {
        const base = prev.trim();
        const merged = base ? `${base} ${t}` : t;
        // keep textarea height in sync
        if (textareaRef.current) {
          textareaRef.current.value = merged;
          textareaRef.current.style.height = 'auto';
          const newHeight = Math.min(textareaRef.current.scrollHeight, 120);
          textareaRef.current.style.height = newHeight + 'px';
          setTextareaHeight(newHeight);
        }
        return merged;
      });
    }
  });

  const handleInputChange = (e) => {
    setInput(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const newHeight = Math.min(textareaRef.current.scrollHeight, 120);
      textareaRef.current.style.height = newHeight + 'px';
      setTextareaHeight(newHeight);
    }
  };

  useEffect(() => {
    if (messages.length > 1 || sending || tourTyping) {
      setTimeout(() => {
        // Glides to the newest message, or jumps there when Reduce motion is on.
        messagesEndRef.current?.scrollIntoView({ behavior: scrollBehavior() });
      }, 0);
    }
  }, [messages, sending, tourTyping]);

  useEffect(() => {
    // Listen for tour step changes — this is the reliable signal for the current tour step,
    // used instead of reading window.fitabilityTourStep directly (which is racy).
    const handleTourChange = (e) => {
      tourStepRef.current = e.detail.tourStep;
      setTourStep(e.detail.tourStep);
    };
    window.addEventListener("fitability-tour-step-change", handleTourChange);
    // Set initial tour step if already active
    if (window.fitabilityTourStep) {
      tourStepRef.current = window.fitabilityTourStep;
      setTourStep(window.fitabilityTourStep);
    }
    return () => window.removeEventListener("fitability-tour-step-change", handleTourChange);
  }, []);

  // Keep this person's chat on this device whenever it changes
  useEffect(() => {
    if (userId && messages.length > 0) persistMessages(userId, messages);
  }, [messages, userId]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      let me = null;
      try {
        me = await base44.auth.me();
      } catch {
        me = null;
      }
      if (cancelled) return;
      if (!me?.id) {
        setNotice({ text: "You are signed out. Please sign in to chat with your coach.", needsSignIn: true });
        setReady(true);
        return;
      }
      const saved = loadPersistedMessages(me.id);
      setUserId(me.id);
      setMessages(saved.messages);
      setWasReset(saved.wasReset);

      let prof = null;
      try {
        const profiles = await base44.entities.UserProfile.filter({ created_by_id: me.id });
        prof = profiles[0] || null;
      } catch {
        setNotice({ text: "We could not load your profile. You can still chat. If the coach does not seem to know you, close this page and open it again." });
      }
      if (cancelled) return;
      setProfile(prof);
      setReady(true);
      // Non-tour welcome: show intro when chat is empty and NOT in the coach tour step.
      // The tour-step-watching effect below handles the coach tour welcome.
      const inCoachTour = tourStepRef.current === "coach" || tourStepRef.current === "coach_message";
      if (prof && !hasWelcomed.current && !inCoachTour && saved.messages.length === 0) {
        hasWelcomed.current = true;
        await sendWelcome(prof);
      }
    };
    init();
    return () => { cancelled = true; };
    // Runs once when the page opens.
  }, []);

  // Drives the onboarding coach welcome — must not depend on fragile global timing.
  // Fires when the tour reaches the "coach" (or "coach_message") step, whether CoachChat
  // mounted before or after the tour advanced. Idempotent via hasWelcomed ref.
  useEffect(() => {
    if ((tourStep === "coach" || tourStep === "coach_message") && profile && !hasWelcomed.current) {
      hasWelcomed.current = true;
      sendWelcome(profile);
    }
  }, [tourStep, profile]);

  // Pre-fill message and disable input during coach message tour step.
  // Coming back to this step (Back from the next step) starts it fresh: the demo message and
  // its reply are taken out, so the person can send it again.
  useEffect(() => {
    if (!isTourCoachMessage) {
      // Leaving this step (Leave, Back, or the tour moving on) takes the tour's typed
      // "Sounds good!" back out of the box, so it isn't left there as if the person wrote it.
      setInput((cur) => (cur === "Sounds good!" || "Sounds good!".startsWith(cur) && cur ? "" : cur));
      return;
    }
    setTourSent(false);
    setTourTyping(false);
    setMessages((prev) => (prev.some((m) => m.tourDemo) ? prev.filter((m) => !m.tourDemo) : prev));
    const full = "Sounds good!";
    setInput("");
    const timers = [];
    for (let k = 1; k <= full.length; k++) {
      timers.push(setTimeout(() => setInput(full.slice(0, k)), 1000 + k * 70));
    }
    return () => timers.forEach(clearTimeout);
  }, [isTourCoachMessage]);

  // Auto-disable send button during coach message step
  const sendButtonDisabled = () => {
    return !ready || !userId || !input.trim() || sending || isTourCoachMessage && input !== "Sounds good!";
  };

  const sendWelcome = async (prof) => {
    // Use tourStepRef (reliable, updated via custom event) instead of window.fitabilityTourStep (racy)
    const inCoachTour = tourStepRef.current === "coach" || tourStepRef.current === "coach_message";
    // Instant intro during the onboarding tour (skip the slow LLM round-trip)
    if (inCoachTour) {
      // USER-AUTHORED COPY — do not overwrite or regenerate — preserved character-for-character
      setMessages([{ role: "assistant", content: `Hi ${prof?.display_name || "there"}! 💪 I'm your FitAbility Coach. I can help you adjust and fine-tune your workouts, suggest modifications for exercises, answer fitness questions, and keep you moving safely.\n\nKeep me updated on any changes to your health and conditions — whether things are improving, getting tougher, or anything that affects your workouts. The better I understand you, the better I can support your fitness journey. I'll remember what you tell me and tailor your plan around it.` }]);
      // Only advance if we're still on the "coach" step; if already on "coach_message", don't re-dispatch
      if (tourStepRef.current === "coach") {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent("fitability-tour-step-change", { detail: { tourStep: "coach_message" } }));
        }, 300);
      }
      return;
    }
    setSending(true);
    try {
      const res = await base44.functions.invoke("coachChat", {
        messages: [],
        isWelcome: true,
        profileName: prof?.display_name
      });
      const reply = res?.data?.reply;
      if (typeof reply !== "string" || !reply) throw new Error("No welcome text");
      setMessages([{ role: "assistant", content: reply.trim() }]);
      // If in coach tour step, advance to coach_message step
      if (tourStepRef.current === "coach") {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent("fitability-tour-step-change", { detail: { tourStep: "coach_message" } }));
        }, 300);
      }
    } catch (e) {
      const info = describeError(e);
      if (info.needsSignIn) {
        setNotice(info);
      } else {
        // The welcome is only a greeting, so a plain one is shown and the chat stays usable.
        setMessages([{ role: "assistant", content: `Hi ${prof?.display_name || "there"}! I'm your FitAbility Coach. You can tell me how your workouts feel, and ask me questions about exercises.` }]);
      }
    } finally {
      setSending(false);
    }
  };

  // `isRetry` sends the last message again without adding it to the chat a second time.
  const sendMessage = async (text, isRetry = false) => {
    const userText = (typeof text === "string" ? text : input).trim();
    if (!userText || sending || !userId) return;
    setNotice(null);
    setRetryText(null);

    let history = messages;
    if (!isRetry) {
      setInput("");
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      history = [...messages, { role: "user", content: userText }];
      setMessages(history);
    }

    // Guided tour step: the tour types this exact message itself (the box is locked), so the
    // fixed tour reply is shown here on the page. Every message a person writes goes to the coach.
    if (isTourCoachMessage && !isRetry && userText === "Sounds good!") {
      // The tour hides its bar while the reply shows, so nothing covers it.
      window.dispatchEvent(new CustomEvent("fitability-tour-demo", { detail: true }));
      setTourSent(true);
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        return last && last.role === "user" && last.content === userText ? [...prev.slice(0, -1), { ...last, tourDemo: true }] : prev;
      });
      // The Coach "types" for a moment first, so the reply doesn't appear before anyone looks.
      setTourTyping(true);
      tourTimersRef.current.push(setTimeout(() => {
        setTourTyping(false);
        setMessages((prev) => [...prev, {
          role: "assistant",
          tourDemo: true,
          content: "Perfect! Tell me any time how your workouts feel, or if your health or what you can do changes, and your next workouts will use it."
        }]);
        tourTimersRef.current.push(setTimeout(() => {
          // The tour now waits for Next here, so the reply can be read at the person's own speed.
          window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "coach_message_sent" }));
        }, 1200));
      }, 1800));
      return;
    }

    setSending(true);

    try {
      const res = await base44.functions.invoke("coachChat", {
        messages: history.map((m) => ({ role: m.role, content: m.content }))
      });
      const data = res?.data || {};
      if (typeof data.reply !== "string" || !data.reply) throw new Error("No reply text");
      setMessages((prev) => [...prev, {
        role: "assistant",
        content: data.reply,
        planUpdated: !!data.planUpdated,
        ...(data.redFlag ? { redFlag: data.redFlag } : {})
      }]);

      // Save the coach's short notes back to the profile, so future workouts can use them.
      if (data.updatedMemory && profile?.id) {
        try {
          await base44.entities.UserProfile.update(profile.id, { coach_memory: data.updatedMemory });
          setProfile((prev) => prev ? { ...prev, coach_memory: data.updatedMemory } : prev);
        } catch {
          setNotice({ text: "Your coach answered, but the coach's notes could not be saved this time. They will be saved with your next message." });
        }
      }

    } catch (e) {
      const info = describeError(e);
      setNotice(info);
      if (info.canRetry) setRetryText(userText);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!sendButtonDisabled()) sendMessage();
    }
  };

  const signIn = () => {
    try {
      // The app's own sign-in page (it works on the website and inside the phone app).
      window.location.assign("/login");
    } catch {
      setNotice({ text: "We could not open the sign-in page. Please close the app, open it again, and sign in." });
    }
  };

  return (
    // The chat fills the screen between the top bar and the bottom navigation. The bottom edge uses the
    // navigation's real height (--app-bottom-nav-height, set by AppLayout), so it stays right with large text.
    <div className="fixed top-16 left-0 right-0 z-30 flex flex-col" style={{ bottom: "var(--app-bottom-nav-height, 0px)" }}>
      {/* Coach Header */}
      <div className="flex-shrink-0 flex items-center gap-3 border-b border-border bg-card px-4 py-3">
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center" aria-hidden="true">
          <Bot className="w-5 h-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="font-heading font-semibold text-sm">FitAbility Coach</h1>
          <p className="text-xs text-muted-foreground">Chat resets weekly · your preferences are always remembered</p>
        </div>
      </div>

      {/* Messages: new messages are announced politely to screen readers */}
      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-label="Conversation with your coach"
        className="flex-1 overflow-y-auto min-h-0 px-4 py-4 bg-background"
        style={{ paddingBottom: `${textareaHeight + 16}px` }}>
        {ready && messages.length === 0 && !sending &&
        <div className="flex flex-col items-center justify-center h-full text-center gap-4 py-8">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center" aria-hidden="true">
              <Bot className="w-8 h-8 text-primary" />
            </div>
            <div>
              <p className="font-heading font-semibold text-foreground">Hi, I'm your FitAbility Coach!</p>
              <p className="text-sm text-muted-foreground mt-1 max-w-xs">
                Tell me how your workouts are going. I can keep it in mind for your future workouts and answer your exercise questions.
              </p>
            </div>
            <div className="flex flex-col gap-2 w-full max-w-xs mt-2">
              {SUGGESTIONS.map((s) =>
            <button
              type="button"
              key={s}
              onClick={() => sendMessage(s)}
              disabled={!userId || sending}
              className="text-left text-sm px-4 py-2.5 min-h-[2.75rem] rounded-xl border border-border hover:border-primary/40 hover:bg-secondary transition-all disabled:opacity-50">

                  {s}
                </button>
            )}
            </div>
          </div>
        }

        {wasReset && (
          <div className="mb-3 mt-1 text-center text-xs text-muted-foreground bg-muted/60 rounded-xl px-3 py-2">
            <span aria-hidden="true">🔄 </span>Your weekly chat history was cleared — but your coach still remembers your preferences and history.
          </div>
        )}

        <div className="flex flex-col gap-3">
          {messages.map((msg, i) =>
          <MessageBubble key={i} message={msg} />
          )}
        </div>

        {tourTyping &&
        <div role="status" aria-label="Your coach is writing" className="flex items-end gap-2 mt-3">
            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0" aria-hidden="true">
              <Bot className="w-4 h-4 text-primary" />
            </div>
            <div className="bg-card border border-border rounded-2xl px-4 py-3 flex gap-1.5" aria-hidden="true">
              <span className="w-2 h-2 rounded-full bg-muted-foreground motion-safe:animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="w-2 h-2 rounded-full bg-muted-foreground motion-safe:animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="w-2 h-2 rounded-full bg-muted-foreground motion-safe:animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        }

        {(sending || !ready) &&
        <div role="status" className="flex items-center gap-2 mt-3 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>{ready ? "Your coach is writing…" : "Opening your chat…"}</span>
          </div>
        }

        <div ref={messagesEndRef} />
      </div>

      {isTourCoachMessage &&
      <style>{`
          [data-tour-coach-input] {
            color: hsl(var(--foreground)) !important;
          }
          [data-tour-coach-input]::placeholder {
            color: hsl(var(--foreground)) !important;
          }
          [data-tour-coach-input]::selection {
            background: hsl(var(--primary)) !important;
            color: hsl(var(--primary-foreground)) !important;
          }
        `}</style>
      }

      {/* Problems and what to do next */}
      {notice &&
      <div role="alert" className="flex-shrink-0 border-t border-border bg-card px-4 py-3 text-sm">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-destructive" aria-hidden="true" />
            <p className="flex-1 text-foreground">{notice.text}</p>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {notice.canRetry && retryText &&
          <Button type="button" variant="outline" className="min-h-[2.75rem]" disabled={sending} onClick={() => sendMessage(retryText, true)}>
                Try again
              </Button>
          }
            {notice.needsSignIn &&
          <Button type="button" className="min-h-[2.75rem]" onClick={signIn}>
                Sign in
              </Button>
          }
            <Button type="button" variant="ghost" className="min-h-[2.75rem]" onClick={() => setNotice(null)}>
              Close this message
            </Button>
          </div>
        </div>
      }

      {/* Voice typing status: everything heard is shown as text in the message box */}
      {mic.supported && !isTourCoachMessage && (mic.listening || mic.error) &&
      <div className="flex-shrink-0 bg-card px-4 pt-2 text-sm">
          {mic.listening &&
        <p role="status" className="text-foreground">
              Listening. Say your message and it will appear in the box as text. Tap the microphone again to stop.
            </p>
        }
          {!mic.listening && mic.error &&
        <p role="alert" className="text-foreground">{mic.error}</p>
        }
        </div>
      }

      {/* Input */}
      <div className={`flex-shrink-0 border-t border-border bg-card px-4 py-2 ${isTourCoachMessage ? "pointer-events-none" : ""}`}>
        <div className="flex gap-2 items-center">
          <label htmlFor="coach-message" className="sr-only">Message to your coach</label>
          <textarea
            id="coach-message"
            ref={textareaRef}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder="Tell me how your workout is going…"
            className={`flex-1 rounded-xl px-3 py-2 my-2 border border-input bg-transparent resize-none overflow-hidden ${isTourCoachMessage ? "text-foreground" : ""}`}
            disabled={sending || isTourCoachMessage || !userId}
            data-tour-coach-input
            style={{ minHeight: '2.75rem', fontFamily: 'inherit', fontSize: 'inherit' }} />

          {mic.supported && !isTourCoachMessage && (
            <Button
              type="button"
              onClick={mic.toggle}
              disabled={sending || !userId}
              size="icon"
              variant={mic.listening ? "destructive" : "outline"}
              className="rounded-xl my-2 flex-shrink-0 h-11 w-11"
              aria-label={mic.listening ? "Stop voice typing" : "Start voice typing"}
              aria-pressed={mic.listening}
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
            </Button>
          )}

          {isTourCoachMessage && !tourSent && (
            <style>{`
              @keyframes coach-send-pulse {
                0%, 100% { transform: scale(1);    box-shadow: 0 0 0 0   var(--tour-navy-glow); }
                50%      { transform: scale(1.04); box-shadow: 0 0 16px 4px var(--tour-navy-glow); }
              }
              [data-tour-send-btn="true"] {
                animation: coach-send-pulse 1.1s ease-in-out infinite !important;
                border: 2px solid var(--tour-glow) !important;
                outline: 2px solid var(--tour-glow) !important;
                outline-offset: 2px !important;
                pointer-events: auto !important;
              }
              @keyframes coach-send-arrow-bounce {
                0%, 100% { transform: translateY(0); }
                50%      { transform: translateY(8px); }
              }
              .tour-send-arrow {
                animation: coach-send-arrow-bounce 1s ease-in-out infinite;
              }
            `}</style>
          )}
          <div className="relative flex-shrink-0">
            {isTourCoachMessage && !tourSent && (
              <div className="tour-send-arrow absolute z-[100] pointer-events-none" style={{ right: "3rem", bottom: "3.0625rem" }} aria-hidden="true">
                <ArrowDownRight className="w-12 h-12 tour-arrow-icon" />
              </div>
            )}
            <Button
              type="button"
              onClick={() => sendMessage()}
              data-tour-send-btn={isTourCoachMessage && !tourSent ? "true" : undefined}
              disabled={sendButtonDisabled()}
              size="icon"
              className="rounded-xl my-2 flex-shrink-0 h-11 w-11"
              style={isTourCoachMessage ? { pointerEvents: "auto" } : {}}
              aria-label="Send message"
              data-tour-coach-send={isTourCoachMessage ? "true" : undefined}>

              <Send className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </div>);

}

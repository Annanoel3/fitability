import React from "react";
import { Loader2, Mic, MicOff, RotateCcw, Square, Undo2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The caption box for audio coaching. It stays at the top of the screen and
 * shows, as text, the line the coach is saying right now. It also shows what
 * the coach is doing (speaking, listening), confirms each voice command in
 * words, and has one large button to stop the voice or hear it again.
 *
 * The caption text is not announced by screen readers on purpose: the coach
 * is already saying those words out loud.
 */
export default function CoachCaption({ audio, lastCommand, onStop, onRepeat, onUndo }) {
  const { speaking, preparing, listening, voiceOn, caption, audioError } = audio;

  let StatusIcon = Volume2;
  let statusText = "Audio coaching is on. Use the buttons on the screen to move on.";
  if (preparing) { StatusIcon = Loader2; statusText = "Getting the coach's voice ready."; }
  else if (speaking) { StatusIcon = Volume2; statusText = "The coach is speaking."; }
  else if (voiceOn && listening) { StatusIcon = Mic; statusText = "Listening. Say a command."; }
  else if (voiceOn) { StatusIcon = Mic; statusText = "Voice commands are on."; }
  else { StatusIcon = MicOff; }

  const lines = caption && Array.isArray(caption.lines) ? caption.lines : [];
  const showAll = !!(caption && caption.showAll) || !!audioError;
  const currentLine = lines.length ? lines[Math.min(caption.index || 0, lines.length - 1)] : "";
  const busy = speaking || preparing;

  return (
    <section aria-label="What the coach is saying" className="rounded-xl border-2 border-primary bg-card p-4 shadow-md">
      <p className="flex items-center gap-2 text-base font-semibold text-foreground" role="status">
        <StatusIcon className={`h-5 w-5 shrink-0 text-primary ${preparing ? "animate-spin" : ""}`} aria-hidden="true" />
        <span>{statusText}</span>
      </p>

      {lines.length > 0 && (
        <div className="mt-2" aria-live="off">
          <p className="sr-only">{busy ? "The coach is saying:" : "The coach said:"}</p>
          {showAll ? (
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {lines.map((line, i) => (
                <p key={i} className="text-lg font-semibold leading-snug text-foreground">{line}</p>
              ))}
            </div>
          ) : (
            <p className="text-xl font-semibold leading-snug text-foreground">{currentLine}</p>
          )}
        </div>
      )}

      {lastCommand && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
          <p className="min-w-0 flex-1 text-base text-foreground">
            {lastCommand.heard ? <span className="font-semibold">You said “{lastCommand.heard}”. </span> : null}
            {lastCommand.message}
          </p>
          {lastCommand.canUndo && (
            <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal px-4 py-2 text-base" onClick={onUndo}>
              <Undo2 className="h-5 w-5" aria-hidden="true" />
              Undo
            </Button>
          )}
        </div>
      )}

      <div className="mt-3">
        {busy ? (
          <Button type="button" variant="destructive" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={onStop}>
            <Square className="h-5 w-5" aria-hidden="true" />
            Stop audio
          </Button>
        ) : (
          <Button type="button" variant="outline" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={onRepeat}>
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            Hear it again
          </Button>
        )}
      </div>
    </section>
  );
}

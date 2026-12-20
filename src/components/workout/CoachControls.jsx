import React from "react";
import { HelpCircle, Mic, MicOff, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import WorkoutNotice from "@/components/workout/WorkoutNotice";

/**
 * Settings for audio coaching while it is on: turn voice commands on or off,
 * hear the list of commands, turn audio coaching off. Any problem with the
 * voice or the microphone is shown here in plain words.
 */
export default function CoachControls({ audio, onToggleVoice, onHelp, onTurnOff, onRetryAudio }) {
  const { voiceOn, voiceSupported, audioError, voiceError } = audio;
  return (
    <section aria-label="Audio coaching settings" className="mb-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        {voiceSupported && (
          <Button
            type="button"
            variant="outline"
            aria-pressed={voiceOn}
            className="min-h-11 h-auto flex-1 whitespace-normal py-2 text-base"
            onClick={onToggleVoice}
          >
            {voiceOn ? <Mic className="h-5 w-5" aria-hidden="true" /> : <MicOff className="h-5 w-5" aria-hidden="true" />}
            {voiceOn ? "Voice commands: on" : "Voice commands: off"}
          </Button>
        )}
        {voiceOn && (
          <Button type="button" variant="outline" className="min-h-11 h-auto flex-1 whitespace-normal py-2 text-base" onClick={onHelp}>
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
            What can I say?
          </Button>
        )}
        <Button type="button" variant="outline" className="min-h-11 h-auto flex-1 whitespace-normal py-2 text-base" onClick={onTurnOff}>
          <VolumeX className="h-5 w-5" aria-hidden="true" />
          Turn off audio
        </Button>
      </div>
      <WorkoutNotice message={audioError} actionLabel="Hear it again" onAction={onRetryAudio} />
      <WorkoutNotice message={voiceError} />
    </section>
  );
}

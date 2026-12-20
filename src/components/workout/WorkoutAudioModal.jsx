import React, { useEffect, useState } from "react";
import { Headphones } from "lucide-react";
import { Button } from "@/components/ui/button";
import SimpleDialog from "@/components/workout/SimpleDialog";

/**
 * Asks how the person wants audio coaching before it starts.
 * onConfirm({ voiceCommands }) is called when they tap "Start audio coaching".
 * The microphone is only asked for if they leave "Use voice commands" ticked.
 */
export default function WorkoutAudioModal({ isOpen, onClose, onConfirm, voiceSupported }) {
  const [voiceCommands, setVoiceCommands] = useState(!!voiceSupported);

  useEffect(() => {
    if (isOpen) setVoiceCommands(!!voiceSupported);
  }, [isOpen, voiceSupported]);

  return (
    <SimpleDialog
      open={isOpen}
      onClose={onClose}
      title="Audio coaching"
      description="The coach reads each exercise out loud. Everything the coach says is also shown as words on the screen."
    >
      <div className="space-y-4">
        {voiceSupported ? (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border-2 border-border p-3">
            <input
              type="checkbox"
              className="mt-1 h-6 w-6 shrink-0 accent-primary"
              checked={voiceCommands}
              onChange={(e) => setVoiceCommands(e.target.checked)}
            />
            <span>
              <span className="block text-base font-semibold text-foreground">Use voice commands</span>
              <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
                Say words like next, back, repeat, skip, pause and done instead of tapping. This uses the microphone, so your phone will ask you to allow it. Untick this if you are in a noisy place.
              </span>
            </span>
          </label>
        ) : (
          <p className="text-base text-muted-foreground">
            Voice commands are not available on this device. Use the large buttons on the screen to move through the workout.
          </p>
        )}

        <Button
          type="button"
          className="min-h-12 h-auto w-full whitespace-normal py-3 text-base"
          onClick={() => { if (onConfirm) onConfirm({ voiceCommands: !!voiceSupported && voiceCommands }); }}
        >
          <Headphones className="h-5 w-5" aria-hidden="true" />
          Start audio coaching
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-12 h-auto w-full whitespace-normal py-3 text-base"
          onClick={onClose}
        >
          Not now
        </Button>
      </div>
    </SimpleDialog>
  );
}

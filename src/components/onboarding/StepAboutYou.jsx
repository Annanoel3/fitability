import React from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import SpeakButton from "@/components/onboarding/SpeakButton";
import { ABOUT_TITLE, ABOUT_PROMPT, ABOUT_PLACEHOLDER } from "@/components/onboarding/aboutYou";

// "Tell us about you": one open question. When Continue is tapped, the answer is read
// once and the later steps are filled in from it (see aboutYou.js). It can be left empty.
export default function StepAboutYou({ data, onChange }) {
  const text = data.about_text || "";
  const addSpoken = (transcript) => {
    const spoken = String(transcript || "").trim();
    if (!spoken) return;
    onChange({ about_text: text.trim() ? text.trim() + " " + spoken : spoken });
  };

  return (
    <div className="space-y-6">
      <div className="text-center mb-6">
        <h2 className="text-2xl font-heading font-bold text-foreground">{ABOUT_TITLE}</h2>
        <p className="text-muted-foreground mt-2">
          Write as much or as little as you like. We will fill in the next steps from it, so you only answer what is left.
        </p>
      </div>

      <div>
        <Label htmlFor="onb-about" className="text-base font-medium leading-relaxed">{ABOUT_PROMPT}</Label>
        <Textarea
          id="onb-about"
          value={text}
          onChange={(e) => onChange({ about_text: e.target.value.slice(0, 4000) })}
          placeholder={ABOUT_PLACEHOLDER}
          rows={7}
          className="mt-3 text-base"
        />
        <SpeakButton about="Tell us about you" onText={addSpoken} />
        <p className="text-sm text-muted-foreground mt-2">You can skip this and answer each step instead.</p>
      </div>
    </div>
  );
}

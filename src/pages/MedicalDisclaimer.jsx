import React from "react";
import { AlertTriangle } from "lucide-react";
import LegalPage, { LegalSection, LegalList, LegalEmail, LEGAL_COMPANY } from "@/components/shared/LegalPage";

export default function MedicalDisclaimer() {
  return (
    <LegalPage title="Medical Disclaimer">

      <div className="bg-card border-2 border-destructive rounded-2xl p-5 flex items-start gap-3">
        <AlertTriangle className="w-7 h-7 text-destructive dark:text-red-300 flex-shrink-0" aria-hidden="true" />
        <div className="space-y-2">
          <p className="text-base font-bold text-foreground">FitAbility is not medical advice.</p>
          <p>
            FitAbility is a fitness app. It is not a doctor, a physical therapist, a medical device or an emergency
            service, and it does not replace any of them.
          </p>
        </div>
      </div>

      <LegalSection title="Talk to your doctor before you start">
        <p>
          Before you start exercising with FitAbility, talk to your doctor or physical therapist. This matters most if
          you have a disability, a long-term health condition, a recent injury or surgery, or if you are pregnant. Ask
          them which kinds of movement are safe for you, and follow their advice over anything the app suggests.
        </p>
      </LegalSection>

      <LegalSection title="Stop and get help if you have any of these">
        <p>Stop exercising right away and get medical help if you have:</p>
        <LegalList>
          <li>Chest pain</li>
          <li>Severe breathlessness</li>
          <li>Fainting</li>
          <li>Sudden weakness or numbness</li>
          <li>Severe dizziness</li>
          <li>A sudden, severe headache</li>
        </LegalList>
        <p className="font-semibold">
          If you think it is an emergency, call your local emergency number (911 in the United States).
        </p>
        <p>Also stop and rest if an exercise causes sharp or new pain. Tell your doctor about it.</p>
      </LegalSection>

      <LegalSection title="What FitAbility does">
        <p>
          FitAbility uses artificial intelligence (AI) to suggest workouts, based only on what you tell it about your
          body, your health and how you feel. The app checks each workout against the limits in your profile, but it
          cannot examine you and it cannot know everything about your health.
        </p>
      </LegalSection>

      <LegalSection title="The AI can be wrong">
        <p>
          A workout, an exercise description, a picture or a coach answer may be wrong or may not suit you. If an
          exercise does not feel right for your body, skip it. You decide what you do, and you exercise at your own
          risk.
        </p>
      </LegalSection>

      <LegalSection title="The app does not diagnose or treat">
        <LegalList>
          <li>It does not diagnose any condition.</li>
          <li>It does not treat any condition.</li>
          <li>It does not tell you to start, stop or change any medicine or treatment.</li>
          <li>The pain and mood check-ins are for building your workout. Nobody watches them for emergencies.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Contact">
        <p>{LEGAL_COMPANY}: <LegalEmail /></p>
      </LegalSection>

    </LegalPage>
  );
}

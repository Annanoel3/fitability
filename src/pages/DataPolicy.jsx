import React from "react";
import { Link } from "react-router-dom";
import LegalPage, { LegalSection, LegalList, LegalEmail, LEGAL_COMPANY, LEGAL_LINK_CLASS } from "@/components/shared/LegalPage";

// One row per company that receives information: who, what they receive, and why.
const SERVICES = [
  {
    name: "Base44",
    role: "Hosting, accounts and database",
    receives: "Your account (your email address and sign-in, or the made-up address of your phone's account if you started without creating one) and everything saved to it: your profile and health details, workouts, check-ins, logs and what the coach remembers.",
  },
  {
    name: "OpenAI",
    role: "Artificial intelligence (AI)",
    receives: "The profile and health details used to build a workout, what you type or say about your health during setup, your coach messages, voice recordings you make (to turn them into text), text that is read aloud (to make the audio), and exercise names and descriptions (to make pictures).",
  },
  {
    name: "Supabase",
    role: "File storage",
    receives: "The audio files made for reading aloud and the exercise pictures. These files are not labeled with your name or your account.",
  },
  {
    name: "OneSignal",
    role: "Notifications",
    receives: "Your device's push token, your account email address (used as your ID) and the text of each notification, which can include the name you want to be called.",
  },
  {
    name: "Google AdMob",
    role: "Ads in the Android app",
    receives: "Your device's advertising ID and other device information. The app does not send your profile or health details to AdMob.",
  },
  {
    name: "Google",
    role: "Sign-in, only if you choose “Continue with Google”",
    receives: "Google tells us your name and email address so you can sign in.",
  },
];

export default function DataPolicy() {
  return (
    <LegalPage title="Data & Intellectual Property Policy">

      <LegalSection title="1. About this page">
        <p>
          This page explains where your information is kept, which companies receive it, and who owns what in
          FitAbility. FitAbility is made by {LEGAL_COMPANY}. The{" "}
          <Link to="/privacy" className={LEGAL_LINK_CLASS}>Privacy Policy</Link> has the full list of what we collect and
          why.
        </p>
      </LegalSection>

      <LegalSection title="2. Where your information goes">
        <ul className="space-y-3">
          {SERVICES.map(service => (
            <li key={service.name} className="rounded-xl border border-border bg-card p-4">
              <p className="font-semibold text-foreground">{service.name}</p>
              <p className="text-muted-foreground">{service.role}</p>
              <p className="mt-1">{service.receives}</p>
            </li>
          ))}
        </ul>
        <p>
          Your feedback is saved with Base44 and a copy goes to the developer by email, marked with your account ID.
          The same happens when you ask the coach for something the app cannot do, or tell the coach what you think of
          the app.
        </p>
      </LegalSection>

      <LegalSection title="3. Health details and AI">
        <p>
          The health details you type into the app are sent to OpenAI to build your workouts and to write the coach’s
          answers. They are sent together with the name you want to be called. They are not made anonymous.
        </p>
        <p>
          If you do not want a detail to be sent, leave it out of your profile or remove it in Settings. Your workouts
          will then be built without it.
        </p>
      </LegalSection>

      <LegalSection title="4. Voice">
        <p>
          The voice features are optional. When you speak to the app, the recording is sent to OpenAI to be turned into
          text. The app does not save the recording. When the app reads aloud, the audio is made by OpenAI and the audio
          file is stored with Supabase.
        </p>
      </LegalSection>

      <LegalSection title="5. Ads and tracking">
        <p>
          The Android app shows ads through Google AdMob. AdMob uses your device’s advertising ID. You can reset or
          delete that ID in your Android device’s settings.
        </p>
      </LegalSection>

      <LegalSection title="6. What is kept on your device">
        <p>
          Your sign-in, your display settings, your recent coach chat, a workout you have started but not finished,
          the answers you have given so far during setup, whether you chose to talk or tap during setup, and a count of how many times the app was opened.
        </p>
      </LegalSection>

      <LegalSection title="7. Keeping and deleting">
        <LegalList>
          <li>We keep the information saved to your account until you delete it or delete your account.</li>
          <li>
            You can delete it inside the app, in Settings:{" "}
            <Link to="/delete-data" className={LEGAL_LINK_CLASS}>Delete my data</Link> or{" "}
            <Link to="/delete-account" className={LEGAL_LINK_CLASS}>Delete my account</Link>.
          </li>
          <li>
            Information already sent to the companies above is kept by them under their own rules. Deleting in the app
            does not delete it from their systems.
          </li>
          <li>
            The audio files and exercise pictures stored with Supabase are not linked to your account, so deleting your
            account does not remove them.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="8. Who owns what">
        <LegalList>
          <li>The information you put into the app is yours. You allow us to use it to run the app for you.</li>
          <li>The app, its name, its design and its code belong to {LEGAL_COMPANY}.</li>
          <li>You may use the workouts the app makes for you for your own personal fitness.</li>
          <li>Please ask us in writing before you copy, sell or republish any part of the app, or collect its content in bulk.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="9. Contact">
        <p>{LEGAL_COMPANY}: <LegalEmail /></p>
      </LegalSection>

    </LegalPage>
  );
}

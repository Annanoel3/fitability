import React from "react";
import { Link } from "react-router-dom";
import LegalPage, { LegalSection, LegalList, LegalEmail, LEGAL_COMPANY, LEGAL_LINK_CLASS } from "@/components/shared/LegalPage";

export default function TermsConditions() {
  return (
    <LegalPage title="Terms & Conditions">

      <LegalSection title="1. Agreeing to these terms">
        <p>
          FitAbility (“the app”) is made by {LEGAL_COMPANY} (“we”, “us”). By using the app you agree to these terms and
          to our <Link to="/privacy" className={LEGAL_LINK_CLASS}>Privacy Policy</Link>. If you do not agree, please do
          not use the app.
        </p>
      </LegalSection>

      <LegalSection title="2. What the app is">
        <p>
          FitAbility uses artificial intelligence (AI) to suggest workouts for people with disabilities, long-term pain,
          injuries and limited mobility, based on what you tell it. The app is provided as it is. It may change, and it
          may not always be available. Some AI features have a daily limit.
        </p>
        <p className="font-semibold">
          FitAbility is not a medical service. It does not replace advice, diagnosis or treatment from a doctor or
          physical therapist. Talk to your doctor before you start. Read the
          full <Link to="/medical-disclaimer" className={LEGAL_LINK_CLASS}>Medical Disclaimer</Link>.
        </p>
      </LegalSection>

      <LegalSection title="3. Who can use it">
        <p>You must be at least 13 years old to use the app.</p>
      </LegalSection>

      <LegalSection title="4. What you agree to do">
        <LegalList>
          <li>Give true and up-to-date information about your body and your health, because your workouts are built from it.</li>
          <li>Talk to your doctor or physical therapist before you start exercising.</li>
          <li>
            Stop exercising right away and get medical help if you have chest pain, severe breathlessness, fainting,
            sudden weakness or numbness, severe dizziness or a sudden severe headache.
          </li>
          <li>Call emergency services (911 in the United States) in an emergency. The app cannot do that for you.</li>
          <li>Keep your sign-in details to yourself.</li>
          <li>Use the app lawfully, and do not try to break it, copy it or take its content in bulk.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="5. AI content and your safety">
        <p>
          Workouts, exercise descriptions, pictures and coach answers are made by AI from the information you give. We
          cannot check your medical history, and the AI can be wrong. Exercise always carries some risk. You choose
          which exercises to do, and you do them at your own risk.
        </p>
      </LegalSection>

      <LegalSection title="6. Ads">
        <p>The app is free to use. The Android app shows ads, which pay for it.</p>
      </LegalSection>

      <LegalSection title="7. Your information">
        <p>
          The information you put into the app stays yours. You allow us to use it to run the app for you, as described
          in the <Link to="/privacy" className={LEGAL_LINK_CLASS}>Privacy Policy</Link> and
          the <Link to="/data-policy" className={LEGAL_LINK_CLASS}>Data & IP Policy</Link>.
        </p>
      </LegalSection>

      <LegalSection title="8. Our content">
        <p>
          The app, its name, its design and its code belong to {LEGAL_COMPANY}. You may use the app and its workouts for
          your own personal fitness. Please ask us in writing before you copy, sell or republish any part of the app.
        </p>
      </LegalSection>

      <LegalSection title="9. Limits on our responsibility">
        <p>
          As far as the law allows, {LEGAL_COMPANY} is not responsible for injury, a health condition getting worse,
          lost data, or any other loss that comes from using the app or from not being able to use it. This includes
          following a workout or other AI content from the app without checking with a medical professional.
        </p>
        <p>
          Some places do not allow limits like these. Where that is the case, our responsibility is limited only as far
          as the law there allows.
        </p>
      </LegalSection>

      <LegalSection title="10. If your use of the app causes a claim">
        <p>
          If someone makes a claim against {LEGAL_COMPANY} because you broke these terms or broke the law while using
          the app, you agree to cover the reasonable costs of that claim.
        </p>
      </LegalSection>

      <LegalSection title="11. Ending your account">
        <p>
          You can delete your account at any time inside the app: go to Settings, then{" "}
          <Link to="/delete-account" className={LEGAL_LINK_CLASS}>Delete my account</Link>. We may suspend or close an
          account that breaks these terms.
        </p>
      </LegalSection>

      <LegalSection title="12. Which law applies">
        <p>
          These terms are governed by the laws of the State of Texas, United States. Disputes are handled by the courts
          of Texas.
        </p>
      </LegalSection>

      <LegalSection title="13. Changes to these terms">
        <p>
          If we change these terms, we will update this page and the effective date at the top. If you keep using the
          app after a change, you accept the new terms.
        </p>
      </LegalSection>

      <LegalSection title="14. Contact">
        <p>{LEGAL_COMPANY}: <LegalEmail /></p>
      </LegalSection>

    </LegalPage>
  );
}

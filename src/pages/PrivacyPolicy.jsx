import React from "react";
import { Link } from "react-router-dom";
import LegalPage, { LegalSection, LegalList, LegalEmail, LEGAL_COMPANY, LEGAL_LINK_CLASS } from "@/components/shared/LegalPage";

export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy">

      <LegalSection title="1. Who we are">
        <p>
          FitAbility is made by {LEGAL_COMPANY} (“we”, “us”). FitAbility is a fitness app that builds workouts for
          people with disabilities, long-term pain, injuries and limited mobility.
        </p>
        <p>Questions about this policy or your information: <LegalEmail /></p>
      </LegalSection>

      <LegalSection title="2. What we collect">
        <LegalList>
          <li>
            <strong>Your account.</strong> In the Android app you can start without creating an account. The app then
            makes an account for your phone, named with a made-up address that is not a real email address, and keeps a
            key on your phone that opens it. We do not collect your email address unless you create an account. If you
            uninstall the app or change phones before creating an account, that progress cannot be opened again.
            If you create an account, we collect your email address. If you sign in with
            Google, Google also gives us your name and email address. When you sign in with Google in the Android
            app, a locked copy of your sign-in that only your phone can open waits on our servers for a short time,
            until the app collects it. Your password is stored by the sign-in system of
            Base44, the service that hosts the app.
          </li>
          <li>
            <strong>Your profile and the health details you enter.</strong> The name you want to be called, your age or
            date of birth, sex, height, weight, goals, how active you are, your disabilities and health conditions, your
            body limitations, where you have pain and how strong it is, what you can and cannot do, health risks and any
            notes you add, whether you are a veteran and the details you choose to give, the equipment you have, and
            your display settings.
          </li>
          <li>
            <strong>Your workouts.</strong> The workouts made for you, which exercises you finished, and the star ratings
            and comments you give.
          </li>
          <li>
            <strong>Your check-ins and logs.</strong> Your pain, mood and energy check-ins, and your progress logs and
            notes.
          </li>
          <li>
            <strong>Coach chat.</strong> The messages you send to the coach, and a short summary of your preferences
            that the coach keeps so later workouts fit you.
          </li>
          <li>
            <strong>Your voice, if you choose to speak to the app.</strong> Your voice recording is sent away to be
            turned into text (see section 4). The app does not save the recording. The text of what you said may be
            saved, for example as an answer to a setup question or as workout feedback.
          </li>
          <li>
            <strong>Notifications.</strong> If you allow notifications, a push token for your device.
          </li>
          <li>
            <strong>Advertising.</strong> In the Android app, Google AdMob collects your device’s advertising ID and
            other device information to show ads.
          </li>
          <li>
            <strong>Technical information.</strong> Your time zone, the last time you opened the app, and the technical
            information any app host receives, such as your IP address and the type of device or browser you use.
          </li>
          <li>
            <strong>Feedback.</strong> What you write in the feedback form. It is saved and linked to your account.
          </li>
          <li>
            <strong>How often you use the AI features.</strong> A daily count for each AI feature (for example workouts
            built, coach messages, read-aloud). It is used to apply the daily limits.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="3. Why we use it">
        <LegalList>
          <li>To build workouts that fit your body, your goals and how you feel today, and to leave out exercises that do not fit your conditions.</li>
          <li>To show your progress.</li>
          <li>To let the coach answer you and remember your preferences.</li>
          <li>To read instructions aloud and to understand what you say, if you use the voice features.</li>
          <li>To send notifications, if you allowed them.</li>
          <li>To show ads in the Android app. Ads pay for the app.</li>
          <li>To read and answer your feedback, and to keep the app working.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="4. Who receives your information">
        <p>We use other companies to run the app. They receive the information described here.</p>
        <LegalList>
          <li>
            <strong>Base44</strong> hosts the app, the accounts and the database. Everything saved to your account is
            stored with Base44.
          </li>
          <li>
            <strong>OpenAI</strong> provides the artificial intelligence (AI).
            <LegalList>
              <li>
                To build a workout, the app sends OpenAI the details in your profile, including the health details you
                typed into the app: the name you want to be called, your age, sex, height, weight, how active you are,
                your conditions, limitations, pain areas, abilities, health risks and notes, veteran details, goals,
                today’s check-in, and what the coach remembers about you. This information is not made anonymous.
              </li>
              <li>
                During setup, what you type or say about your pain, injuries and health conditions is sent to OpenAI
                to sort it into your profile.
              </li>
              <li>When you chat with the coach, your messages and your profile are sent to OpenAI to write the reply.</li>
              <li>
                When you speak to the app, your voice recording is sent to OpenAI to be turned into text. If you speak
                your feedback after a workout, that text is also sent to OpenAI to work out a star rating.
              </li>
              <li>When the app reads aloud, the text is sent to OpenAI to make the audio.</li>
              <li>Exercise names and descriptions are sent to OpenAI to make exercise pictures.</li>
            </LegalList>
            OpenAI handles this information under its own terms and privacy policy.
          </li>
          <li>
            <strong>Supabase</strong> stores two kinds of files for us: the audio made for reading aloud, and the
            exercise pictures. These files are not labeled with your name or your account.
          </li>
          <li>
            <strong>OneSignal</strong> delivers notifications. It receives your device’s push token, your account email
            address (used as your ID), and the text of each notification. That text can include the name you want to be
            called.
          </li>
          <li>
            <strong>Google AdMob</strong> shows ads in the Android app. It receives your device’s advertising ID and
            other device information. The app does not send your profile or your health details to AdMob.
          </li>
          <li>
            <strong>Google</strong>, if you choose to sign in with Google.
          </li>
          <li>
            <strong>Email to the developer.</strong> A copy of your feedback is sent to the developer by email through
            Base44, marked with your account ID. If you ask the coach for something the app cannot do, or tell the coach
            what you think of the app, the coach passes that on to the developer in the same way and tells you that it
            did.
          </li>
        </LegalList>
        <p>We do not sell your profile or your health details.</p>
        <p>We may share information if a law or a court order requires it.</p>
      </LegalSection>

      <LegalSection title="5. What is kept on your device">
        <p>
          The app keeps a few things on your phone or browser: your sign-in, the key to your phone's account if you
          started without creating one, your display settings (text size, contrast,
          motion, layout, dark mode), your recent coach chat, a workout you have started but not finished, the answers you
          have given so far during setup, whether you chose to talk or tap during setup, and a count of how many times the app was opened (used to decide when to
          show an ad).
        </p>
      </LegalSection>

      <LegalSection title="6. How long we keep it">
        <p>We keep the information saved to your account until you delete it or delete your account.</p>
        <p>
          Information that was already sent to the companies in section 4 is kept by them under their own rules. Deleting
          your data in the app does not delete it from their systems.
        </p>
        <p>
          The audio files and exercise pictures stored with Supabase are not linked to your account, so deleting your
          account does not remove them.
        </p>
        <p>
          Copies of feedback that were already emailed to the developer stay in the developer’s mailbox. Email{" "}
          <LegalEmail /> if you want those removed too.
        </p>
      </LegalSection>

      <LegalSection title="7. How to delete your data or your account">
        <p>You can do both inside the app, in Settings:</p>
        <LegalList>
          <li>
            <Link to="/delete-data" className={LEGAL_LINK_CLASS}>Delete my data</Link> deletes your profile, workouts,
            check-ins and logs, and keeps your account.
          </li>
          <li>
            <Link to="/delete-account" className={LEGAL_LINK_CLASS}>Delete my account</Link> deletes your account and
            everything saved in it.
          </li>
        </LegalList>
        <p>If you cannot use the app, email <LegalEmail /> and ask us to delete your account.</p>
      </LegalSection>

      <LegalSection title="8. Your choices">
        <LegalList>
          <li>You can see and change your profile and health details in Settings.</li>
          <li>You can turn notifications off in your device’s settings.</li>
          <li>You can reset or delete your advertising ID in your Android device’s settings.</li>
          <li>The voice features are optional. You can use the app by tapping and typing, and you can turn off the microphone permission in your device’s settings.</li>
          <li>Depending on where you live, the law may give you more rights over your information. Email <LegalEmail /> to ask.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="9. Security">
        <p>
          Information travels between the app and our service providers over encrypted connections (HTTPS). No app or
          online service can promise perfect security.
        </p>
      </LegalSection>

      <LegalSection title="10. Children">
        <p>
          FitAbility is not meant for children under 13, and we do not knowingly collect information from them. If you
          believe a child has given us information, email <LegalEmail />.
        </p>
      </LegalSection>

      <LegalSection title="11. Changes to this policy">
        <p>If we change this policy, we will update this page and the effective date at the top.</p>
      </LegalSection>

      <LegalSection title="12. Contact">
        <p>{LEGAL_COMPANY}: <LegalEmail /></p>
      </LegalSection>

    </LegalPage>
  );
}

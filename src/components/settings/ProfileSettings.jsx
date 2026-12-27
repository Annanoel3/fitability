import HiddenExercises from "@/components/settings/HiddenExercises";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ACTIVITY_LEVELS, shownActivity } from "@/lib/constants";
import { cleanAbilitiesForSet, computeFitnessMode, isNonAmbulatory } from "@/components/onboarding/onboardingData";
import DetectedConditions from "@/components/settings/DetectedConditions";
import SideSeverityPicker from "@/components/onboarding/SideSeverityPicker";
import { Textarea } from "@/components/ui/textarea";

const todayLocal = () => new Date().toLocaleDateString("en-CA");

// Whole years between a YYYY-MM-DD birthday and today, using the device's local date.
function ageFromBirthday(dob) {
  const [y, m, d] = String(dob).split("-").map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

const feetOf = (totalInches) => (totalInches ? String(Math.floor(totalInches / 12)) : "");
const inchesOf = (totalInches) => (totalInches ? String(Math.round(totalInches % 12)) : "");

/**
 * The "My profile" card in Settings. `onSave(changes)` saves only the fields given,
 * and answers true when the save worked.
 */
export default function ProfileSettings({ profile, onSave }) {
  const [name, setName] = useState(profile.display_name || "");
  const [dob, setDob] = useState(profile.date_of_birth || "");
  const [feet, setFeet] = useState(feetOf(profile.height_inches));
  const [inches, setInches] = useState(inchesOf(profile.height_inches));
  const [weight, setWeight] = useState(profile.weight_lbs ? String(profile.weight_lbs) : "");
  const [errors, setErrors] = useState({});
  const [activityNote, setActivityNote] = useState("");
  const [aboutMe, setAboutMe] = useState(typeof profile.about_me === "string" ? profile.about_me : "");
  const [aboutNote, setAboutNote] = useState("");
  const [sides, setSides] = useState(profile.side_severity || {});
  const [sidePlan, setSidePlan] = useState(profile.side_plan || "");
  const [sideMoves, setSideMoves] = useState(profile.side_moves || {});
  const [sideTight, setSideTight] = useState(profile.side_tight || []);
  const [stand, setStand] = useState(typeof profile.stand_to_transfer === "boolean" ? profile.stand_to_transfer : undefined);

  // Their own description goes to the workout AI with every new workout.
  const saveAboutMe = async () => {
    const trimmed = aboutMe.trim().slice(0, 6000);
    if (trimmed === String(profile.about_me || "").trim()) return;
    const ok = await onSave({ about_me: trimmed });
    setAboutNote(ok ? "Saved. Your next workouts will use it." : "This could not be saved. Check your internet connection and try again.");
    if (!ok) setAboutMe(typeof profile.about_me === "string" ? profile.about_me : "");
  };

  const saveSides = async (next) => {
    const before = sides;
    setSides(next);
    const ok = await onSave({ side_severity: next });
    if (!ok) setSides(before);
  };

  const saveSidePlan = async (next) => {
    const before = sidePlan;
    setSidePlan(next);
    const ok = await onSave({ side_plan: next });
    if (!ok) setSidePlan(before);
  };

  const saveSideMoves = async (next) => {
    const before = sideMoves;
    setSideMoves(next);
    const ok = await onSave({ side_moves: next });
    if (!ok) setSideMoves(before);
  };

  const saveSideTight = async (next) => {
    const before = sideTight;
    setSideTight(next);
    const ok = await onSave({ side_tight: next });
    if (!ok) setSideTight(before);
  };

  const saveStand = async (next) => {
    const before = stand;
    setStand(next);
    const ok = await onSave({ stand_to_transfer: next });
    if (!ok) setStand(before);
  };

  const setError = (field, text) => setErrors(prev => ({ ...prev, [field]: text }));

  // Changing how active you are changes more than one thing, the same way the setup questions do it:
  // the workout style follows the new choice, and answers to the "what you can do" questions that
  // belong to the other set (standing or sitting) are dropped, so they cannot shape workouts wrongly.
  const saveActivity = async (value) => {
    if (value === shownActivity(profile.activity_level)) return;
    setActivityNote("");
    const next = { ...profile, activity_level: value };
    const mode = computeFitnessMode(next);
    const wasSeated = isNonAmbulatory(profile);
    const nowSeated = isNonAmbulatory({ ...next, fitness_mode: mode });
    const changes = { activity_level: value, fitness_mode: mode };
    if (wasSeated !== nowSeated) changes.current_abilities = cleanAbilitiesForSet(profile.current_abilities, nowSeated);
    const ok = await onSave(changes);
    if (!ok) return;
    setActivityNote(
      wasSeated !== nowSeated
        ? (nowSeated
            ? "Saved. Your workouts will now be done sitting. The questions about what you can do are different for this choice, so please answer them again."
            : "Saved. Your workouts can now include standing exercises. The questions about what you can do are different for this choice, so please answer them again.")
        : ""
    );
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("name", "Your name cannot be empty. Type the name you want the app to use.");
      setName(profile.display_name || "");
      return;
    }
    setError("name", "");
    if (trimmed === (profile.display_name || "")) { setName(trimmed); return; }
    const ok = await onSave({ display_name: trimmed });
    setName(ok ? trimmed : (profile.display_name || ""));
  };

  const saveBirthday = async (value) => {
    setDob(value);
    if (value === (profile.date_of_birth || "")) { setError("dob", ""); return; }
    if (!value) {
      setError("dob", "");
      const ok = await onSave({ date_of_birth: null });
      if (!ok) setDob(profile.date_of_birth || "");
      return;
    }
    const age = ageFromBirthday(value);
    if (age === null || age < 0 || age > 120) {
      setError("dob", "That date does not look right. Choose the day you were born.");
      return;
    }
    setError("dob", "");
    // Workouts are built from `age`, so keep it in step with the birthday.
    const ok = await onSave({ date_of_birth: value, age });
    if (!ok) setDob(profile.date_of_birth || "");
  };

  const saveHeight = async () => {
    const restore = () => { setFeet(feetOf(profile.height_inches)); setInches(inchesOf(profile.height_inches)); };
    if (feet === "" && inches === "") {
      setError("height", "");
      if (!profile.height_inches) return;
      const ok = await onSave({ height_inches: null });
      if (!ok) restore();
      return;
    }
    const ft = Number(feet || 0);
    const inch = Number(inches || 0);
    if (!Number.isInteger(ft) || ft < 1 || ft > 8 || !Number.isInteger(inch) || inch < 0 || inch > 11) {
      setError("height", "Type your height as feet (1 to 8) and inches (0 to 11).");
      return;
    }
    setError("height", "");
    const total = ft * 12 + inch;
    if (total === profile.height_inches) return;
    const ok = await onSave({ height_inches: total });
    if (!ok) restore();
  };

  const saveWeight = async () => {
    const restore = () => setWeight(profile.weight_lbs ? String(profile.weight_lbs) : "");
    if (weight === "") {
      setError("weight", "");
      if (!profile.weight_lbs) return;
      const ok = await onSave({ weight_lbs: null });
      if (!ok) restore();
      return;
    }
    const lbs = Number(weight);
    if (!Number.isFinite(lbs) || lbs <= 0 || lbs > 1500) {
      setError("weight", "Type your weight in pounds as a number.");
      return;
    }
    setError("weight", "");
    if (lbs === profile.weight_lbs) return;
    const ok = await onSave({ weight_lbs: lbs });
    if (!ok) restore();
  };

  const errorText = (field) => errors[field]
    ? <p id={`profile-${field}-error`} role="alert" className="text-xs text-destructive dark:text-red-300 font-medium mt-1">{errors[field]}</p>
    : null;

  return (
    <section aria-labelledby="profile-heading" className="bg-card rounded-2xl border border-border p-6 space-y-4">
      <div className="flex items-center gap-3">
        <User className="w-5 h-5 text-primary" aria-hidden="true" />
        <h2 id="profile-heading" className="font-heading font-semibold text-foreground">My profile</h2>
      </div>
      <p className="text-xs text-muted-foreground">Each change is saved when you leave the box or pick an option.</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <Label htmlFor="profile-name" className="text-sm">Name</Label>
          <Input
            id="profile-name"
            value={name}
            onChange={e => setName(e.target.value)}
            onBlur={saveName}
            autoComplete="given-name"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "profile-name-error" : undefined}
            className="mt-1 h-11"
          />
          {errorText("name")}
        </div>

        <div>
          <Label htmlFor="profile-dob" className="text-sm">Date of birth</Label>
          <Input
            id="profile-dob"
            type="date"
            max={todayLocal()}
            value={dob}
            onChange={e => saveBirthday(e.target.value)}
            aria-invalid={!!errors.dob}
            aria-describedby={errors.dob ? "profile-dob-error" : "profile-dob-note"}
            className="mt-1 h-11"
          />
          <p id="profile-dob-note" className="text-xs text-muted-foreground mt-1">
            {profile.age ? `Your workouts are built for age ${profile.age}.` : "Used to work out your age for your workouts."}
          </p>
          {errorText("dob")}
        </div>

        <div>
          <Label htmlFor="profile-sex" className="text-sm">Sex</Label>
          <Select value={profile.sex || ""} onValueChange={v => onSave({ sex: v })}>
            <SelectTrigger id="profile-sex" className="mt-1 h-11">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Male">Male</SelectItem>
              <SelectItem value="Female">Female</SelectItem>
              <SelectItem value="Non-binary">Non-binary</SelectItem>
              <SelectItem value="Prefer not to say">Prefer not to say</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium text-foreground">Height</legend>
          <div className="grid grid-cols-2 gap-4 mt-1">
            <div>
              <Label htmlFor="profile-height-ft" className="text-xs text-muted-foreground">Feet</Label>
              <Input
                id="profile-height-ft"
                type="number"
                inputMode="numeric"
                min={1}
                max={8}
                value={feet}
                onChange={e => setFeet(e.target.value)}
                onBlur={saveHeight}
                aria-invalid={!!errors.height}
                aria-describedby={errors.height ? "profile-height-error" : undefined}
                className="mt-1 h-11"
              />
            </div>
            <div>
              <Label htmlFor="profile-height-in" className="text-xs text-muted-foreground">Inches</Label>
              <Input
                id="profile-height-in"
                type="number"
                inputMode="numeric"
                min={0}
                max={11}
                value={inches}
                onChange={e => setInches(e.target.value)}
                onBlur={saveHeight}
                aria-invalid={!!errors.height}
                aria-describedby={errors.height ? "profile-height-error" : undefined}
                className="mt-1 h-11"
              />
            </div>
          </div>
          {errorText("height")}
        </fieldset>

        <div>
          <Label htmlFor="profile-weight" className="text-sm">Weight in pounds</Label>
          <Input
            id="profile-weight"
            type="number"
            inputMode="decimal"
            min={1}
            value={weight}
            onChange={e => setWeight(e.target.value)}
            onBlur={saveWeight}
            aria-invalid={!!errors.weight}
            aria-describedby={errors.weight ? "profile-weight-error" : undefined}
            className="mt-1 h-11"
          />
          {errorText("weight")}
        </div>

        <div>
          <Label htmlFor="profile-fitness-mode" className="text-sm">Workout style</Label>
          <Select value={profile.fitness_mode || "Standard"} onValueChange={v => onSave({ fitness_mode: v })}>
            <SelectTrigger id="profile-fitness-mode" className="mt-1 h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Standard">Standard</SelectItem>
              <SelectItem value="Wheelchair">Wheelchair</SelectItem>
              <SelectItem value="Chair">Chair only</SelectItem>
              <SelectItem value="Recovery">Recovery</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="profile-activity" className="text-sm">How active you are now</Label>
          <Select value={shownActivity(profile.activity_level)} onValueChange={saveActivity}>
            <SelectTrigger id="profile-activity" className="mt-1 h-11">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {ACTIVITY_LEVELS.map((level) => (
                <SelectItem key={level.value} value={level.value}>{level.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div aria-live="polite">
            {activityNote && (
              <p className="text-sm text-foreground mt-2">
                {activityNote}{" "}
                <Link to="/onboarding?edit=health" className="font-medium underline underline-offset-2">Answer the questions now</Link>
              </p>
            )}
          </div>
        </div>
      </div>

      <div>
        <Label htmlFor="profile-about-me" className="text-sm">About you, in your own words</Label>
        <p className="text-xs text-muted-foreground mt-1">
          What you want from exercise and what we should know about your body. Your workouts are built with this in mind. You can also just tell your Coach when something changes.
        </p>
        <Textarea
          id="profile-about-me"
          value={aboutMe}
          onChange={(e) => { setAboutMe(e.target.value.slice(0, 6000)); setAboutNote(""); }}
          onBlur={saveAboutMe}
          rows={5}
          className="mt-2 text-base"
        />
        <p aria-live="polite" className="text-sm text-foreground mt-1 empty:hidden">{aboutNote}</p>
      </div>

      <SideSeverityPicker value={sides} onChange={saveSides} plan={sidePlan} onPlanChange={saveSidePlan} moves={sideMoves} onMovesChange={saveSideMoves} tight={sideTight} onTightChange={saveSideTight} stand={stand} onStandChange={saveStand} profile={profile} idPrefix="settings-side" />

      <HiddenExercises />

      <DetectedConditions conditions={profile.disabilities} onSave={onSave} />

      <Button asChild variant="outline" className="min-h-[2.75rem]">
        <Link to="/onboarding?edit=all">Redo all the setup questions</Link>
      </Button>
    </section>
  );
}

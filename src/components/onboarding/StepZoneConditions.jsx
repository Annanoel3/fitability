import React, { useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Check } from "lucide-react";
import { zoneLabel } from "@/components/onboarding/onboardingData";
import SpeakButton from "@/components/onboarding/SpeakButton";
import SideSeverityPicker from "@/components/onboarding/SideSeverityPicker";

const ZONE_ICONS = {
  head: "🧠", neck: "🔙",
  left_shoulder: "💪", right_shoulder: "💪",
  chest: "❤️", upper_back: "🔙", abdomen: "🫁", lower_back: "🔙",
  left_arm: "💪", right_arm: "💪",
  left_forearm: "💪", right_forearm: "💪",
  left_wrist: "🤚", right_wrist: "🤚",
  left_hip: "🦴", right_hip: "🦴",
  left_thigh: "🦵", right_thigh: "🦵",
  left_knee: "🦵", right_knee: "🦵",
  left_calf: "🦵", right_calf: "🦵",
  left_foot: "🦶", right_foot: "🦶",
};

// Generic examples only. Nothing here describes a real person.
const PLACEHOLDERS = {
  head: "For example: neck pain, or I can't turn my head all the way.",
  neck: "For example: a stiff neck, or pain when I look up.",
  left_shoulder: "For example: a torn rotator cuff, or I can't lift my arm above my shoulder.",
  right_shoulder: "For example: I had surgery here, or my arm does not move very far.",
  chest: "For example: high blood pressure, asthma, or chest pain when I work hard.",
  upper_back: "For example: scoliosis, stiffness, or I can't twist.",
  lower_back: "For example: a herniated disc, or pain that runs down one leg.",
  abdomen: "For example: a hernia, a recent surgery, or I can't do sit-ups.",
  left_arm: "For example: weakness in this arm, or pain when I bend my elbow.",
  right_arm: "For example: an artificial arm, or a weak grip.",
  left_forearm: "For example: tendinitis, or pain when I repeat the same motion.",
  right_forearm: "For example: tennis elbow, or numbness and tingling.",
  left_wrist: "For example: carpal tunnel, or I can't put weight on this wrist.",
  right_wrist: "For example: arthritis, a weak grip, or an old break.",
  left_hip: "For example: a hip replacement, or I can't put my full weight on it.",
  right_hip: "For example: hip arthritis, or pain when I walk.",
  left_thigh: "For example: muscle weakness, or pain after an injury.",
  right_thigh: "For example: tightness, or an old break.",
  left_knee: "For example: knee surgery, I can't bend it all the way, or I can't kneel.",
  right_knee: "For example: arthritis, or a knee replacement.",
  left_calf: "For example: shin splints, a past blood clot, or a muscle tear.",
  right_calf: "For example: tightness, cramps, or swelling.",
  left_foot: "For example: heel pain, an ankle sprain, or a stiff ankle.",
  right_foot: "For example: an artificial foot, foot drop, or bunion pain.",
};

export default function StepZoneConditions({ data, onChange }) {
  const markedZones = data.marked_zones || [];
  const descriptions = data.zone_descriptions || {};
  // Always merge into the newest text, so words spoken while typing never overwrite what was typed.
  const latestRef = useRef(descriptions);
  latestRef.current = descriptions;
  // The notes box shows when notes already exist (voice onboarding and older profiles create them).
  const [showNotes] = useState(() => !!(descriptions._extra || "").trim());

  const setText = (zoneId, value) => {
    onChange({ zone_descriptions: { ...latestRef.current, [zoneId]: value } });
  };

  const addSpoken = (zoneId, transcript) => {
    const current = (latestRef.current[zoneId] || "").trim();
    setText(zoneId, current ? `${current} ${transcript}` : transcript);
  };

  const renderBox = (zoneId, label, icon, placeholder) => {
    const value = descriptions[zoneId] || "";
    const boxId = `zone-text-${zoneId}`;
    return (
      <div key={zoneId} className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 bg-secondary/40 border-b border-border">
          <span className="text-lg" aria-hidden="true">{icon}</span>
          <label htmlFor={boxId} className="font-semibold text-sm text-foreground">{label}</label>
          {value.trim() && (
            <span className="ml-auto inline-flex items-center gap-1 bg-primary/20 text-primary text-xs px-2 py-0.5 rounded-full font-medium">
              <Check className="w-3 h-3" aria-hidden="true" /> Described
            </span>
          )}
        </div>
        <div className="p-4">
          <Textarea
            id={boxId}
            value={value}
            onChange={(e) => setText(zoneId, e.target.value)}
            placeholder={placeholder}
            className="resize-none text-sm min-h-[5rem] bg-background"
            rows={3}
          />
          <SpeakButton about={label} onText={(transcript) => addSpoken(zoneId, transcript)} />
        </div>
      </div>
    );
  };

  const notesBox = showNotes
    ? renderBox("_extra", "Additional notes", "📝", "Anything else about your body or health that we should know.")
    : null;

  const sidePicker = (
    <SideSeverityPicker value={data.side_severity} onChange={(next) => onChange({ side_severity: next })} plan={data.side_plan} onPlanChange={(next) => onChange({ side_plan: next })} moves={data.side_moves} onMovesChange={(next) => onChange({ side_moves: next })} tight={data.side_tight} onTightChange={(next) => onChange({ side_tight: next })} stand={data.stand_to_transfer} onStandChange={(next) => onChange({ stand_to_transfer: next })} profile={data} idPrefix="onb-side" />
  );

  if (markedZones.length === 0) {
    return (
      <div className="space-y-5">
        <div className="text-center py-10 space-y-2">
          <p className="text-2xl" aria-hidden="true">✅</p>
          <h2 className="text-xl font-heading font-bold">No areas marked</h2>
          <p className="text-muted-foreground text-sm">
            Tap Continue to go on. To mark an area, tap Back.
          </p>
        </div>
        {notesBox}
        {sidePicker}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h2 className="text-2xl font-heading font-bold text-foreground">Tell us about each area</h2>
        <p className="text-primary font-medium mt-3 text-base">
          Write what each area can do, and anything to work around, like a condition, an injury or pain. This is how your workouts are fitted to you.
        </p>
      </div>

      <div className="space-y-4">
        {markedZones.map((zoneId) =>
          renderBox(
            zoneId,
            zoneLabel(zoneId),
            ZONE_ICONS[zoneId] || "📍",
            PLACEHOLDERS[zoneId] || "Describe what is wrong with this area."
          )
        )}
        {notesBox}
        {sidePicker}
      </div>

      <p className="text-xs text-muted-foreground text-center">
        You can leave a box empty. Even a few words help.
      </p>
    </div>
  );
}

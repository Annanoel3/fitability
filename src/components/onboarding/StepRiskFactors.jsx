import React, { useRef } from "react";
import { Textarea } from "@/components/ui/textarea";
import { RISK_FACTORS } from "@/lib/constants";
import { Check, AlertTriangle, Stethoscope } from "lucide-react";
import SpeakButton from "@/components/onboarding/SpeakButton";

const SEVERITY_OPTIONS = [
  "A little — I manage it well",
  "Moderately — it limits some activity",
  "A lot — it limits me significantly",
];

export const CLEARANCE_QUESTION =
  "Has a doctor told you not to exercise, or do you get chest pain, fainting or severe breathlessness with activity?";
export const CLEARANCE_MESSAGE =
  "Please talk to your doctor before you start exercising. The app will remind you.";

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export default function StepRiskFactors({ data, onChange }) {
  const selected = data.risk_factors || [];
  const details = data.risk_factor_details && typeof data.risk_factor_details === "object" ? data.risk_factor_details : {};
  const noRiskFactors = data.no_risk_factors || false;
  const clearance = data.needs_clearance;
  // Always add spoken words to the newest text, so they never overwrite what was typed meanwhile.
  const otherRef = useRef("");
  otherRef.current = data.risk_factor_other || "";

  const toggle = (item) => {
    const isSel = selected.includes(item);
    const next = isSel ? selected.filter((r) => r !== item) : [...selected, item];
    const nextDetails = { ...details };
    if (isSel) {
      delete nextDetails[item];
    } else if (!nextDetails[item]) {
      nextDetails[item] = { severity: "", note: "" };
    }
    onChange({ risk_factors: next, risk_factor_details: nextDetails, no_risk_factors: false });
  };

  const toggleNoRiskFactors = () => {
    onChange({ risk_factors: [], risk_factor_details: {}, no_risk_factors: !noRiskFactors });
  };

  const setDetail = (item, field, value) => {
    onChange({
      risk_factor_details: {
        ...details,
        [item]: { ...(details[item] || { severity: "", note: "" }), [field]: value },
      },
    });
  };

  const addSpoken = (transcript) => {
    const current = otherRef.current.trim();
    onChange({ risk_factor_other: current ? `${current} ${transcript}` : transcript, no_risk_factors: false });
  };

  return (
    <div className="space-y-6">
      <div className="text-center mb-6">
        <h2 className="text-2xl font-heading font-bold text-foreground">Confirm Your Risk Factors</h2>
        <p className="text-muted-foreground mt-2">
          First answer the doctor question. Then check the list: anything we picked up from what you told us is already ticked. Tick any we missed and untick any that do not apply.
        </p>
      </div>

      {/* Doctor question — saved on the profile as needs_clearance */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-start gap-3">
          <Stethoscope className="w-5 h-5 text-primary mt-0.5 flex-shrink-0" aria-hidden="true" />
          <p id="clearance-question" className="text-sm font-semibold text-foreground">{CLEARANCE_QUESTION}</p>
        </div>
        <div role="radiogroup" aria-labelledby="clearance-question" className="grid grid-cols-2 gap-2">
          {[{ label: "Yes", value: true }, { label: "No", value: false }].map((option) => {
            const active = clearance === option.value;
            return (
              <button
                key={option.label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange({ needs_clearance: option.value })}
                className={`min-h-11 p-3 rounded-xl border-2 font-medium text-sm flex items-center justify-center gap-2 transition-all ${
                  active ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-foreground hover:border-primary/30"
                }`}
              >
                {active && <Check className="w-4 h-4 text-primary" aria-hidden="true" />}
                {option.label}
              </button>
            );
          })}
        </div>
        <div role="status" aria-live="polite">
          {clearance === true && (
            <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg p-3 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
              <span>{CLEARANCE_MESSAGE}</span>
            </p>
          )}
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
        <p className="text-sm text-amber-800">
          This keeps you safe. We only leave out the moves that could be risky for you. Everything else still fits what you can do, and you can ask your Coach to adjust anytime.
        </p>
      </div>

      <button
        type="button"
        aria-pressed={noRiskFactors}
        onClick={toggleNoRiskFactors}
        className={`w-full min-h-11 rounded-xl border transition-all p-4 text-left font-medium text-sm flex items-center gap-2 ${
          noRiskFactors
            ? "border-primary bg-primary/10 text-foreground"
            : "border-border bg-card hover:border-primary/30 text-foreground"
        }`}
      >
        <span
          aria-hidden="true"
          className={"w-5 h-5 rounded flex items-center justify-center flex-shrink-0 " + (noRiskFactors ? "bg-primary text-primary-foreground" : "border border-muted-foreground/30")}
        >
          {noRiskFactors && <Check className="w-3 h-3" />}
        </span>
        None of these apply
      </button>

      <div className="space-y-3">
        {RISK_FACTORS.map((item) => {
          const active = selected.includes(item);
          const detail = details[item] || { severity: "", note: "" };
          const key = slug(item);
          return (
            <div key={item} className={"rounded-xl border transition-all " + (active ? "border-amber-400 bg-amber-50" : "border-border bg-card hover:border-primary/30")}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => toggle(item)}
                className={"w-full min-h-11 flex items-center gap-3 p-4 text-left " + (active ? "text-amber-900" : "text-foreground")}
              >
                <span
                  aria-hidden="true"
                  className={"w-5 h-5 rounded flex items-center justify-center flex-shrink-0 " + (active ? "bg-amber-500 text-white" : "border border-muted-foreground/30")}
                >
                  {active && <Check className="w-3 h-3" />}
                </span>
                <span className="font-medium text-sm">{item}</span>
              </button>

              {active && (
                <div className="px-4 pb-4 pl-12 space-y-2">
                  <label htmlFor={`risk-severity-${key}`} className="sr-only">How much does {item} affect you?</label>
                  <select
                    id={`risk-severity-${key}`}
                    value={detail.severity}
                    onChange={(e) => setDetail(item, "severity", e.target.value)}
                    className="w-full min-h-11 rounded-lg border border-amber-300 bg-white text-sm text-amber-900 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    <option value="">How much does this affect you?</option>
                    {SEVERITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                  <label htmlFor={`risk-note-${key}`} className="sr-only">Anything we should know about {item}? You can leave this empty.</label>
                  <input
                    id={`risk-note-${key}`}
                    type="text"
                    value={detail.note}
                    onChange={(e) => setDetail(item, "note", e.target.value)}
                    placeholder="Anything we should know? For example: it is under control with medicine."
                    className="w-full min-h-11 rounded-lg border border-amber-300 bg-white text-sm text-amber-900 px-3 py-2 placeholder:text-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 bg-secondary/40 border-b border-border">
          <span className="text-lg" aria-hidden="true">💬</span>
          <label htmlFor="risk-other" className="font-semibold text-sm text-foreground">Anything else we should know?</label>
        </div>
        <div className="p-4">
          <Textarea
            id="risk-other"
            value={data.risk_factor_other || ""}
            onChange={(e) => onChange({ risk_factor_other: e.target.value, no_risk_factors: false })}
            placeholder="For example: I get dizzy when I stand up fast, or I use a cane."
            className="resize-none text-sm min-h-[5rem] bg-background"
            rows={3}
          />
          <SpeakButton about="Anything else we should know" onText={addSpoken} />
        </div>
      </div>
    </div>
  );
}

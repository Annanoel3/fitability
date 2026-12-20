import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// A whole number from a text box, or "" while the box is empty.
const wholeNumber = (text) => {
  const n = parseInt(text, 10);
  return Number.isFinite(n) && n >= 0 ? n : "";
};

export default function StepBasicInfo({ data, onChange }) {
  return (
    <div className="space-y-6">
      <div className="text-center mb-8">
        <h2 className="text-2xl font-heading font-bold text-foreground">Let's get to know you</h2>
        <p className="text-muted-foreground mt-2">This helps us build a safe plan that fits you. Only your name and age are needed.</p>
      </div>

      <div className="space-y-4">
        <div>
          <Label htmlFor="onb-name" className="text-base font-medium">What should we call you?</Label>
          <Input
            id="onb-name"
            value={data.display_name || ""}
            onChange={(e) => onChange({ display_name: e.target.value })}
            placeholder="Your name"
            autoComplete="given-name"
            className="mt-2 h-12 text-lg"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="onb-age" className="text-base font-medium">Age</Label>
            <Input
              id="onb-age"
              type="number"
              inputMode="numeric"
              min="1"
              value={data.age || ""}
              onChange={(e) => onChange({ age: wholeNumber(e.target.value) })}
              placeholder="Age"
              className="mt-2 h-12 text-lg"
            />
          </div>
          <div>
            <Label id="onb-sex-label" className="text-base font-medium">Sex</Label>
            <Select value={data.sex || ""} onValueChange={(v) => onChange({ sex: v })}>
              <SelectTrigger aria-labelledby="onb-sex-label" className="mt-2 h-12 text-lg">
                <SelectValue placeholder="Select" />
              </SelectTrigger>
              <SelectContent>
                {["Male", "Female", "Non-binary", "Prefer not to say"].map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div role="group" aria-labelledby="onb-height-label">
            <Label id="onb-height-label" className="text-base font-medium">Height</Label>
            <div className="flex gap-2 mt-2">
              <Input
                type="number"
                inputMode="numeric"
                min="0"
                aria-label="Height, feet"
                value={data.height_ft || ""}
                onChange={(e) => onChange({ height_ft: wholeNumber(e.target.value) })}
                placeholder="Feet"
                className="h-12 text-lg"
              />
              <Input
                type="number"
                inputMode="numeric"
                min="0"
                max="11"
                aria-label="Height, inches"
                value={data.height_in || ""}
                onChange={(e) => onChange({ height_in: wholeNumber(e.target.value) })}
                placeholder="Inches"
                className="h-12 text-lg"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="onb-weight" className="text-base font-medium">Weight (lbs)</Label>
            <Input
              id="onb-weight"
              type="number"
              inputMode="numeric"
              min="0"
              value={data.weight_lbs || ""}
              onChange={(e) => onChange({ weight_lbs: wholeNumber(e.target.value) })}
              placeholder="Weight"
              className="mt-2 h-12 text-lg"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

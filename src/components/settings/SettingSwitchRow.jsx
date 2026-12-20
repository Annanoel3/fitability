import React from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/**
 * One on/off setting: a real <label> tied to the switch, a one-line description,
 * and the words "On" / "Off" so the state is not shown by colour alone.
 */
export default function SettingSwitchRow({ id, label, description, checked, onCheckedChange, disabled = false }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 min-h-[2.75rem]">
      <div className="min-w-0">
        <Label htmlFor={id} className="font-medium text-sm text-foreground cursor-pointer">{label}</Label>
        <p id={`${id}-desc`} className="text-xs text-muted-foreground mt-1">{description}</p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <span aria-hidden="true" className="text-xs font-medium text-muted-foreground w-6 text-right">
          {checked ? "On" : "Off"}
        </span>
        <Switch
          id={id}
          aria-describedby={`${id}-desc`}
          checked={!!checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          className="relative after:absolute after:-inset-3 after:content-['']"
        />
      </div>
    </div>
  );
}

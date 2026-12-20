import React from "react";
import { ImageIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The picture area for one exercise.
 * A picture that already exists is shown. If there is none, a "Show a picture"
 * button makes one picture for this exercise only, when it is tapped.
 * Nothing is made without a tap.
 */
export default function ExercisePicture({ name, picture, onShow, onBroken }) {
  const status = picture ? picture.status : "none";

  if (status === "ready" && picture.url) {
    return (
      <img
        src={picture.url}
        alt={`Picture showing how to do ${name}`}
        className="mx-auto max-h-72 w-full rounded-xl bg-muted object-contain"
        onError={onBroken}
      />
    );
  }

  if (status === "checking") {
    return (
      <p className="flex min-h-11 items-center gap-2 text-base text-muted-foreground" role="status">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        Looking for a picture of {name}.
      </p>
    );
  }

  if (status === "generating") {
    return (
      <p className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-border p-3 text-base text-foreground" role="status">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
        Making a picture of {name}. This can take up to a minute.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {status === "error" && picture.error ? (
        <p role="alert" className="text-base font-medium text-destructive">{picture.error}</p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="min-h-12 h-auto w-full whitespace-normal py-3 text-base"
        aria-label={`Show a picture of ${name}`}
        onClick={onShow}
      >
        <ImageIcon className="h-5 w-5" aria-hidden="true" />
        Show a picture
      </Button>
    </div>
  );
}

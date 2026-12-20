import React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";

/**
 * A plain pop-up that works with screen readers and switch control:
 * it has a title and a description, keeps focus inside while open, closes
 * with the Escape or Back key, and gives focus back when it closes.
 * Put large buttons inside as children.
 */
export default function SimpleDialog({ open, onClose, title, description, children }) {
  return (
    <DialogPrimitive.Root open={!!open} onOpenChange={(next) => { if (!next && onClose) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[120] bg-black/60" />
        <DialogPrimitive.Content
          className="fixed left-1/2 top-1/2 z-[121] w-[calc(100%-2rem)] max-w-md max-h-[calc(100vh-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl focus:outline-none"
        >
          <DialogPrimitive.Title className="font-heading text-xl font-bold text-foreground">
            {title}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-2 text-base leading-relaxed text-muted-foreground">
            {description}
          </DialogPrimitive.Description>
          <div className="mt-5">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

"use client"

import * as React from "react"
import * as ProgressPrimitive from "@radix-ui/react-progress"

import { cn } from "@/lib/utils"

// `value` is 0 to 100. It is passed on to the bar itself so screen readers get the
// numbers (aria-valuenow, aria-valuemin and aria-valuemax), not only the drawing.
const Progress = React.forwardRef(({ className, value, ...props }, ref) => {
  const amount = Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={amount}
      max={100}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={amount}
      aria-valuetext={`${amount} percent`}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-primary/20",
        className
      )}
      {...props}>
      <ProgressPrimitive.Indicator
        className="h-full w-full flex-1 bg-primary transition-all"
        style={{ transform: `translateX(-${100 - amount}%)` }} />
    </ProgressPrimitive.Root>
  )
})
Progress.displayName = ProgressPrimitive.Root.displayName

export { Progress }

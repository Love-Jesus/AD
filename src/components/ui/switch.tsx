import * as React from "react"
import * as SwitchPrimitives from "@radix-ui/react-switch"

import { cn } from "@/lib/utils"

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "inline-flex h-[24px] w-[46px] flex-shrink-0 items-center rounded-full border p-0 transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/30 focus-visible:ring-offset-2",
      "disabled:cursor-not-allowed disabled:opacity-50",
      "border-slate-300 bg-slate-100 data-[state=checked]:border-neutral-950 data-[state=checked]:bg-neutral-950",
      "dark:border-white/20 dark:bg-white/10 dark:data-[state=checked]:border-white/80 dark:data-[state=checked]:bg-white",
      className
    )}
    style={{
      padding: 0,
      position: 'relative',
      boxSizing: 'border-box'
    }}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none block h-[20px] w-[20px] rounded-full shadow-sm ring-1 ring-black/5",
        "transform transition-transform duration-200",
        "data-[state=checked]:bg-neutral-300 data-[state=unchecked]:bg-white data-[state=checked]:translate-x-[22px] data-[state=unchecked]:translate-x-0",
        "dark:data-[state=checked]:bg-neutral-700 dark:data-[state=unchecked]:bg-slate-200"
      )}
      style={{
        position: 'absolute',
        left: 0,
        boxSizing: 'border-box',
        margin: '0 2px'
      }}
    />
  </SwitchPrimitives.Root>
))
Switch.displayName = SwitchPrimitives.Root.displayName

export { Switch }

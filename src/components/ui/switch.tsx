import * as React from "react"
import * as SwitchPrimitives from "@radix-ui/react-switch"

import { cn } from "@/lib/utils"

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "inline-flex h-[24px] w-[46px] flex-shrink-0 items-center rounded-full border border-white/15 p-0 transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/40 focus-visible:ring-offset-2",
      "disabled:cursor-not-allowed disabled:opacity-50",
      "bg-white/10 data-[state=checked]:bg-cyan-400/70",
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
        "pointer-events-none block h-[20px] w-[20px] rounded-full shadow-lg",
        "transform transition-transform duration-200",
        "data-[state=checked]:bg-white data-[state=unchecked]:bg-slate-200 data-[state=checked]:translate-x-[22px] data-[state=unchecked]:translate-x-0"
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

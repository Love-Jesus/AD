import * as React from "react"
import { CheckIcon } from "lucide-react"
import { cn } from "@/lib/utils"

interface CheckboxProps {
  checked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

export function Checkbox({
  checked = false,
  onCheckedChange,
  disabled = false,
  className,
  "aria-label": ariaLabel,
  ...props
}: CheckboxProps & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      tabIndex={disabled ? undefined : 0}
      className={cn(
        "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border border-neutral-300 bg-neutral-50 text-neutral-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/30 focus-visible:ring-offset-2 disabled:cursor-not-allowed dark:border-white/20 dark:bg-white/10 dark:text-white/75 dark:focus-visible:ring-white/20 dark:focus-visible:ring-offset-background",
        checked && "border-neutral-400 bg-neutral-100 text-neutral-700 dark:border-white/35 dark:bg-white/15 dark:text-white/85",
        disabled && !checked && "opacity-50",
        className
      )}
      onClick={() => {
        if (!disabled && onCheckedChange) {
          onCheckedChange(!checked);
        }
      }}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ") && onCheckedChange) {
          e.preventDefault();
          onCheckedChange(!checked);
        }
      }}
      {...props}
    >
      {checked && (
        <CheckIcon className="h-3.5 w-3.5" />
      )}
    </div>
  )
}

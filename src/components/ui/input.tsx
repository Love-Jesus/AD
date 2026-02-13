import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const inputVariants = cva(
  "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input flex h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm transition-all duration-200",
  {
    variants: {
      variant: {
        default: 
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] focus:translate-y-[-1px]",
        flat: 
          "border-0 bg-muted focus-visible:ring-ring/50 focus-visible:ring-[3px] focus:translate-y-[-1px]",
        glass: 
          "border-0 glassmorphic focus-visible:ring-ring/50 focus-visible:ring-[3px] focus:translate-y-[-1px]",
        neumo: 
          "border-0 shadow-neumo focus-visible:ring-ring/50 focus-visible:ring-[3px] focus:scale-[1.01]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size">,
  VariantProps<typeof inputVariants> {
    icon?: React.ReactNode
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, variant, icon, ...props }, ref) => {
    return (
      <div className="relative">
        {icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
            {icon}
          </div>
        )}
        <input
          type={type}
          data-slot="input"
          className={cn(
            inputVariants({ variant }),
            icon && "pl-10",
            "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
            className
          )}
          ref={ref}
          {...props}
        />
      </div>
    )
  }
)

Input.displayName = "Input"

export { Input, inputVariants, type InputProps }

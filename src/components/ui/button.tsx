import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { Spinner } from "./spinner"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive relative overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-br from-slate-950 via-sky-700 to-cyan-500 text-white shadow-[0_14px_30px_-18px_rgba(14,116,144,0.7)] ring-1 ring-white/10",
        destructive:
          "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/80",
        outline:
          "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/30",
        dashboardOutline:
          "border border-white/20 bg-white/5 text-white hover:bg-white/10 hover:border-white/30 transition-all duration-300",
        secondary:
          "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/30",
        link: 
          "text-primary underline-offset-4 hover:underline",
        gradient: 
          "bg-gradient-to-r from-primary to-accent text-primary-foreground shadow-sm hover:shadow-md",
        neumo: 
          "bg-background text-foreground shadow-neumo",
        glass: 
          "glassmorphic text-foreground hover:shadow-md",
        iconButton:
          "h-9 w-9 rounded-full p-1 text-gray-400 hover:text-gray-200 transition-colors duration-200",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> {
    asChild?: boolean
    isLoading?: boolean
    ripple?: boolean
}

function Button({
  className,
  variant,
  size,
  asChild = false,
  isLoading = false,
  ripple = false,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(
        buttonVariants({ variant, size }),
        isLoading && "text-transparent pointer-events-none",
        ripple && "ripple-effect",
        className
      )}
      disabled={isLoading || props.disabled}
      {...props}
    >
      {children}
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Spinner 
            size="sm" 
            variant={
              variant === "default" || variant === "gradient" ? "primary" : 
              variant === "secondary" ? "secondary" : 
              variant === "destructive" ? "accent" : "primary"
            } 
          />
        </div>
      )}
    </Comp>
  )
}

export { Button }

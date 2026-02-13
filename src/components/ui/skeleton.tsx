import * as React from "react"
import { cn } from "@/lib/utils"

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "avatar" | "text" | "button" | "card"
}

function Skeleton({ className, variant, ...props }: SkeletonProps) {
  const variantClasses = {
    default: "",
    avatar: "rounded-full",
    text: "h-4 w-3/4",
    button: "h-9 w-24 rounded-md",
    card: "h-40 w-full rounded-xl",
  }

  return (
    <div
      data-slot="skeleton"
      className={cn(
        "bg-skeleton-base relative overflow-hidden rounded-md",
        variant && variantClasses[variant],
        className
      )}
      {...props}
    >
      <div className="skeleton-shimmer absolute inset-0 -translate-x-full" />
    </div>
  )
}

export { Skeleton, type SkeletonProps }

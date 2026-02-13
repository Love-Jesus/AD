import * as React from "react"
import { cn } from "@/lib/utils"

interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string
  description?: string
  icon?: React.ReactNode
  action?: React.ReactNode
}

function EmptyState({ 
  className, 
  title = "No data available", 
  description,
  icon,
  action,
  children,
  ...props 
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center p-8 text-center",
        className
      )}
      {...props}
    >
      {icon ? (
        <div className="mb-4 text-muted-foreground">{icon}</div>
      ) : (
        <div className="abstract-shape mb-4">
          <svg width="120" height="120" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path 
              d="M60 10C32.4 10 10 32.4 10 60C10 87.6 32.4 110 60 110C87.6 110 110 87.6 110 60C110 32.4 87.6 10 60 10Z" 
              fill="url(#paint0_linear)" 
              fillOpacity="0.2"
            />
            <path 
              d="M85 35C73.954 35 65 43.954 65 55C65 66.046 73.954 75 85 75C96.046 75 105 66.046 105 55C105 43.954 96.046 35 85 35Z" 
              fill="url(#paint1_linear)" 
              fillOpacity="0.2"
            />
            <path 
              d="M35 45C23.954 45 15 53.954 15 65C15 76.046 23.954 85 35 85C46.046 85 55 76.046 55 65C55 53.954 46.046 45 35 45Z" 
              fill="url(#paint2_linear)" 
              fillOpacity="0.2"
            />
            <defs>
              <linearGradient id="paint0_linear" x1="10" y1="10" x2="110" y2="110" gradientUnits="userSpaceOnUse">
                <stop stopColor="var(--primary)" />
                <stop offset="1" stopColor="var(--accent)" />
              </linearGradient>
              <linearGradient id="paint1_linear" x1="65" y1="35" x2="105" y2="75" gradientUnits="userSpaceOnUse">
                <stop stopColor="var(--primary)" />
                <stop offset="1" stopColor="var(--accent)" />
              </linearGradient>
              <linearGradient id="paint2_linear" x1="15" y1="45" x2="55" y2="85" gradientUnits="userSpaceOnUse">
                <stop stopColor="var(--primary)" />
                <stop offset="1" stopColor="var(--accent)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}
      <h3 className="text-lg font-medium mb-2">{title}</h3>
      {description && <p className="text-muted-foreground text-sm mb-4">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
      {children}
    </div>
  )
}

export { EmptyState }

import * as React from "react"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useSidebar } from "@/components/ui/sidebar"

interface NavTooltipProps {
  children: React.ReactNode
  content: React.ReactNode
  description?: string
  className?: string
}

export function NavTooltip({ 
  children, 
  content, 
  description, 
  className 
}: NavTooltipProps) {
  const { state, isHovered } = useSidebar();
  
  // Don't show tooltip when sidebar is expanded or when it's hovered in collapsed state
  const shouldShowTooltip = state === "collapsed" && !isHovered;
  
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent 
          side="right" 
          align="start" 
          sideOffset={16}
          className={cn(
            "bg-background border border-border/30 shadow-md p-0 text-foreground w-[240px] rounded-md",
            className
          )}
          hidden={!shouldShowTooltip}
        >
          <div className="p-3">
            <div className="font-medium text-sm">{content}</div>
            {description && (
              <p className="text-xs text-muted-foreground/80 mt-1 leading-relaxed">{description}</p>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

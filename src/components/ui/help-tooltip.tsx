import { Info } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface HelpTooltipProps {
  content: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
}

export function HelpTooltip({ 
  content, 
  side = "top", 
  align = "center" 
}: HelpTooltipProps) {
  return (
    <TooltipProvider>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <Info className="h-4 w-4 text-muted-foreground/70 ml-1 cursor-help inline-flex" />
        </TooltipTrigger>
        <TooltipContent 
          side={side} 
          align={align} 
          className="max-w-xs text-sm bg-popover p-3 shadow-md rounded-md border border-border"
        >
          {content}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

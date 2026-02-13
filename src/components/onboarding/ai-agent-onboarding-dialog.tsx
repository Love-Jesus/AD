import { Bot, BookOpen, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";

interface AIAgentOnboardingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSettings: () => void;
  onOpenKnowledgeBase: () => void;
  canAccessKnowledgeBase: boolean;
}

export function AIAgentOnboardingDialog({
  open,
  onOpenChange,
  onOpenSettings,
  onOpenKnowledgeBase,
  canAccessKnowledgeBase
}: AIAgentOnboardingDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create your AI agent</DialogTitle>
          <DialogDescription>
            We prefilled smart defaults so you can go live fast. Customize any step now or later.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-border/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Bot className="h-4 w-4" />
              Agent basics
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Set name, personality, and company context for best responses.
            </p>
            <Button size="sm" variant="secondary" className="mt-4 w-full" onClick={onOpenSettings}>
              Edit AI settings
            </Button>
          </div>

          <div className="rounded-lg border border-border/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <BookOpen className="h-4 w-4" />
              Knowledge base
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Upload docs so the AI can answer accurately and cite sources.
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-4 w-full"
              onClick={onOpenKnowledgeBase}
              disabled={!canAccessKnowledgeBase}
            >
              Add knowledge
            </Button>
            {!canAccessKnowledgeBase && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                Start your trial to unlock knowledge base.
              </p>
            )}
          </div>

          <div className="rounded-lg border border-border/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="h-4 w-4" />
              Go live
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Defaults are ready. You can refine the AI later without breaking the widget.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Skip for now
          </Button>
          <Button onClick={() => onOpenChange(false)}>
            Use defaults
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { CheckCircle2, Circle, ArrowRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useActivationChecklist } from "@/hooks/useActivationChecklist";

type ActivationChecklistProps = {
  teamId: string | null;
  onNavigate: (sectionId: string) => void;
};

export function ActivationChecklist({ teamId, onNavigate }: ActivationChecklistProps) {
  const { loading, steps, progressPercent, nextStep } = useActivationChecklist(teamId);
  const isComplete = !loading && steps.length > 0 && steps.every((step) => step.complete);

  if (isComplete) {
    return null;
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">Get set up</CardTitle>
          <Badge variant="outline">{progressPercent}% complete</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="text-sm text-muted-foreground">Loading setup progress…</div>
        ) : (
          <>
            <div className="grid gap-2">
              {steps.map((step) => (
                <div
                  key={step.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2"
                >
                  <div className="flex items-start gap-2">
                    {step.complete ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-500" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    )}
                    <div>
                      <p className={`text-sm ${step.complete ? "font-medium text-foreground" : "text-foreground/90"}`}>
                        {step.title}
                      </p>
                      <p className="text-xs text-muted-foreground">{step.description}</p>
                    </div>
                  </div>
                  {!step.complete && (
                    <Button size="sm" variant="ghost" onClick={() => onNavigate(step.targetSection)}>
                      Open
                    </Button>
                  )}
                </div>
              ))}
            </div>

            {nextStep && (
              <div className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2">
                <div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Next best step</p>
                  <p className="text-sm font-medium text-foreground">{nextStep.title}</p>
                </div>
                <Button size="sm" onClick={() => onNavigate(nextStep.targetSection)}>
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

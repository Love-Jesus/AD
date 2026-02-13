import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { getImportStatus, ImportStatus } from "@/services/storage";
import { Progress } from "@/components/ui/progress";

type ImportProgressProps = {
  importId: string;
  onComplete?: () => void;
};

export function ImportProgress({ importId, onComplete }: ImportProgressProps) {
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let intervalId: number | null = null;

    const load = async () => {
      try {
        const next = await getImportStatus(importId);
        if (!alive) return;
        setStatus(next);

        if (next.status === "completed" || next.status === "failed") {
          if (intervalId) {
            window.clearInterval(intervalId);
          }
          onComplete?.();
        }
      } catch (err) {
        if (!alive) return;
        console.error("Failed to fetch import status:", err);
        setError("Unable to fetch import progress.");
      }
    };

    void load();
    intervalId = window.setInterval(() => {
      void load();
    }, 2000);

    return () => {
      alive = false;
      if (intervalId) {
        window.clearInterval(intervalId);
      }
    };
  }, [importId, onComplete]);

  if (error) {
    return <div className="text-sm text-destructive">{error}</div>;
  }

  if (!status) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading import progress...
      </div>
    );
  }

  const percent = status.totalRecords > 0
    ? Math.min(100, Math.round((status.processedRecords / status.totalRecords) * 100))
    : 0;

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center justify-between text-sm">
        <span>Import status: {status.status}</span>
        <span>{percent}%</span>
      </div>
      <Progress value={percent} />
      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
        <span>Processed: {status.processedRecords}</span>
        <span>Success: {status.successfulRecords}</span>
        <span>Failed: {status.failedRecords}</span>
        <span>Total: {status.totalRecords}</span>
      </div>
    </div>
  );
}

import { Button } from "@/components/ui/button";

export type FilterOption = {
  key: string;
  value: string;
};

type FilterBarProps = {
  onFilterChange: (filters: FilterOption[]) => void;
  onExport?: () => void;
  onSaveList?: () => void;
  totalResults?: number;
};

export function FilterBar({ onFilterChange, onExport, onSaveList, totalResults }: FilterBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => onFilterChange([])}
      >
        Clear filters
      </Button>
      {onExport ? (
        <Button variant="outline" size="sm" onClick={onExport}>
          Export
        </Button>
      ) : null}
      {onSaveList ? (
        <Button size="sm" onClick={onSaveList}>
          Save list
        </Button>
      ) : null}
      <span className="ml-auto text-xs text-muted-foreground">
        {typeof totalResults === "number" ? `${totalResults} results` : ""}
      </span>
    </div>
  );
}

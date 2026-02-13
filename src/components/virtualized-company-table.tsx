import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Company } from "@/types/company";

type VirtualizedCompanyTableProps = {
  companies: Company[];
  onSelectCompany?: (companyId: string) => void;
  onSelectCompanies?: (companyIds: string[]) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
};

export function VirtualizedCompanyTable({
  companies,
  onSelectCompany,
  onSelectCompanies,
  onLoadMore,
  hasMore = false,
  loadingMore = false,
}: VirtualizedCompanyTableProps) {
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const selectedIds = useMemo(
    () => Object.keys(selected).filter((key) => selected[key]),
    [selected]
  );

  const toggle = (companyId: string) => {
    setSelected((prev) => {
      const next = {
        ...prev,
        [companyId]: !prev[companyId],
      };
      const ids = Object.keys(next).filter((key) => next[key]);
      onSelectCompanies?.(ids);
      return next;
    });
    onSelectCompany?.(companyId);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="w-12 p-2 text-left">Sel</th>
              <th className="p-2 text-left">Company</th>
              <th className="p-2 text-left">Org no</th>
              <th className="p-2 text-left">Location</th>
              <th className="p-2 text-left">Employees</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((company) => (
              <tr key={company.companyId} className="border-b last:border-0">
                <td className="p-2">
                  <Checkbox
                    checked={Boolean(selected[company.companyId])}
                    onCheckedChange={() => toggle(company.companyId)}
                  />
                </td>
                <td className="p-2 font-medium">{company.displayName || company.name}</td>
                <td className="p-2">{company.organisationNumber || "-"}</td>
                <td className="p-2">{company.location?.municipality || "-"}</td>
                <td className="p-2">{company.info?.numberOfEmployees || "-"}</td>
              </tr>
            ))}
            {companies.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  No companies found.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        <div className="text-xs text-muted-foreground">{selectedIds.length} selected</div>
        {hasMore ? (
          <Button variant="outline" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? "Loading..." : "Load more"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

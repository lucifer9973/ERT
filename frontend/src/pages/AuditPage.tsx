import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { fmtDateTime, SectionTitle } from "@/components/ops";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import type { AuditEntry } from "@/lib/types";

const PAGE_SIZE = 25;

function actionLabel(action: string) {
  const words = action.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export default function AuditPage() {
  const [actionFilter, setActionFilter] = useState("ALL");
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const auditQuery = useQuery({
    queryKey: ["audit", "full"],
    queryFn: () => apiGet<AuditEntry[]>("/audit?limit=500"),
    refetchInterval: 30_000,
  });

  const entries = auditQuery.data ?? [];

  const actions = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.action))).sort(),
    [entries],
  );
  const entities = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.entity_type))).sort(),
    [entries],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (actionFilter !== "ALL" && entry.action !== actionFilter) return false;
      if (entityFilter !== "ALL" && entry.entity_type !== entityFilter) return false;
      if (!term) return true;
      return (
        entry.details.toLowerCase().includes(term) ||
        entry.actor_name.toLowerCase().includes(term) ||
        entry.action.toLowerCase().includes(term) ||
        entry.entity_id.toLowerCase().includes(term)
      );
    });
  }, [entries, actionFilter, entityFilter, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageEntries = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  function exportCsv() {
    const header = ["timestamp", "actor", "role", "action", "entity_type", "entity_id", "details"];
    const lines = filtered.map((entry) =>
      [entry.timestamp, entry.actor_name, entry.actor_role, entry.action, entry.entity_type, entry.entity_id, entry.details]
        .map((value) => `"${String(value).replaceAll('"', '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ert-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} audit entries`);
  }

  function resetFilters() {
    setActionFilter("ALL");
    setEntityFilter("ALL");
    setSearch("");
    setPage(0);
  }

  return (
    <AppShell
      title="Audit & history"
      subtitle="Immutable, append-only trail of every authentication, dispatch, acknowledgement, punch and roster change."
      actions={
        <>
          <Button variant="outline" size="sm" onClick={resetFilters}>
            Reset filters
          </Button>
          <Button size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </>
      }
    >
      <Card className="mb-4 overflow-hidden bg-muted">
        <div className="grid gap-px sm:grid-cols-3">
          <div className="bg-card px-3 py-3">
            <div className="text-[11px] text-muted-foreground">Total entries</div>
            <div className="mt-1 font-mono text-xl font-medium tabular-nums text-foreground">{entries.length}</div>
          </div>
          <div className="bg-card px-3 py-3">
            <div className="text-[11px] text-muted-foreground">Filtered</div>
            <div className="mt-1 font-mono text-xl font-medium tabular-nums text-foreground">{filtered.length}</div>
          </div>
          <div className="bg-card px-3 py-3">
            <div className="text-[11px] text-muted-foreground">Latest activity</div>
            <div className="mt-1 font-mono text-[13px] font-medium tabular-nums text-muted-foreground">
              {entries[0] ? fmtDateTime(entries[0].timestamp) : "—"}
            </div>
          </div>
        </div>
      </Card>

      <Card className="border-border bg-card">
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
            <div className="relative min-w-52 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-8 pl-8 text-xs"
                placeholder="Search actor, details, action or entity id"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
              />
            </div>
            <Select
              value={actionFilter}
              onValueChange={(value) => {
                setActionFilter(value);
                setPage(0);
              }}
            >
              <SelectTrigger size="sm" className="w-48">
                <SelectValue placeholder="All actions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All actions</SelectItem>
                {actions.map((action) => (
                  <SelectItem key={action} value={action}>
                    {actionLabel(action)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={entityFilter}
              onValueChange={(value) => {
                setEntityFilter(value);
                setPage(0);
              }}
            >
              <SelectTrigger size="sm" className="w-40">
                <SelectValue placeholder="All entities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All entities</SelectItem>
                {entities.map((entity) => (
                  <SelectItem key={entity} value={entity}>
                    {entity}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-[10px] tabular-nums text-muted-foreground">
              Page {safePage + 1}/{pageCount}
            </span>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageEntries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap">
                    <div className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {fmtDateTime(entry.timestamp)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-xs text-foreground">{entry.actor_name}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {entry.actor_role.replaceAll("_", " ").toLowerCase()}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="text-[11px] text-muted-foreground">{actionLabel(entry.action)}</span>
                  </TableCell>
                  <TableCell>
                    <div className="font-mono text-[10px] text-muted-foreground">{entry.entity_type}</div>
                    <div className="max-w-28 truncate font-mono text-[9px] text-muted-foreground">{entry.entity_id}</div>
                  </TableCell>
                  <TableCell className="max-w-xl">
                    <div className="text-xs leading-relaxed text-muted-foreground">{entry.details || "—"}</div>
                  </TableCell>
                </TableRow>
              ))}
              {pageEntries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center">
                    <div className="text-sm text-muted-foreground">
                      {auditQuery.isLoading ? "Loading audit trail…" : "No audit entries match these filters."}
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2">
            <span className="text-[10px] tabular-nums text-muted-foreground">
              Showing {filtered.length === 0 ? 0 : safePage * PAGE_SIZE + 1}–
              {Math.min(filtered.length, (safePage + 1) * PAGE_SIZE)} of {filtered.length}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="xs"
                onClick={() => setPage((current) => Math.max(0, current - 1))}
                disabled={safePage === 0}
              >
                <ChevronLeft className="size-3" /> Prev
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
                disabled={safePage >= pageCount - 1}
              >
                Next <ChevronRight className="size-3" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mt-4 border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
        <SectionTitle>Audit integrity</SectionTitle>
        Audit entries are append-only. Corrections are recorded as new events rather than editing history, preserving an
        accountable timeline for every response action.
      </div>
    </AppShell>
  );
}
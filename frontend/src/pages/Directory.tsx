import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Search, Users } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import {
  fmtDateTime,
  MarkRail,
  PRESENCE_META,
  PRESENCE_ORDER,
  ReadinessChip,
  StatusBadge,
} from "@/components/ops";
import { QrIdCard } from "@/components/QrIdCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorMessage, apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Personnel, Team, TeamReadiness } from "@/lib/types";

export default function Directory() {
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("ALL");
  const [presenceFilter, setPresenceFilter] = useState("ALL");
  const [selected, setSelected] = useState<Personnel | null>(null);

  const teamsQuery = useQuery({
    queryKey: ["teams"],
    queryFn: () => apiGet<Team[]>("/teams"),
  });
  const readinessQuery = useQuery({
    queryKey: ["readiness"],
    queryFn: async (): Promise<TeamReadiness[]> => {
      const overview = await apiGet<{ readiness: TeamReadiness[] }>("/overview");
      return overview.readiness;
    },
  });
  const personnelQuery = useQuery({
    queryKey: ["personnel"],
    queryFn: () => apiGet<Personnel[]>("/personnel"),
  });

  const readiness = readinessQuery.data ?? [];
  const teams = readiness.map((entry: TeamReadiness) => entry.team);
  const personnel = personnelQuery.data ?? [];

  const teamName = (teamId: string | null) => teams.find((team) => team.id === teamId)?.name ?? "Unassigned";

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return personnel.filter((person) => {
      if (teamFilter !== "ALL" && person.team_id !== teamFilter) return false;
      if (presenceFilter !== "ALL" && person.presence !== presenceFilter) return false;
      if (!term) return true;
      return (
        person.name.toLowerCase().includes(term) ||
        person.employee_code.toLowerCase().includes(term) ||
        person.role_title.toLowerCase().includes(term) ||
        person.skills.some((skill) => skill.toLowerCase().includes(term)) ||
        teamName(person.team_id).toLowerCase().includes(term)
      );
    });
  }, [personnel, teamFilter, presenceFilter, search, teams]);

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const person of personnel) result[person.presence] = (result[person.presence] ?? 0) + 1;
    return result;
  }, [personnel]);

  function copyCode(code: string) {
    void navigator.clipboard
      .writeText(code)
      .then(() => toast.success(`${code} copied`))
      .catch(() => toast.error(apiErrorMessage(new Error("Clipboard unavailable"))));
  }

  return (
    <AppShell
      title="ERT directory"
      subtitle="Searchable roster of every emergency response team member, their readiness and digital pass."
      actions={
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Users className="size-3.5" /> {personnel.length} personnel · {teams.length} active teams
        </div>
      }
      wide
    >
      <Card className="mb-4 overflow-hidden bg-muted">
        <div className="grid grid-cols-2 gap-px sm:grid-cols-4 xl:grid-cols-8">
          {readiness.map(({ team, on_shift, ready, indicator }) => (
            <div key={team.id} className="bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] text-muted-foreground">{team.code}</span>
                <ReadinessChip indicator={indicator} />
              </div>
              <div className="mt-1.5 truncate text-xs font-medium text-foreground">{team.name}</div>
              <div className="mt-2">
                <MarkRail
                  total={team.ideal_headcount}
                  filled={on_shift}
                  missingTone={indicator === "CRITICAL" ? "signal" : "neutral"}
                  ariaLabel={`${on_shift} of ${team.ideal_headcount} on shift for ${team.name}`}
                />
              </div>
              <div className="mt-1.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                {on_shift}/{team.ideal_headcount} on shift · {ready} ready
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-8 pl-8 text-xs"
                placeholder="Search name, code, role, skill or team"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Select value={teamFilter} onValueChange={setTeamFilter}>
              <SelectTrigger size="sm" className="w-40">
                <SelectValue placeholder="All teams" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All teams</SelectItem>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={presenceFilter} onValueChange={setPresenceFilter}>
              <SelectTrigger size="sm" className="w-36">
                <SelectValue placeholder="All states" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All states</SelectItem>
                {PRESENCE_ORDER.map((presence) => (
                  <SelectItem key={presence} value={presence}>
                    {PRESENCE_META[presence].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{filtered.length} shown</span>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-border px-3 py-2">
            {PRESENCE_ORDER.map((presence) => {
              const active = presenceFilter === presence;
              return (
                <button
                  key={presence}
                  type="button"
                  onClick={() => setPresenceFilter((current) => (current === presence ? "ALL" : presence))}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] transition-colors",
                    active
                      ? "border-slate-400 bg-slate-100 text-slate-900"
                      : "border-border text-muted-foreground hover:border-slate-400 hover:text-foreground",
                  )}
                >
                  <span className={cn("size-1.5 rounded-full", PRESENCE_META[presence].dotClass)} aria-hidden />
                  {PRESENCE_META[presence].label}{" "}
                  <span className="font-mono tabular-nums text-muted-foreground">{counts[presence] ?? 0}</span>
                </button>
              );
            })}
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Team</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Skills</TableHead>
                <TableHead>Presence</TableHead>
                <TableHead>Last punch</TableHead>
                <TableHead className="text-right">Pass</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((person) => (
                <TableRow key={person.id}>
                  <TableCell>
                    <div className="text-xs font-medium text-foreground">{person.name}</div>
                    <div className="text-[10px] text-muted-foreground">{person.email || person.phone || "—"}</div>
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => copyCode(person.employee_code)}
                      className="font-mono text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                      title="Copy employee code"
                    >
                      {person.employee_code}
                    </button>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{teamName(person.team_id)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{person.role_title}</TableCell>
                  <TableCell className="max-w-44">
                    <div className="flex flex-wrap gap-1">
                      {person.skills.slice(0, 2).map((skill) => (
                        <span key={skill} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                          {skill}
                        </span>
                      ))}
                      {person.skills.length > 2 && (
                        <span className="text-[10px] text-muted-foreground">+{person.skills.length - 2}</span>
                      )}
                      {person.skills.length === 0 && <span className="text-[10px] text-muted-foreground">—</span>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge presence={person.presence} />
                  </TableCell>
                  <TableCell className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {person.last_punch_at ? fmtDateTime(person.last_punch_at) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="xs" onClick={() => setSelected(person)}>
                      <BadgeCheck className="size-3" /> QR
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center">
                    <div className="text-sm text-muted-foreground">No personnel match these filters.</div>
                    <div className="mt-1 text-xs text-muted-foreground">Clear the search or select a different team.</div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Digital ERT pass</DialogTitle>
            <DialogDescription>
              Scan this code at any ERT kiosk to punch in or out. The code is the member's employee number.
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="flex justify-center">
              <QrIdCard personnel={selected} teamName={teamName(selected.team_id)} />
            </div>
          )}
          <div className="text-center text-[11px] text-muted-foreground">Simulated credential · prototype only</div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
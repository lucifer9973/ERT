import { useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BellRing,
  CheckCircle2,
  Fingerprint,
  Radio,
  ShieldCheck,
  Siren,
  UserRound,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { IncidentCallButtons } from "@/components/QuickCall";
import {
  fmtDateTime,
  fmtTime,
  MarkRail,
  PRESENCE_META,
  PRESENCE_ORDER,
  PriorityBadge,
  ReadinessChip,
  StatusBadge,
} from "@/components/ops";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorMessage, apiGet, apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/session";
import type { Alert, Personnel, Presence, PunchEvent, Team, TeamReadiness } from "@/lib/types";

export default function TeamLeadConsole() {
  const { data: me } = useMe();
  const teamId = me?.team_id ?? null;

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
    queryKey: ["personnel", "team", teamId],
    queryFn: () => apiGet<Personnel[]>(`/personnel${teamId ? `?team_id=${teamId}` : ""}`),
    enabled: !!teamId,
  });
  const alertsQuery = useQuery({
    queryKey: ["alerts", "team"],
    queryFn: () => apiGet<Alert[]>("/incidents/alerts?scope=team&limit=100"),
    refetchInterval: 10_000,
  });
  const punchQuery = useQuery({
    queryKey: ["punches", teamId],
    queryFn: () => apiGet<PunchEvent[]>("/punch/events?limit=40"),
    refetchInterval: 20_000,
  });

  const readiness = readinessQuery.data ?? [];
  const teamEntry = readiness.find((entry: TeamReadiness) => entry.team.id === teamId);
  const team = teamEntry?.team;
  const roster = personnelQuery.data ?? [];
  const alerts = alertsQuery.data ?? [];
  const punches = (punchQuery.data ?? []).filter((punch) => punch.team_id === teamId).slice(0, 12);

  const unacked = alerts.filter((alert) => !alert.acknowledged);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["overview"] });
    void queryClient.invalidateQueries({ queryKey: ["personnel"] });
    void queryClient.invalidateQueries({ queryKey: ["alerts"] });
    void queryClient.invalidateQueries({ queryKey: ["teams"] });
    void queryClient.invalidateQueries({ queryKey: ["audit"] });
  };

  const presenceMutation = useMutation({
    mutationFn: ({ id, presence }: { id: string; presence: Presence }) =>
      apiPatch<Personnel>(`/personnel/${id}`, { presence }),
    onSuccess: (person) => {
      toast.success(`${person.name} → ${PRESENCE_META[person.presence].label}`);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const ackMutation = useMutation({
    mutationFn: (alert: Alert) => apiPost<Alert>(`/incidents/alerts/${alert.id}/ack`, { deploy: false }),
    onSuccess: (alert) => {
      toast.success(`${alert.to_name} acknowledged ${alert.incident_ref}`);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const groupedPresence = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const person of roster) counts[person.presence] = (counts[person.presence] ?? 0) + 1;
    return counts;
  }, [roster]);

  if (!teamId) {
    return (
      <AppShell title="Team lead console" subtitle="No team is assigned to this account.">
        <Card className="border-border bg-card">
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <ShieldCheck className="size-10 text-muted-foreground" />
            <div className="text-sm font-medium text-foreground">No team assignment</div>
            <p className="max-w-md text-xs text-muted-foreground">
              Sign in with the team-lead demo persona to manage a crew, or ask an administrator to assign this
              account to a team.
            </p>
            <Button variant="outline" size="sm" render={<Link to="/directory" />}>
              Browse the directory
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={team?.name ?? "Team lead console"}
      subtitle={`${team?.code ?? "TEAM"} · ${team?.description ?? "Crew readiness and alert acknowledgement."}`}
      actions={
        <>
          <Button variant="outline" size="sm" render={<Link to="/kiosk" />}>
            <Fingerprint className="size-3.5" /> Kiosk
          </Button>
          <Button variant="outline" size="sm" render={<Link to="/directory" />}>
            <Users className="size-3.5" /> Directory
          </Button>
        </>
      }
    >
      <Card className="mb-4 overflow-hidden bg-muted">
        <div className="grid grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-6">
          <div className="bg-card px-3 py-3">
            <div className="text-[11px] text-muted-foreground">Readiness</div>
            <div className="mt-1.5">{teamEntry ? <ReadinessChip indicator={teamEntry.indicator} /> : "—"}</div>
          </div>
          {[
            { label: "On shift", value: teamEntry?.on_shift ?? 0 },
            { label: "Ready", value: teamEntry?.ready ?? 0 },
            { label: "Deployed", value: teamEntry?.deployed ?? 0 },
            { label: "Roster", value: roster.length },
            { label: "Open alarms", value: unacked.length, alert: unacked.length > 0 },
          ].map((item) => (
            <div key={item.label} className="bg-card px-3 py-3">
              <div className="text-[11px] text-muted-foreground">{item.label}</div>
              <div
                className={cn(
                  "mt-1 font-mono text-xl font-medium leading-none tabular-nums",
                  item.alert ? "text-amber-600" : "text-foreground",
                )}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="mb-4">
        <IncidentCallButtons
          targetMode="TEAMS"
          teamIds={teamId ? [teamId] : []}
          location={team?.name ?? "Site"}
          presets={[
            { label: "All hands", type: "Team call: all hands required", priority: "HIGH" },
            { label: "Medical", type: "Medical emergency", priority: "CRITICAL" },
            { label: "Fire", type: "Fire", priority: "CRITICAL" },
            { label: "Security", type: "Security incident", priority: "HIGH" },
          ]}
        />
      </div>

      {team?.status_note && (
        <div className="mb-4 border-l-2 border-amber-600/60 pl-3 text-xs text-amber-800">
          <span className="font-medium">Command note · </span>
          {team.status_note}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4 text-muted-foreground" /> Crew status board
              </CardTitle>
              <div className="flex flex-wrap items-center gap-3">
                {team && teamEntry && (
                  <MarkRail
                    total={team.ideal_headcount}
                    filled={teamEntry.on_shift}
                    missingTone={teamEntry.indicator === "CRITICAL" ? "signal" : "neutral"}
                    ariaLabel={`${teamEntry.on_shift} of ${team.ideal_headcount} on shift`}
                  />
                )}
                {PRESENCE_ORDER.filter((presence) => groupedPresence[presence]).map((presence) => (
                  <span key={presence} className="text-[10px] text-muted-foreground">
                    {PRESENCE_META[presence].label}{" "}
                    <span className="font-mono tabular-nums">{groupedPresence[presence]}</span>
                  </span>
                ))}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Skill</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last punch</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roster.map((person) => (
                    <TableRow key={person.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 items-center justify-center rounded bg-slate-100 text-muted-foreground">
                            <UserRound className="size-3.5" />
                          </span>
                          <div>
                            <div className="text-xs font-medium text-foreground">{person.name}</div>
                            <div className="text-[10px] text-muted-foreground">{person.role_title}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">{person.employee_code}</TableCell>
                      <TableCell className="max-w-36">
                        <div className="flex flex-wrap gap-1">
                          {person.skills.slice(0, 2).map((skill) => (
                            <span key={skill} className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-600">
                              {skill}
                            </span>
                          ))}
                          {person.skills.length === 0 && <span className="text-[10px] text-muted-foreground">—</span>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={person.presence}
                          onValueChange={(value) =>
                            presenceMutation.mutate({ id: person.id, presence: value as Presence })
                          }
                        >
                          <SelectTrigger size="sm" className="h-7 w-36 border-transparent bg-transparent px-1.5">
                            <StatusBadge presence={person.presence} />
                          </SelectTrigger>
                          <SelectContent>
                            {PRESENCE_ORDER.map((presence) => (
                              <SelectItem key={presence} value={presence}>
                                {PRESENCE_META[presence].label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="font-mono text-[10px] text-muted-foreground">
                        {person.last_punch_at ? fmtDateTime(person.last_punch_at) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                  {roster.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-10 text-center text-xs text-muted-foreground">
                        No crew assigned to this team yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2">
                <Radio className="size-4 text-muted-foreground" /> Team punch feed
              </CardTitle>
              <Button variant="ghost" size="xs" render={<Link to="/kiosk" />}>
                Kiosk
              </Button>
            </CardHeader>
            <CardContent className="space-y-1 pt-0">
              {punches.map((punch) => (
                <div
                  key={punch.id}
                  className="flex items-center justify-between gap-2 border-b border-border py-1.5 last:border-0"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`size-1.5 shrink-0 rounded-full ${
                        punch.type === "IN" ? "bg-emerald-500" : "bg-slate-500"
                      }`}
                      aria-hidden
                    />
                    <span className="truncate text-xs text-foreground">{punch.personnel_name}</span>
                    <span className="text-[10px] text-muted-foreground">{punch.type === "IN" ? "in" : "out"}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                    {fmtTime(punch.timestamp)}
                  </span>
                </div>
              ))}
              {punches.length === 0 && <div className="text-xs text-muted-foreground">No recent punches for this team.</div>}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2">
                <BellRing className="size-4 text-muted-foreground" /> Team alarms
              </CardTitle>
              <span className="text-[11px] tabular-nums text-muted-foreground">{alerts.length} total</span>
            </CardHeader>
            <CardContent className="space-y-1 pt-0">
              {alerts.length === 0 && (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No alerts dispatched to this team.
                </div>
              )}
              {alerts.slice(0, 10).map((alert) => (
                <div key={alert.id} className="border-b border-border py-2.5 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PriorityBadge priority={alert.priority} />
                      <span className="font-mono text-[10px] text-muted-foreground">{alert.incident_ref}</span>
                      {alert.escalated && <span className="text-[10px] text-red-500">Escalated</span>}
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {fmtTime(alert.created_at)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs text-foreground">
                        {alert.to_name} · {alert.incident_type}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {alert.acknowledged
                          ? `Acknowledged ${alert.acknowledged_at ? fmtTime(alert.acknowledged_at) : ""}`
                          : alert.escalated
                            ? "Escalated · awaiting acknowledgement"
                            : "Awaiting acknowledgement"}
                      </div>
                    </div>
                    {alert.acknowledged ? (
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
                    ) : (
                      <Button
                        size="xs"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate(alert)}
                      >
                        Ack
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-l-2 border-border pl-3 text-[11px] text-muted-foreground">
        <Siren className="size-3.5 text-muted-foreground" />
        Team leads can update presence and acknowledge alarms for their crew. Use the IC console to escalate or resolve
        incidents.
      </div>

    </AppShell>
  );
}
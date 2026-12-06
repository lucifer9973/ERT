import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BellRing,
  CheckCircle2,
  CloudOff,
  Fingerprint,
  Loader2,
  MapPin,
  Radio,
  RefreshCw,
  ShieldCheck,
  Siren,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { IncidentCallButtons } from "@/components/QuickCall";
import {
  fmtDateTime,
  fmtTime,
  PRESENCE_META,
  PriorityBadge,
  StatusBadge,
} from "@/components/ops";
import { QrIdCard } from "@/components/QrIdCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiErrorMessage, apiGet, apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useNetworkSim } from "@/lib/offline";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/session";
import type { Alert, Incident, Personnel, Presence, PunchEvent, PunchScanResult, Team, TeamReadiness } from "@/lib/types";

const SELF_ACTIONS: { presence: Presence; label: string }[] = [
  { presence: "AVAILABLE", label: "Available" },
  { presence: "ON_SITE", label: "On site" },
  { presence: "UNAVAILABLE", label: "Unavailable" },
  { presence: "OFF_DUTY", label: "Off duty" },
];

export default function ResponderView() {
  const { data: me } = useMe();
  const { online, queue, flush, enqueue } = useNetworkSim();
  const personnelId = me?.personnel_id ?? null;

  const personQuery = useQuery({
    queryKey: ["personnel", personnelId],
    queryFn: () => apiGet<Personnel>(`/personnel/${personnelId}`),
    enabled: !!personnelId,
    refetchInterval: 20_000,
  });
  const alertsQuery = useQuery({
    queryKey: ["alerts", "mine"],
    queryFn: () => apiGet<Alert[]>("/incidents/alerts?scope=mine&limit=100"),
    refetchInterval: 5_000,
  });
  const incidentsQuery = useQuery({
    queryKey: ["incidents"],
    queryFn: () => apiGet<Incident[]>("/incidents"),
    refetchInterval: 20_000,
  });
  const punchesQuery = useQuery({
    queryKey: ["punches", "mine", personnelId],
    queryFn: () => apiGet<PunchEvent[]>(`/personnel/${personnelId}/punches`),
    enabled: !!personnelId,
  });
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

  const person = personQuery.data;
  const alerts = [...(alertsQuery.data ?? [])].sort((a, b) => {
    if (a.acknowledged !== b.acknowledged) return a.acknowledged ? 1 : -1;
    const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }[a.priority] - { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }[b.priority];
    if (rank !== 0) return rank;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  const incidents = incidentsQuery.data ?? [];
  const openAlerts = alerts.filter((alert) => !alert.acknowledged);
  const readiness = readinessQuery.data ?? [];
  const team = readiness.find((entry: TeamReadiness) => entry.team.id === person?.team_id)?.team;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["personnel"] });
    void queryClient.invalidateQueries({ queryKey: ["alerts"] });
    void queryClient.invalidateQueries({ queryKey: ["punches"] });
    void queryClient.invalidateQueries({ queryKey: ["overview"] });
    void queryClient.invalidateQueries({ queryKey: ["audit"] });
  };

  const presenceMutation = useMutation({
    mutationFn: (presence: Presence) =>
      apiPatch<Personnel>(`/personnel/${personnelId}`, { presence }),
    onSuccess: (updated) => {
      toast.success(`Status set to ${PRESENCE_META[updated.presence].label}`);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const ackMutation = useMutation({
    mutationFn: ({ alert, deploy }: { alert: Alert; deploy: boolean }) =>
      apiPost<Alert>(`/incidents/alerts/${alert.id}/ack`, { deploy }),
    onSuccess: (alert, variables) => {
      toast.success(
        variables.deploy
          ? `Acknowledged ${alert.incident_ref}, marked deployed`
          : `Acknowledged ${alert.incident_ref}`,
      );
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const punchMutation = useMutation({
    mutationFn: (code: string) =>
      apiPost<PunchScanResult>("/punch/scan", {
        code,
        note: "Self punch from responder console",
      }),
    onSuccess: (result) => {
      toast.success(`${result.event.type === "IN" ? "Punched in" : "Punched out"} at ${fmtDateTime(result.event.timestamp)}`);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  function selfPunch() {
    if (!person) return;
    if (!online) {
      enqueue("PUNCH", `Punch ${person.employee_code}`, {
        code: person.employee_code,
        note: "Self punch from responder console (offline)",
        client_timestamp: new Date().toISOString(),
      });
      toast.info("Offline. Punch queued on this device");
      return;
    }
    punchMutation.mutate(person.employee_code);
  }

  if (!personnelId) {
    return (
      <AppShell title="My status" subtitle="This account is not linked to a personnel record.">
        <Card className="border-border bg-card">
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <ShieldCheck className="size-10 text-muted-foreground" />
            <div className="text-sm font-medium text-foreground">No personnel record linked</div>
            <p className="max-w-md text-xs text-muted-foreground">
              Sign in with the responder demo persona, or ask an administrator to link this account to an ERT member.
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
      title="My response status"
      subtitle={`${me?.name ?? "Responder"} · {person?.employee_code ?? ""} · {team?.name ?? "Unassigned"}`}
      actions={
        <>
          <Button variant="outline" size="sm" render={<Link to="/kiosk" />}>
            <Fingerprint className="size-3.5" /> Kiosk
          </Button>
          <Button variant="outline" size="sm" render={<Link to="/directory" />}>
            Directory
          </Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {online ? (
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
          ) : (
            <CloudOff className="size-3.5 text-red-500" aria-hidden />
          )}
          {online ? "Connected to command" : "Offline. Actions will queue locally"}
        </div>
        <div className="flex items-center gap-2">
          {queue.length > 0 && (
            <span className="font-mono text-[10px] tabular-nums text-amber-600">{queue.length} queued</span>
          )}
          <Button size="xs" variant="outline" onClick={() => void flush()} disabled={!online || queue.length === 0}>
            <RefreshCw className="size-3" /> Sync queue
          </Button>
        </div>
      </div>

      <Card className={cn("mb-4 overflow-hidden", openAlerts.length > 0 && "border-red-200")}>
        <CardHeader
          className={cn(
            "flex-row items-center justify-between pb-3",
            openAlerts.length > 0 && "bg-red-700 text-white",
          )}
        >
          <CardTitle className="flex items-center gap-2.5">
            {openAlerts.length > 0 ? (
              <>
                <Siren className="size-4" aria-hidden />
                <span className="text-base font-semibold">Active alarms, action required</span>
              </>
            ) : (
              <>
                <BellRing className="size-4 text-muted-foreground" />
                <span className="text-base">My alarms</span>
              </>
            )}
          </CardTitle>
          <span
            className={cn(
              "rounded-md px-2 py-0.5 font-mono text-[11px] tabular-nums",
              openAlerts.length > 0 ? "bg-white/15 text-white" : "bg-muted text-muted-foreground",
            )}
          >
            {openAlerts.length} open · {alerts.length} total
          </span>
        </CardHeader>
        <CardContent className="space-y-2 pt-0">
          {alerts.length === 0 && (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No alarms dispatched to you. Stay available.
            </div>
          )}
          {alerts.slice(0, 8).map((alert) => {
            const incident = incidents.find((item) => item.id === alert.incident_id);
            return (
              <div
                key={alert.id}
                className={cn(
                  "py-3 last:border-0",
                  alert.acknowledged
                    ? "border-b border-border opacity-70"
                    : "-mx-4 mb-1 rounded-lg border border-red-200 bg-red-50/70 px-4 py-3",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PriorityBadge priority={alert.priority} />
                    <span className="font-mono text-[10px] text-muted-foreground">{alert.incident_ref}</span>
                    {alert.escalated && <span className="text-[10px] font-medium text-red-600">Escalated</span>}
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {fmtTime(alert.created_at)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground">{alert.incident_type}</div>
                    {incident && (
                      <>
                        <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="size-3" /> {incident.location}
                        </div>
                        {incident.instructions && (
                          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{incident.instructions}</p>
                        )}
                      </>
                    )}
                    <div className="mt-1 text-[10px] text-muted-foreground">
                      {alert.acknowledged
                        ? `Acknowledged ${alert.acknowledged_at ? fmtTime(alert.acknowledged_at) : ""}`
                        : "Awaiting your acknowledgement"}
                    </div>
                  </div>
                  {!alert.acknowledged && (
                    <div className="flex shrink-0 flex-col gap-2">
                      <Button
                        className="bg-signal px-5 text-white hover:bg-red-600"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate({ alert, deploy: true })}
                      >
                        <Siren className="size-4" /> Acknowledge &amp; deploy
                      </Button>
                      <Button
                        variant="outline"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate({ alert, deploy: false })}
                      >
                        Acknowledge only
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
        <div className="space-y-3">
          {person ? (
            <QrIdCard personnel={person} teamName={team?.name} />
          ) : (
            <div className="w-72 animate-pulse rounded-lg border border-border bg-muted/50 p-4" />
          )}

          <Card className="w-72">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2">
                <Radio className="size-4 text-muted-foreground" /> Set my availability
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 pt-0">
              {SELF_ACTIONS.map((action) => {
                const selected = person?.presence === action.presence;
                return (
                  <button
                    key={action.presence}
                    type="button"
                    disabled={presenceMutation.isPending || selected}
                    onClick={() => presenceMutation.mutate(action.presence)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs transition-all disabled:cursor-default",
                      selected
                        ? "bg-slate-900 text-white"
                        : "text-muted-foreground hover:bg-slate-100 hover:text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className={PRESENCE_META[action.presence].dotClass + " size-1.5 rounded-full"} aria-hidden />
                      {action.label}
                    </span>
                    {selected && <CheckCircle2 className="size-3.5" />}
                  </button>
                );
              })}
              <Button
                className="mt-2 w-full"
                size="sm"
                variant={person?.presence === "CHECKED_OUT" || person?.presence === "OFF_DUTY" ? "default" : "secondary"}
                onClick={selfPunch}
                disabled={punchMutation.isPending}
              >
                {punchMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Fingerprint className="size-3.5" />}
                {person?.presence === "CHECKED_OUT" || person?.presence === "OFF_DUTY" ? "Punch in" : "Punch out"}
              </Button>
            </CardContent>
          </Card>

          <IncidentCallButtons
            sos
            presets={[{ label: "Emergency call", type: "Emergency call: responder requires assistance", priority: "CRITICAL" }]}
            targetMode={person?.team_id ? "TEAMS" : "ALL"}
            teamIds={person?.team_id ? [person.team_id] : []}
            location={team?.name ?? "Site"}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Fingerprint className="size-4 text-muted-foreground" /> My punch history
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 pt-0">
                {(punchesQuery.data ?? []).slice(0, 8).map((punch) => (
                  <div
                    key={punch.id}
                    className="flex items-center justify-between gap-2 border-b border-border py-1.5 last:border-0"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`size-1.5 rounded-full ${
                          punch.type === "IN" ? "bg-emerald-500" : "bg-slate-500"
                        }`}
                        aria-hidden
                      />
                      <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                        {fmtDateTime(punch.timestamp)}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">{punch.method}</span>
                  </div>
                ))}
                {(punchesQuery.data ?? []).length === 0 && (
                  <div className="text-xs text-muted-foreground">No punches on record. Scan your pass at a kiosk.</div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-muted-foreground" /> Current status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-0 text-xs">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground">Presence</span>
                  {person ? <StatusBadge presence={person.presence} /> : "—"}
                </div>
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground">Team</span>
                  <span className="text-foreground">{team?.name ?? "Unassigned"}</span>
                </div>
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground">Skills</span>
                  <span className="max-w-40 truncate text-right text-foreground">
                    {person?.skills.length ? person.skills.join(", ") : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Last punch</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {person?.last_punch_at ? fmtDateTime(person.last_punch_at) : "—"}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
      </div>
    </AppShell>
  );
}
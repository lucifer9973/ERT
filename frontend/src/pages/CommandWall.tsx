import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BellRing,
  CalendarCheck,
  Loader2,
  MapPin,
  Radio,
  ShieldCheck,
  Siren,
  Volume2,
} from "lucide-react";
import { Navigate } from "react-router-dom";

import { AppShell } from "@/components/AppShell";
import { IncidentCallButtons } from "@/components/QuickCall";
import { Button } from "@/components/ui/button";
import {
  elapsedSince,
  fmtTime,
  MarkRail,
  PRESENCE_META,
  PRIORITY_META,
  PriorityBadge,
  PrototypeBanner,
  ReadinessChip,
} from "@/components/ops";
import { apiGet } from "@/lib/api";
import { useNetworkSim } from "@/lib/offline";
import { endSession, useMe } from "@/lib/session";
import { speakAnnouncement } from "@/lib/voice";
import type { Alert, Incident, Overview, Presence, Role } from "@/lib/types";

const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

const PRESENCE_ORDER: Presence[] = ["ON_SITE", "AVAILABLE", "DEPLOYED", "UNAVAILABLE", "OFF_DUTY", "CHECKED_OUT"];

const ROLE_LABEL: Record<Role, string> = {
  SYSTEM_ADMIN: "System administrator",
  IC_OPERATOR: "Incident commander",
  TEAM_LEAD: "Team lead",
  RESPONDER: "ERT responder",
  COMMAND_DISPLAY: "Command display",
};

function sortIncidents(incidents: Incident[]) {
  return [...incidents].sort((a, b) => {
    const priority = (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9);
    if (priority !== 0) return priority;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export default function CommandWall() {
  const { data: me, isLoading: meLoading } = useMe();
  const { online } = useNetworkSim();

  const overviewQuery = useQuery({
    queryKey: ["overview"],
    queryFn: () => apiGet<Overview>("/overview"),
    refetchInterval: 10_000,
    enabled: !!me,
  });
  const alertsQuery = useQuery({
    queryKey: ["alerts", "wall"],
    queryFn: () => apiGet<Alert[]>("/incidents/alerts?state=unacked&limit=20"),
    refetchInterval: 10_000,
    enabled: !!me,
  });

  const overview = overviewQuery.data;
  const incidents = sortIncidents(overview?.active_incidents ?? []);
  const readiness = (overview?.readiness ?? []).filter((entry) => entry.team.active);
  const unackedAlerts = alertsQuery.data ?? [];
  const counts = overview?.presence_counts ?? {};
  const criticalTeams = readiness.filter((entry) => entry.indicator === "CRITICAL");

  if (meLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading command wall
        </div>
      </div>
    );
  }
  if (!me) return <Navigate to="/login" replace />;

  return (
    <AppShell
      title="Command wall"
      subtitle="Live site status, active alarms, and team readiness"
      actions={
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {ROLE_LABEL[me.role]} · {me.name}
          </span>
          <Button variant="outline" size="sm" onClick={() => void endSession().then(() => window.location.href = "/login")}>
            <ArrowLeft className="size-3.5" /> Exit
          </Button>
        </div>
      }
    >
      <PrototypeBanner />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <IncidentCallButtons featured targetMode="ALL" announce location="Site-wide" />
      </div>

      <div className="border-b border-border bg-muted mb-4">
        <div className="mx-auto grid max-w-[1560px] grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-6">
          {PRESENCE_ORDER.map((presence) => (
            <div key={presence} className="flex items-center justify-between gap-3 bg-background px-4 py-2">
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className={`size-1.5 rounded-full ${PRESENCE_META[presence].dotClass}`} aria-hidden />
                {PRESENCE_META[presence].label}
              </span>
              <span className="font-mono text-lg font-medium leading-none tabular-nums text-foreground">
                {counts[presence] ?? 0}
              </span>
            </div>
          ))}
        </div>
      </div>

      <main className="mx-auto grid w-full max-w-[1560px] flex-1 gap-6 px-4 py-5 xl:grid-cols-[1.65fr_1fr] xl:px-5">
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Siren className="size-4 text-muted-foreground" /> Active incidents
            </h2>
            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
              {incidents.length} open · {overview?.alerts_unacked ?? 0} unacked
            </span>
          </div>

          {incidents.length === 0 && (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-lg border border-border px-6 py-20 text-center">
              <ShieldCheck className="size-9 text-muted-foreground" aria-hidden />
              <div className="mt-4 text-2xl font-medium text-foreground">Site nominal</div>
              <div className="mt-1.5 text-sm text-muted-foreground">No active incidents · all teams available</div>
            </div>
          )}

          <div className="space-y-4">
            {incidents.map((incident) => {
              const ackPct = incident.alert_count ? (incident.ack_count / incident.alert_count) * 100 : 0;
              const priorityMeta = PRIORITY_META[incident.priority];

              return (
                <article
                  key={incident.id}
                  className="rounded-md border border-slate-200 bg-paper p-5 text-paper-ink shadow-[0_12px_32px_rgba(0,0,0,0.08)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-paper-ink/15 pb-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-[11px] text-paper-muted">{incident.ref}</span>
                      <PriorityBadge priority={incident.priority} theme="paper" />
                      {incident.status === "ESCALATED" && (
                        <span className="text-[11px] font-medium text-red-700">
                          Escalated · level {incident.escalation_level}
                        </span>
                      )}
                      {incident.escalation_level > 0 && incident.status !== "ESCALATED" && (
                        <span className="text-[11px] text-paper-muted">Level {incident.escalation_level}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono text-[11px] leading-tight tabular-nums text-paper-muted">
                        <div>Dispatched {fmtTime(incident.created_at)}</div>
                        <div className="mt-0.5 paper-ink">{elapsedSince(incident.created_at, new Date())}</div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-paper-muted hover:bg-slate-100 hover:text-paper-ink"
                        onClick={() =>
                          speakAnnouncement(
                            incident.announcement_text ||
                              `${priorityMeta.label} incident. ${incident.type} at ${incident.location}.`,
                          )
                        }
                        title="Announce incident"
                        aria-label="Announce incident"
                      >
                        <Volume2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="pt-4">
                    <h3 className="font-heading text-3xl font-medium leading-tight">{incident.type}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-paper-muted">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" aria-hidden /> {incident.location}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        (creator)
                      </span>
                      <span>
                        Target {incident.target_mode.toLowerCase()} · {incident.alert_count} alerted
                      </span>
                    </div>
                    {incident.instructions && (
                      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-paper-ink/85">
                        {incident.instructions}
                      </p>
                    )}

                    <div className="mt-5 border-t border-paper-ink/15 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] text-paper-muted">Acknowledgement</div>
                          <div className="mt-1 font-mono text-sm font-medium tabular-nums">
                            {incident.ack_count} of {incident.alert_count}
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <MarkRail
                            total={incident.alert_count}
                            filled={incident.ack_count}
                            theme="paper"
                            ariaLabel={`${incident.ack_count} of ${incident.alert_count} acknowledged`}
                          />
                          <span className="font-mono text-sm tabular-nums text-paper-muted">
                            {Math.round(ackPct)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-6 grid gap-x-6 gap-y-5 border-t border-border pt-5 lg:grid-cols-2">
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <BellRing className="size-4 text-muted-foreground" /> Awaiting acknowledgement
                </h2>
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{unackedAlerts.length}</span>
              </div>
              <div className="space-y-0.5">
                {unackedAlerts.length === 0 && (
                  <div className="py-5 text-xs text-muted-foreground">All dispatched alerts acknowledged.</div>
                )}
                {unackedAlerts.slice(0, 5).map((alert) => (
                  <div
                    key={alert.id}
                    className="flex items-center justify-between gap-2 border-b border-border py-1.5 last:border-0"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11px] text-foreground">{alert.to_name}</div>
                      <div className="font-mono text-[9px] text-muted-foreground">
                        {alert.incident_ref} · {alert.incident_type}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {alert.escalated && <span className="text-[9px] text-red-500">Escalated</span>}
                      <PriorityBadge priority={alert.priority} />
                    </div>
                  </div>
                ))}
                {unackedAlerts.length > 5 && (
                  <div className="pt-1.5 text-[10px] text-muted-foreground">
                    +{unackedAlerts.length - 5} more awaiting acknowledgement
                  </div>
                )}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Radio className="size-4 text-muted-foreground" /> Recent movement
                </h2>
                <span className="flex items-center gap-1 font-mono text-[10px] tabular-nums text-muted-foreground">
                  <CalendarCheck className="size-3" /> {overview?.checked_in_today ?? 0} today
                </span>
              </div>
              <div className="space-y-0.5">
                {(overview?.recent_punches ?? []).slice(0, 6).map((punch) => (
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
              </div>
            </section>
          </div>
        </section>

        <aside>
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <ShieldCheck className="size-4 text-muted-foreground" /> Team readiness
              </h2>
              {criticalTeams.length > 0 && (
                <span className="text-[11px] text-red-500">{criticalTeams.length} critical</span>
              )}
            </div>
            <div className="divide-y divide-border border-y border-border">
              {readiness.map(({ team, on_shift, ready, deployed, indicator }) => (
                <div key={team.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="truncate text-xs font-medium text-foreground">{team.name}</span>
                      <span className="ml-2 font-mono text-[10px] text-muted-foreground">{team.code}</span>
                    </div>
                    <ReadinessChip indicator={indicator} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <MarkRail
                      total={team.ideal_headcount}
                      filled={on_shift}
                      missingTone={indicator === "CRITICAL" ? "signal" : "neutral"}
                      ariaLabel={`${on_shift} of ${team.ideal_headcount} on shift for ${team.name}`}
                    />
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {on_shift}/{team.ideal_headcount} on · {ready} ready · {deployed} deployed
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </main>
    </AppShell>
  );
}

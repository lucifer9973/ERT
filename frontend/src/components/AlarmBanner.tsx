import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BellRing, CheckCheck, MapPin, Siren, Volume2, VolumeX } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { PriorityBadge } from "@/components/ops";
import { Button } from "@/components/ui/button";
import { apiErrorMessage, apiGet, apiPost } from "@/lib/api";
import {
  isAlarmMuted,
  setAlarmMuted,
  startAlarmSound,
  stopAlarmSound,
  unlockAlarmAudio,
} from "@/lib/alarmSound";
import { queryClient } from "@/lib/queryClient";
import { roleHome, useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import type { Alert, Incident } from "@/lib/types";

const PRIORITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

function alertSort(a: Alert, b: Alert) {
  const rank = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
  if (rank !== 0) return rank;
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

export function AlarmBanner() {
  const { data: me } = useMe();
  const [muted, setMuted] = useState(isAlarmMuted);
  const [incidentDetails, setIncidentDetails] = useState<Record<string, Incident>>({});

  const scope = me?.personnel_id ? "mine" : me?.team_id ? "team" : null;

  const alertsQuery = useQuery({
    queryKey: ["alerts", "banner", scope],
    queryFn: () => apiGet<Alert[]>(`/incidents/alerts?scope=${scope}&state=unacked&limit=50`),
    enabled: !!scope,
    refetchInterval: 6_000,
  });

  const alerts = useMemo(
    () => [...(alertsQuery.data ?? [])].sort(alertSort),
    [alertsQuery.data],
  );
  const active = alerts.length > 0;
  const top = alerts[0];

  // Fetch location/details for the incidents referenced by unacked alerts.
  const incidentIds = useMemo(
    () => [...new Set(alerts.map((alert) => alert.incident_id))].slice(0, 5),
    [alerts],
  );
  useEffect(() => {
    if (!incidentIds.length) return;
    let cancelled = false;
    void Promise.all(
      incidentIds
        .filter((id) => !incidentDetails[id])
        .map((id) =>
          apiGet<{ incident: Incident }>(`/incidents/${id}`)
            .then((detail) => ({ id, incident: detail.incident }))
            .catch(() => null),
        ),
    ).then((results) => {
      if (cancelled) return;
      setIncidentDetails((current) => {
        const next = { ...current };
        for (const result of results) {
          if (result) next[result.id] = result.incident;
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidentIds.join(",")]);

  // Siren while anything is unacked; browsers need a prior gesture, so unlock on first interaction.
  useEffect(() => {
    const unlock = () => unlockAlarmAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => {
    if (active && !muted) startAlarmSound();
    else stopAlarmSound();
    return () => stopAlarmSound();
  }, [active, muted]);

  const ackMutation = useMutation({
    mutationFn: (alertId: string) =>
      apiPost<Alert>(`/incidents/alerts/${alertId}/ack`, { deploy: false }),
    onSuccess: () => {
      toast.success("Alarm acknowledged");
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      void queryClient.invalidateQueries({ queryKey: ["incidents"] });
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  if (!scope || !top) return null;

  const incident = incidentDetails[top.incident_id];

  return (
    <div
      role="alert"
      className="animate-in fade-in-0 slide-in-from-top-2 relative z-30 border-b border-red-900/30 bg-red-700 text-white duration-300"
    >
      <div className="mx-auto flex max-w-[1560px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 md:px-6">
        <span className="flex shrink-0 items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-white/15 ring-1 ring-white/20">
            <Siren className="size-4" aria-hidden />
          </span>
          <span className="text-sm font-semibold uppercase tracking-[0.12em]">
            {alerts.length > 1 ? `${alerts.length} active alarms` : "Active alarm"}
          </span>
        </span>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-mono text-xs font-medium tracking-wide text-red-100">{top.incident_ref}</span>
          <span className="font-medium">{top.incident_type}</span>
          <PriorityBadge priority={top.priority} className="text-white [&>span]:bg-white/80" />
          {incident?.location && (
            <span className="inline-flex items-center gap-1 text-xs text-red-100">
              <MapPin className="size-3" aria-hidden /> {incident.location}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            size="sm"
            className="h-8 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
            disabled={ackMutation.isPending}
            onClick={() => ackMutation.mutate(top.id)}
          >
            <CheckCheck className="size-4" /> Acknowledge
          </Button>
          {me && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-3 text-sm text-white/90 hover:bg-white/15 hover:text-white"
              render={<Link to={roleHome(me.role)} />}
            >
              <BellRing className="size-4" /> Details
            </Button>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            className={cn("size-8 text-white/90 hover:bg-white/15 hover:text-white")}
            title={muted ? "Unmute alarm sound" : "Mute alarm sound"}
            aria-label={muted ? "Unmute alarm sound" : "Mute alarm sound"}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setAlarmMuted(next);
              if (!next && active) startAlarmSound();
            }}
          >
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

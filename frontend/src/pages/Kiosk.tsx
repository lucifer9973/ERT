import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  Fingerprint,
  Keyboard,
  Loader2,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  ScanLine,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";

import { fmtDateTime, fmtTime, MarkRail, PrototypeBanner, StatusBadge } from "@/components/ops";
import { QrIdCard } from "@/components/QrIdCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiErrorMessage, apiGet, apiPost } from "@/lib/api";
import { useNetworkSim } from "@/lib/offline";
import { queryClient } from "@/lib/queryClient";
import { roleHome, useMe } from "@/lib/session";
import type { Personnel, PunchEvent, PunchScanResult, Team, TeamReadiness } from "@/lib/types";

export default function Kiosk() {
  const { data: me, isLoading: meLoading } = useMe();
  const { online, queue, flush, enqueue } = useNetworkSim();
  const [code, setCode] = useState("");
  const [lastResult, setLastResult] = useState<PunchScanResult | null>(null);
  const [now, setNow] = useState(() => new Date());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const teamsQuery = useQuery({
    queryKey: ["teams"],
    queryFn: () => apiGet<Team[]>("/teams"),
    enabled: !!me,
  });
  const readinessQuery = useQuery({
    queryKey: ["readiness"],
    queryFn: async (): Promise<TeamReadiness[]> => {
      const overview = await apiGet<{ readiness: TeamReadiness[] }>("/overview");
      return overview.readiness;
    },
    enabled: !!me,
  });
  const personnelQuery = useQuery({
    queryKey: ["personnel"],
    queryFn: () => apiGet<Personnel[]>("/personnel"),
    enabled: !!me,
  });
  const punchQuery = useQuery({
    queryKey: ["punches", "kiosk"],
    queryFn: () => apiGet<PunchEvent[]>("/punch/events?limit=20"),
    refetchInterval: 15_000,
    enabled: !!me,
  });

  const readiness = readinessQuery.data ?? [];
  const teams = readiness.map((entry: TeamReadiness) => entry.team);
  const teamName = (teamId: string | null) => teams.find((team) => team.id === teamId)?.name ?? "Unassigned";
  const demoPeople = (personnelQuery.data ?? []).slice(0, 6);

  const scanMutation = useMutation({
    mutationFn: (payload: { code: string; note: string; client_timestamp?: string }) =>
      apiPost<PunchScanResult>("/punch/scan", payload),
    onSuccess: (result) => {
      setLastResult(result);
      setCode("");
      toast.success(
        `${result.personnel.name} punched ${result.event.type} — now ${result.personnel.presence.replaceAll("_", " ")}`,
      );
      void queryClient.invalidateQueries({ queryKey: ["punches"] });
      void queryClient.invalidateQueries({ queryKey: ["personnel"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      window.setTimeout(() => inputRef.current?.focus(), 50);
    },
    onError: (error) => {
      toast.error(apiErrorMessage(error));
      setCode("");
      window.setTimeout(() => inputRef.current?.focus(), 50);
    },
  });

  function submitScan(event: React.FormEvent) {
    event.preventDefault();
    const clean = code.trim();
    if (!clean) return;
    if (!online) {
      enqueue("PUNCH", `Kiosk scan ${clean}`, {
        code: clean,
        note: "Kiosk scan (offline)",
        client_timestamp: new Date().toISOString(),
      });
      toast.info("Offline — scan queued on this kiosk");
      setCode("");
      return;
    }
    scanMutation.mutate({ code: clean, note: "Kiosk QR scan" });
  }

  if (meLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Starting kiosk
      </div>
    );
  }
  if (!me) return <Navigate to="/login" replace />;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PrototypeBanner />
      <header className="border-b border-border">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <ScanLine className="size-5 text-muted-foreground" aria-hidden />
            <div>
              <div className="text-[15px] font-medium leading-none text-foreground">ERT check-in</div>
              <div className="mt-1 text-[11px] leading-none text-muted-foreground">Scan a pass or enter an employee code</div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="font-mono text-2xl font-medium tabular-nums text-foreground">
                {format(now, "HH:mm:ss")}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">{format(now, "dd MMM yyyy")}</div>
            </div>
            <span
              className={
                online
                  ? "flex items-center gap-1.5 text-[11px] text-muted-foreground"
                  : "flex items-center gap-1.5 text-[11px] text-red-500"
              }
            >
              {online ? <Wifi className="size-3.5" aria-hidden /> : <WifiOff className="size-3.5" aria-hidden />}
              {online ? "Synced" : "Offline"}
            </span>
            <Button variant="outline" size="sm" render={<Link to={roleHome(me.role)} />}>
              <ArrowLeft className="size-3.5" /> Exit
            </Button>
          </div>
        </div>
      </header>

      <main className="grid flex-1 gap-4 p-4 lg:grid-cols-[1.1fr_1fr]">
        <section className="flex flex-col gap-3">
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <QrCode className="size-4 text-muted-foreground" /> Present your pass
              </div>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => void flush()}
                  disabled={!online}
                  className="flex items-center gap-1.5 text-[11px] text-amber-600 disabled:opacity-50"
                >
                  <RefreshCw className="size-3" /> {queue.length} queued
                </button>
              )}
            </div>

            <form onSubmit={submitScan} className="mt-4">
              <label htmlFor="kiosk-code" className="mb-1.5 block text-xs text-muted-foreground">
                Scan QR or type your employee code
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Keyboard className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="kiosk-code"
                    ref={inputRef}
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase())}
                    placeholder="ERT-0001"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-14 border-slate-400 bg-background pl-10 font-mono text-2xl tracking-[0.18em]"
                  />
                </div>
                <Button type="submit" size="lg" className="h-14 px-6" disabled={scanMutation.isPending || !code.trim()}>
                  {scanMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Fingerprint className="size-4" />
                  )}
                  Scan
                </Button>
              </div>
            </form>

            <div className="mt-4">
              <div className="mb-1.5 text-[11px] text-muted-foreground">Demo passes · tap to fill the code</div>
              <div className="flex flex-wrap gap-1.5">
                {demoPeople.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => {
                      setCode(person.employee_code);
                      inputRef.current?.focus();
                    }}
                    className="rounded border border-border px-2 py-1 font-mono text-[10px] text-muted-foreground transition-colors hover:border-slate-400 hover:text-foreground"
                  >
                    {person.employee_code}
                  </button>
                ))}
              </div>
            </div>

            {lastResult ? (
              <div className="mt-5 rounded-md border border-border bg-muted/50 p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground">
                    {lastResult.event.type === "IN" ? (
                      <LogIn className="size-5" aria-hidden />
                    ) : (
                      <LogOut className="size-5" aria-hidden />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-medium text-foreground">{lastResult.personnel.name}</span>
                      <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />
                    </div>
                    <div className="font-mono text-[10px] text-muted-foreground">
                      {lastResult.personnel.employee_code} · {teamName(lastResult.personnel.team_id)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-foreground">
                      Punched {lastResult.event.type === "IN" ? "in" : "out"}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {fmtDateTime(lastResult.event.timestamp)}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                  <StatusBadge presence={lastResult.personnel.presence} />
                  <span className="font-mono text-[10px] text-muted-foreground">by {lastResult.event.by_user}</span>
                </div>
              </div>
            ) : (
              <div className="mt-5 flex items-center gap-3 rounded-md border border-dashed border-border px-3 py-6 text-muted-foreground">
                <ScanLine className="size-6 text-muted-foreground" aria-hidden />
                <div>
                  <div className="text-sm">Awaiting scan</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    The kiosk will toggle in or out based on the member's current presence.
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {lastResult ? (
              <QrIdCard personnel={lastResult.personnel} teamName={teamName(lastResult.personnel.team_id)} className="w-full" />
            ) : (
              demoPeople[0] && (
                <QrIdCard personnel={demoPeople[0]} teamName={teamName(demoPeople[0].team_id)} className="w-full" />
              )
            )}
            <div className="rounded-lg border border-border bg-card p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">Kiosk status</span>
                {online ? (
                  <Wifi className="size-3.5 text-muted-foreground" aria-hidden />
                ) : (
                  <CloudOff className="size-3.5 text-red-500" aria-hidden />
                )}
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground">Signal</span>
                  <span className={online ? "text-foreground" : "text-red-500"}>
                    {online ? "Online" : "Offline, queueing"}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground">Queued scans</span>
                  <span className="font-mono tabular-nums text-foreground">{queue.length}</span>
                </div>
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground">Active teams</span>
                  <span className="font-mono tabular-nums text-foreground">{teams.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Roster</span>
                  <span className="font-mono tabular-nums text-foreground">{personnelQuery.data?.length ?? 0}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4 text-[11px] leading-relaxed text-muted-foreground">
            <div className="mb-1.5 flex items-center gap-1.5 font-medium text-muted-foreground">
              <WifiOff className="size-3.5" aria-hidden /> Offline behaviour
            </div>
            If connectivity drops, scans are stored on this kiosk and replayed automatically as offline-queued punches
            when the link returns. Replayed punches keep their original client timestamp.
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <ScanLine className="size-4 text-muted-foreground" /> Recent scans
              </span>
              <span className="text-[11px] text-muted-foreground">Live feed</span>
            </div>
            <div className="space-y-0.5">
              {(punchQuery.data ?? []).slice(0, 6).map((punch) => (
                <div
                  key={punch.id}
                  className="flex items-center justify-between gap-2 border-b border-border py-2 last:border-0"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cnDot(punch.type === "IN")}
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs text-foreground">{punch.personnel_name}</div>
                      <div className="truncate font-mono text-[9px] text-muted-foreground">
                        {teamName(punch.team_id)} · {punch.method}
                        {punch.offline_queued ? " · replay" : ""}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-[10px] tabular-nums text-muted-foreground">{fmtTime(punch.timestamp)}</div>
                    <div className="text-[10px] text-muted-foreground">{punch.type === "IN" ? "in" : "out"}</div>
                  </div>
                </div>
              ))}
              {(punchQuery.data ?? []).length === 0 && (
                <div className="py-6 text-center text-xs text-muted-foreground">No scans yet today.</div>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4">
            <div className="mb-3 text-sm font-medium text-muted-foreground">Team check-in load</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-3">
              {readiness.map((entry: TeamReadiness) => (
                <div key={entry.team.id}>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-muted-foreground">{entry.team.name}</span>
                    <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                      {entry.on_shift}/{entry.team.ideal_headcount}
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <MarkRail
                      total={entry.team.ideal_headcount}
                      filled={entry.on_shift}
                      missingTone={entry.indicator === "CRITICAL" ? "signal" : "neutral"}
                      ariaLabel={`${entry.on_shift} of ${entry.team.ideal_headcount} checked in for ${entry.team.name}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function cnDot(inbound: boolean) {
  return `size-1.5 shrink-0 rounded-full ${inbound ? "bg-emerald-500" : "bg-slate-500"}`;
}
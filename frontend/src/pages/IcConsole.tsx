import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  ChevronRight,
  Flame,
  Loader2,
  Plus,
  Radio,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Volume2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { IncidentCallButtons } from "@/components/QuickCall";
import {
  fmtDateTime,
  fmtTime,
  MarkRail,
  PriorityBadge,
  ReadinessChip,
} from "@/components/ops";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage, apiGet, apiPost } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { speakAnnouncement } from "@/lib/voice";
import type {
  Alert,
  Incident,
  IncidentCreate,
  Overview,
  Personnel,
  TargetMode,
  Team,
  TeamReadiness,
} from "@/lib/types";

const INCIDENT_TYPES = ["Fire", "Medical emergency", "Gas leak", "Security incident", "Chemical spill", "Structural collapse"];
const LOCATIONS = [
  "Site-wide",
  "Lobby",
  "Ground Floor",
  ...Array.from({ length: 14 }, (_, i) => `${i + 1}${ordinal(i + 1)} Floor`),
  "Rooftop",
];

function ordinal(n: number) {
  if (n % 100 >= 11 && n % 100 <= 13) return "th";
  return ["th", "st", "nd", "rd"][n % 10] ?? "th";
}

interface Detail {
  incident: Incident;
  alerts: Alert[];
}

const initialForm = {
  type: "",
  location: "",
  target_mode: "TEAMS" as TargetMode,
  team_ids: [] as string[],
  personnel_ids: [] as string[],
  announcement_text: "",
};

function defaultScript(type: string, location: string) {
  const parts = [
    "Attention all ERT personnel. This is the Incident Command Centre.",
    `High priority incident: ${type || "unspecified emergency"}, reported at ${location || "site location"}.`,
    "Targeted members, acknowledge immediately.",
  ];
  return parts.join(" ");
}

export default function IcConsole() {
  const { data: me } = useMe();
  const [form, setForm] = useState(initialForm);
  const [personSearch, setPersonSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState("dispatch");
  const [autoAnnounce, setAutoAnnounce] = useState(true);

  const overviewQuery = useQuery({
    queryKey: ["overview"],
    queryFn: () => apiGet<Overview>("/overview"),
    refetchInterval: 10_000,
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
  const personnelQuery = useQuery({
    queryKey: ["personnel"],
    queryFn: () => apiGet<Personnel[]>("/personnel"),
  });
  const detailQuery = useQuery({
    queryKey: ["incident", selectedId],
    queryFn: () => apiGet<Detail>(`/incidents/${selectedId}`),
    enabled: !!selectedId,
    refetchInterval: 4_000,
  });

  const overview = overviewQuery.data;
  const readiness = readinessQuery.data ?? [];
  const teams = readiness.map((entry: TeamReadiness) => entry.team);
  const personnel = (personnelQuery.data ?? []).filter((person) => person.active);
  const activeIncidents = overview?.active_incidents ?? [];
  const detail = detailQuery.data;

  const effectiveScript = form.announcement_text.trim()
    ? form.announcement_text
    : defaultScript(form.type, form.location);

  const targetPersonnel = useMemo(() => {
    if (form.target_mode === "ALL") return personnel;
    if (form.target_mode === "TEAMS")
      return personnel.filter((person) => person.team_id && form.team_ids.includes(person.team_id));
    return personnel.filter((person) => form.personnel_ids.includes(person.id));
  }, [personnel, form.target_mode, form.team_ids, form.personnel_ids]);

  const filteredPeople = useMemo(() => {
    const term = personSearch.trim().toLowerCase();
    if (!term) return personnel;
    return personnel.filter(
      (person) =>
        person.name.toLowerCase().includes(term) ||
        person.employee_code.toLowerCase().includes(term) ||
        (teams.find((team) => team.id === person.team_id)?.name ?? "").toLowerCase().includes(term),
    );
  }, [personnel, personSearch, teams]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["overview"] });
    void queryClient.invalidateQueries({ queryKey: ["incidents"] });
    void queryClient.invalidateQueries({ queryKey: ["incident"] });
    void queryClient.invalidateQueries({ queryKey: ["personnel"] });
    void queryClient.invalidateQueries({ queryKey: ["audit"] });
    void queryClient.invalidateQueries({ queryKey: ["alerts"] });
  };

  const createMutation = useMutation({
    mutationFn: (body: IncidentCreate) => apiPost<Incident>("/incidents", body),
    onSuccess: (incident) => {
      toast.success(`Alarm ${incident.ref} sounded. ${incident.alert_count} member(s) alerted`);
      if (autoAnnounce) speakAnnouncement(incident.announcement_text);
      setSelectedId(incident.id);
      setTab("tracker");
      setForm(initialForm);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const escalateMutation = useMutation({
    mutationFn: () => apiPost<Incident>(`/incidents/${selectedId}/escalate`),
    onSuccess: (incident) => {
      toast.success(`${incident.ref} escalated to level ${incident.escalation_level}`);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const resolveMutation = useMutation({
    mutationFn: () => apiPost<Incident>(`/incidents/${selectedId}/resolve`),
    onSuccess: (incident) => {
      toast.success(`${incident.ref} resolved. Deployed members stood down`);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  function toggleTeam(teamId: string) {
    setForm((current) => ({
      ...current,
      team_ids: current.team_ids.includes(teamId)
        ? current.team_ids.filter((id) => id !== teamId)
        : [...current.team_ids, teamId],
    }));
  }

  function togglePerson(personnelId: string) {
    setForm((current) => ({
      ...current,
      personnel_ids: current.personnel_ids.includes(personnelId)
        ? current.personnel_ids.filter((id) => id !== personnelId)
        : [...current.personnel_ids, personnelId],
    }));
  }

  const canDispatch =
    form.type.trim().length > 0 &&
    form.location.trim().length > 0 &&
    (form.target_mode !== "TEAMS" || form.team_ids.length > 0) &&
    (form.target_mode !== "PEOPLE" || form.personnel_ids.length > 0) &&
    targetPersonnel.length > 0;

  const missingSteps: string[] = [];
  if (!form.type.trim()) missingSteps.push("what happened");
  if (!form.location.trim()) missingSteps.push("location");
  if (form.target_mode === "TEAMS" && form.team_ids.length === 0) missingSteps.push("a team");
  if (form.target_mode === "PEOPLE" && form.personnel_ids.length === 0) missingSteps.push("a person");
  if (missingSteps.length === 0 && targetPersonnel.length === 0)
    missingSteps.push("active members matching this target");

  function dispatch(event: React.FormEvent) {
    event.preventDefault();
    if (!canDispatch) {
      toast.error("Complete the alarm details and target at least one member");
      return;
    }
    createMutation.mutate({
      type: form.type.trim(),
      location: form.location.trim(),
      instructions: "",
      priority: "HIGH",
      announcement_text: form.announcement_text.trim(),
      target_mode: form.target_mode,
      team_ids: form.target_mode === "TEAMS" ? form.team_ids : [],
      personnel_ids: form.target_mode === "PEOPLE" ? form.personnel_ids : [],
    });
  }

  function selectIncident(incident: Incident) {
    setSelectedId(incident.id);
    setTab("tracker");
  }

  function onResolve() {
    if (!detail) return;
    if (window.confirm(`Resolve ${detail.incident.ref}? Deployed members will be stood down to AVAILABLE.`)) {
      resolveMutation.mutate();
    }
  }

  const criticalTeams = readiness.filter((entry) => entry.indicator === "CRITICAL");
  const ackedInDetail = detail ? detail.alerts.filter((alert) => alert.acknowledged).length : 0;
  const detailAckPct = detail && detail.alerts.length ? (ackedInDetail / detail.alerts.length) * 100 : 0;

  return (
    <AppShell
      title="Incident command console"
      subtitle="Sound alarms, track who has acknowledged, escalate and stand down."
      wide
      actions={
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground sm:inline">Incident commander · {me?.name}</span>
          <Button variant="outline" size="sm" onClick={() => speakAnnouncement(effectiveScript)}>
            <Volume2 className="size-3.5" /> Test PA
          </Button>
          <Button size="sm" className="bg-signal text-white hover:bg-red-700" onClick={() => setTab("dispatch")}>
            <Plus className="size-3.5" /> New alarm
          </Button>
        </div>
      }
    >
      <Card className="mb-4 overflow-hidden bg-muted">
        <div className="grid grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "Active incidents", value: activeIncidents.length, alert: activeIncidents.length > 0 },
            { label: "Unacked alerts", value: overview?.alerts_unacked ?? 0, alert: (overview?.alerts_unacked ?? 0) > 0 },
            {
              label: "Available / on site",
              value: (overview?.presence_counts.AVAILABLE ?? 0) + (overview?.presence_counts.ON_SITE ?? 0),
            },
            { label: "Deployed", value: overview?.presence_counts.DEPLOYED ?? 0 },
            { label: "Critical teams", value: criticalTeams.length, alert: criticalTeams.length > 0 },
          ].map((item) => (
            <div key={item.label} className="bg-card px-3 py-3">
              <div className="text-[11px] text-muted-foreground">{item.label}</div>
              <div
                className={cn(
                  "mt-1 font-mono text-xl font-medium leading-none tabular-nums",
                  item.alert ? "text-red-500" : "text-foreground",
                )}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="dispatch">
            <Siren className="size-3.5" /> Raise alarm
          </TabsTrigger>
          <TabsTrigger value="tracker">
            <BellRing className="size-3.5" /> Response tracker
            {activeIncidents.length > 0 && (
              <span className="font-mono text-[10px] text-muted-foreground">{activeIncidents.length}</span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dispatch">
          <Card className="mb-4 border-red-200">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Siren className="size-4 text-red-600" /> Quick alarm
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <IncidentCallButtons featured targetMode="ALL" announce={autoAnnounce} location="Site-wide" />
              <p className="text-[11px] text-muted-foreground">
                One tap sounds the alarm for every active ERT member at high priority. Use the form below for targeted
                alarms.
              </p>
            </CardContent>
          </Card>
          <form onSubmit={dispatch} className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="flex size-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">1</span>
                    What happened
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Incident type</Label>
                    <Input
                      placeholder="e.g. Fire in Tower B, Level 3"
                      value={form.type}
                      onChange={(event) => setForm({ ...form, type: event.target.value })}
                    />
                    <div className="flex flex-wrap gap-1">
                      {INCIDENT_TYPES.map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setForm({ ...form, type })}
                          className={cn(
                            "rounded border px-2 py-0.5 text-[11px] transition-colors",
                            form.type === type
                              ? "border-slate-400 bg-slate-100 text-foreground"
                              : "border-border text-muted-foreground hover:border-slate-400 hover:text-foreground",
                          )}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Location</Label>
                    <Select value={form.location} onValueChange={(value) => setForm({ ...form, location: value })}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose a floor or area" />
                      </SelectTrigger>
                      <SelectContent>
                        {LOCATIONS.map((location) => (
                          <SelectItem key={location} value={location}>
                            {location}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="flex size-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">3</span>
                    PA announcement
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        setForm({
                          ...form,
                          announcement_text: defaultScript(form.type, form.location),
                        })
                      }
                    >
                      Use template
                    </Button>
                    <Button type="button" variant="outline" size="xs" onClick={() => speakAnnouncement(effectiveScript)}>
                      <Volume2 className="size-3" /> Preview
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Textarea
                    rows={4}
                    placeholder={defaultScript(form.type, form.location)}
                    value={form.announcement_text}
                    onChange={(event) => setForm({ ...form, announcement_text: event.target.value })}
                  />
                  <p className="font-mono text-[9px] leading-relaxed text-muted-foreground">
                    Leave blank to use the command template shown in the placeholder. Voice uses the device speech
                    synthesis engine.
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="flex size-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">2</span>
                    Who responds
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {personnelQuery.isError && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <span>Couldn't load the member list. The backend may be offline.</span>
                      <Button variant="outline" size="xs" onClick={() => void personnelQuery.refetch()}>
                        Retry
                      </Button>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted p-1">
                    {(
                      [
                        ["ALL", "All ERT", "Everyone"],
                        ["TEAMS", "Teams", "By team"],
                        ["PEOPLE", "People", "Pick members"],
                      ] as const
                    ).map(([mode, label, hint]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setForm({ ...form, target_mode: mode })}
                        className={cn(
                          "rounded-lg px-2 py-2 text-center transition-colors",
                          form.target_mode === mode
                            ? "bg-card text-foreground ring-1 ring-border"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <div className="text-xs font-medium">{label}</div>
                        <div className="mt-0.5 text-[10px] text-muted-foreground">{hint}</div>
                      </button>
                    ))}
                  </div>

                  {form.target_mode === "TEAMS" && (
                    <div className="space-y-0.5 rounded border border-border p-1.5">
                      {readiness.map(({ team, on_shift, indicator }: TeamReadiness) => (
                        <label
                          key={team.id}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-slate-100",
                            !team.active ? "opacity-40" : "",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Checkbox
                              checked={form.team_ids.includes(team.id)}
                              onCheckedChange={() => toggleTeam(team.id)}
                              disabled={!team.active}
                            />
                            <span className="truncate text-xs text-foreground">{team.name}</span>
                            <span className="shrink-0 font-mono text-[9px] text-muted-foreground">{team.code}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[9px] tabular-nums text-muted-foreground">
                              {on_shift}/{team.ideal_headcount}
                            </span>
                            <ReadinessChip indicator={indicator} />
                          </span>
                        </label>
                      ))}
                    </div>
                  )}

                  {form.target_mode === "PEOPLE" && (
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          className="h-8 pl-8 text-xs"
                          placeholder="Search personnel"
                          value={personSearch}
                          onChange={(event) => setPersonSearch(event.target.value)}
                        />
                      </div>
                      <div className="max-h-52 space-y-0.5 overflow-y-auto rounded border border-border p-1.5">
                        {filteredPeople.map((person) => (
                          <label
                            key={person.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-slate-100"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <Checkbox
                                checked={form.personnel_ids.includes(person.id)}
                                onCheckedChange={() => togglePerson(person.id)}
                              />
                              <span className="min-w-0">
                                <span className="block truncate text-xs text-foreground">{person.name}</span>
                                <span className="block font-mono text-[9px] text-muted-foreground">
                                  {person.employee_code} · {person.presence.replaceAll("_", " ")}
                                </span>
                              </span>
                            </span>
                          </label>
                        ))}
                        {filteredPeople.length === 0 && (
                          <div className="py-4 text-center text-xs text-muted-foreground">No personnel found.</div>
                        )}
                      </div>
                    </div>
                  )}

                  {form.target_mode === "ALL" && (
                    <div className="rounded border border-border bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground">
                      All <span className="font-semibold text-foreground">{personnel.length}</span> active ERT members will
                      receive this alert.
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded border border-border bg-muted/50 px-2.5 py-2">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Radio className="size-3.5" aria-hidden /> Alarm preview
                    </div>
                    <div className="font-mono text-sm font-medium tabular-nums text-foreground">
                      {targetPersonnel.length} member{targetPersonnel.length === 1 ? "" : "s"} will be alerted
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="flex size-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">4</span>
                    Review &amp; send
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 p-4 pt-0">
                  <dl className="space-y-1.5 rounded-md border border-border bg-muted/50 px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Alarm</dt>
                      <dd className="truncate font-medium text-foreground">{form.type.trim() || "—"}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Location</dt>
                      <dd className="truncate font-medium text-foreground">{form.location.trim() || "—"}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Priority</dt>
                      <dd><PriorityBadge priority="HIGH" /></dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-border pt-1.5">
                      <dt className="text-muted-foreground">Members alerted</dt>
                      <dd className="font-mono font-medium tabular-nums text-foreground">{targetPersonnel.length}</dd>
                    </div>
                  </dl>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <Checkbox checked={autoAnnounce} onCheckedChange={(checked) => setAutoAnnounce(checked === true)} />
                    Speak the announcement through the command workstation
                  </label>
                  <Button
                    type="submit"
                    size="lg"
                    className="w-full bg-signal text-white hover:bg-red-600"
                    disabled={createMutation.isPending || !canDispatch}
                  >
                    {createMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Siren className="size-4" />}
                    Sound the alarm
                  </Button>
                  {!canDispatch && (
                    <p className="text-center text-[11px] font-medium text-amber-700">
                      Still needed: {missingSteps.join(", ")}
                    </p>
                  )}
                  <p className="text-center text-[11px] text-muted-foreground">
                    Alarms are simulated · no public broadcast is sent
                  </p>
                </CardContent>
              </Card>
            </div>
          </form>
        </TabsContent>

        <TabsContent value="tracker">
          <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-muted-foreground">Active alarms</h3>
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{activeIncidents.length}</span>
              </div>
              {activeIncidents.length === 0 && (
                <div className="rounded-lg border border-dashed border-border px-3 py-12 text-center">
                  <ShieldCheck className="mx-auto size-8 text-muted-foreground" />
                  <div className="mt-2 text-sm text-foreground">No active alarms</div>
                  <div className="mt-1 text-xs text-muted-foreground">Sound an alarm to begin tracking acknowledgements.</div>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => setTab("dispatch")}>
                    Raise an alarm
                  </Button>
                </div>
              )}
              {activeIncidents.map((incident) => {
                return (
                  <button
                    key={incident.id}
                    type="button"
                    onClick={() => selectIncident(incident)}
                    className={cn(
                      "w-full rounded-xl border p-3.5 text-left transition-colors",
                      selectedId === incident.id
                        ? "border-slate-400 bg-card"
                        : "border-border bg-card hover:border-slate-300",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-muted-foreground">{incident.ref}</span>
                      <PriorityBadge priority={incident.priority} />
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-foreground">{incident.type}</span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{incident.location}</div>
                    <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-muted-foreground">
                      <span>
                        Ack {incident.ack_count}/{incident.alert_count}
                      </span>
                      <span>Level {incident.escalation_level}</span>
                      <span>{fmtTime(incident.created_at)}</span>
                    </div>
                    <div className="mt-2">
                      <MarkRail
                        total={incident.alert_count}
                        filled={incident.ack_count}
                        ariaLabel={`${incident.ack_count} of ${incident.alert_count} acknowledged`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <Card>
              <CardHeader className="flex-row items-center justify-between pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <BellRing className="size-4 text-muted-foreground" /> Response tracker
                </CardTitle>
                {detail && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => speakAnnouncement(detail.incident.announcement_text)}
                    >
                      <Volume2 className="size-3" /> PA
                    </Button>
                    <Button variant="outline" size="xs" onClick={() => escalateMutation.mutate()} disabled={escalateMutation.isPending || detail.incident.status === "RESOLVED"}>
                      <ArrowUpRight className="size-3" /> Escalate
                    </Button>
                    <Button
                      variant="default"
                      size="xs"
                      onClick={onResolve}
                      disabled={resolveMutation.isPending || detail.incident.status === "RESOLVED"}
                    >
                      <CheckCircle2 className="size-3" /> Resolve
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent>
                {!selectedId && (
                  <div className="py-16 text-center text-xs text-muted-foreground">Select an alarm to track who has acknowledged.</div>
                )}
                {selectedId && detailQuery.isLoading && (
                  <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Loading tracker
                  </div>
                )}
                {detail && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-muted-foreground">{detail.incident.ref}</span>
                          <PriorityBadge priority={detail.incident.priority} />
                          {detail.incident.status !== "ACTIVE" && (
                            <span className="text-[11px] text-muted-foreground">{detail.incident.status.toLowerCase()}</span>
                          )}
                        </div>
                        <div className="mt-1 text-xl font-medium text-foreground">{detail.incident.type}</div>
                        <div className="text-xs text-muted-foreground">{detail.incident.location}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-2xl font-medium tabular-nums text-foreground">
                          {Math.round(detailAckPct)}%
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {ackedInDetail}/{detail.alerts.length} acknowledged
                        </div>
                      </div>
                    </div>

                    <MarkRail
                      total={detail.alerts.length}
                      filled={ackedInDetail}
                      ariaLabel={`${ackedInDetail} of ${detail.alerts.length} acknowledged`}
                    />

                    {detail.incident.instructions && (
                      <div className="rounded border border-border bg-muted/50 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
                        {detail.incident.instructions}
                      </div>
                    )}

                    <div className="max-h-[420px] divide-y divide-border overflow-y-auto rounded border border-border">
                      {detail.alerts.map((alert) => (
                        <div key={alert.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                          <div className="flex min-w-0 items-center gap-2">
                            {alert.acknowledged ? (
                              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                            ) : alert.escalated ? (
                              <ShieldAlert className="size-3.5 shrink-0 text-red-500" />
                            ) : (
                              <XCircle className="size-3.5 shrink-0 text-muted-foreground" />
                            )}
                            <div className="min-w-0">
                              <div className="truncate text-xs text-foreground">{alert.to_name}</div>
                              <div className="text-[10px] text-muted-foreground">
                                {alert.acknowledged
                                  ? `Acknowledged ${alert.acknowledged_at ? fmtTime(alert.acknowledged_at) : ""}`
                                  : alert.escalated
                                    ? "Escalated · no response"
                                    : "Awaiting acknowledgement"}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                            {fmtTime(alert.created_at)}
                          </span>
                        </div>
                      ))}
                      {detail.alerts.length === 0 && (
                        <div className="py-8 text-center text-xs text-muted-foreground">No alerts were generated.</div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Flame className="size-3 text-muted-foreground" /> Escalation level{" "}
                        {detail.incident.escalation_level}/3
                      </span>
                      <span>
                        Created {fmtDateTime(detail.incident.created_at)} by {detail.incident.created_by_name}
                      </span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {activeIncidents.length > 0 && overview?.alerts_unacked ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-600/60 pl-3">
          <div className="flex items-center gap-2 text-xs text-amber-800">
            <RotateCcw className="size-3.5" /> {overview.alerts_unacked} member
            {overview.alerts_unacked === 1 ? "" : "s"} still awaiting acknowledgement across{" "}
            {activeIncidents.length} active alarm{activeIncidents.length === 1 ? "" : "s"}.
          </div>
          <Button variant="outline" size="xs" onClick={() => setTab("tracker")}>
            Open tracker
          </Button>
        </div>
      ) : null}
    </AppShell>
  );
}
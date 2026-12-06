import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarCheck,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import {
  elapsedSince,
  fmtDateTime,
  fmtTime,
  MarkRail,
  PRESENCE_META,
  PRESENCE_ORDER,
  PriorityBadge,
  ReadinessChip,
  SectionTitle,
  StatusBadge,
} from "@/components/ops";
import { QrIdCard } from "@/components/QrIdCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiDelete, apiErrorMessage, apiGet, apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import type {
  AuditEntry,
  EscalationPolicy,
  EscalationStep,
  EscalationTarget,
  Overview,
  Personnel,
  PersonnelCreate,
  Presence,
  Team,
  TeamCreate,
  TeamReadiness,
  TeamUpdate,
} from "@/lib/types";

function invalidationKeys() {
  return [["overview"], ["teams"], ["personnel"], ["audit"], ["incidents"]];
}

function useOpsInvalidate() {
  const client = useQueryClient();
  return () =>
    invalidationKeys().forEach((key) => {
      void client.invalidateQueries({ queryKey: key });
    });
}

const TEAM_COLORS = ["#38BDF8", "#F59E0B", "#EF4444", "#22C55E", "#A855F7", "#14B8A6", "#F97316", "#EAB308"];

interface TeamFormState {
  name: string;
  code: string;
  description: string;
  ideal_headcount: string;
  critical_min: string;
  color: string;
  status_note: string;
}

const emptyTeamForm: TeamFormState = {
  name: "",
  code: "",
  description: "",
  ideal_headcount: "4",
  critical_min: "2",
  color: TEAM_COLORS[0],
  status_note: "",
};

function TeamDialog({
  open,
  onOpenChange,
  team,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  team: Team | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<TeamFormState>(emptyTeamForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      team
        ? {
            name: team.name,
            code: team.code,
            description: team.description,
            ideal_headcount: String(team.ideal_headcount),
            critical_min: String(team.critical_min),
            color: team.color,
            status_note: team.status_note ?? "",
          }
        : emptyTeamForm,
    );
  }, [open, team]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      if (team) {
        const patch: TeamUpdate = {
          name: form.name,
          code: form.code,
          description: form.description,
          ideal_headcount: Number(form.ideal_headcount),
          critical_min: Number(form.critical_min),
          color: form.color,
          status_note: form.status_note || null,
        };
        await apiPatch<TeamReadiness>(`/teams/${team.id}`, patch);
        toast.success("Team updated");
      } else {
        const body: TeamCreate = {
          name: form.name,
          code: form.code,
          description: form.description,
          ideal_headcount: Number(form.ideal_headcount),
          critical_min: Number(form.critical_min),
          color: form.color,
        };
        await apiPost<TeamReadiness>("/teams", body);
        toast.success("Team provisioned");
      }
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{team ? `Edit ${team.name}` : "Provision a specialist team"}</DialogTitle>
          <DialogDescription>
            Ideal headcount and critical minimum drive the readiness indicator shown to command.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="team-name">Name</Label>
              <Input
                id="team-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-code">Code (max 6)</Label>
              <Input
                id="team-code"
                value={form.code}
                maxLength={6}
                onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="team-description">Description</Label>
            <Textarea
              id="team-description"
              rows={2}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="team-ideal">Ideal headcount</Label>
              <Input
                id="team-ideal"
                type="number"
                min={1}
                value={form.ideal_headcount}
                onChange={(event) => setForm({ ...form, ideal_headcount: event.target.value })}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-critical">Critical minimum</Label>
              <Input
                id="team-critical"
                type="number"
                min={0}
                value={form.critical_min}
                onChange={(event) => setForm({ ...form, critical_min: event.target.value })}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="team-color">Colour</Label>
              <div className="flex items-center gap-2">
                <input
                  id="team-color"
                  type="color"
                  className="h-9 w-12 cursor-pointer rounded border border-border bg-muted p-1"
                  value={form.color}
                  onChange={(event) => setForm({ ...form, color: event.target.value })}
                />
                <Input
                  value={form.color}
                  className="font-mono text-xs"
                  onChange={(event) => setForm({ ...form, color: event.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-note">Status note</Label>
              <Input
                id="team-note"
                placeholder="Optional command note"
                value={form.status_note}
                onChange={(event) => setForm({ ...form, status_note: event.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {team ? "Save changes" : "Provision team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface PersonFormState {
  name: string;
  team_id: string;
  role_title: string;
  phone: string;
  email: string;
  skills: string;
}

const emptyPersonForm: PersonFormState = {
  name: "",
  team_id: "NONE",
  role_title: "ERT Responder",
  phone: "",
  email: "",
  skills: "",
};

function PersonDialog({
  open,
  onOpenChange,
  teams,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teams: Team[];
  onSaved: () => void;
}) {
  const [form, setForm] = useState<PersonFormState>(emptyPersonForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(emptyPersonForm);
  }, [open]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const body: PersonnelCreate = {
        name: form.name,
        team_id: form.team_id === "NONE" ? null : form.team_id,
        role_title: form.role_title,
        phone: form.phone,
        email: form.email,
        skills: form.skills
          .split(",")
          .map((skill) => skill.trim())
          .filter(Boolean),
      };
      const person = await apiPost<Personnel>("/personnel", body);
      toast.success(`${person.name} added as ${person.employee_code}`);
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add ERT personnel</DialogTitle>
          <DialogDescription>An employee code is generated automatically at the end of the roster.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="person-name">Full name</Label>
            <Input
              id="person-name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Team</Label>
              <Select value={form.team_id} onValueChange={(value) => setForm({ ...form, team_id: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned</SelectItem>
                  {teams.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="person-role">Role title</Label>
              <Input
                id="person-role"
                value={form.role_title}
                onChange={(event) => setForm({ ...form, role_title: event.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="person-phone">Phone</Label>
              <Input
                id="person-phone"
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="person-email">Email</Label>
              <Input
                id="person-email"
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="person-skills">Skills (comma separated)</Label>
            <Input
              id="person-skills"
              placeholder="First Aid, Firefighting, Search & Rescue"
              value={form.skills}
              onChange={(event) => setForm({ ...form, skills: event.target.value })}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              Add to roster
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Readout({ items }: { items: { label: string; value: number | string; alert?: boolean }[] }) {
  return (
    <Card className="mb-4 overflow-hidden bg-muted">
      <div className="grid grid-cols-2 gap-px sm:grid-cols-4 xl:grid-cols-8">
        {items.map((item) => (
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
  );
}

export default function AdminConsole() {
  const invalidate = useOpsInvalidate();
  const overviewQuery = useQuery({
    queryKey: ["overview"],
    queryFn: () => apiGet<Overview>("/overview"),
    refetchInterval: 15_000,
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
  const auditQuery = useQuery({
    queryKey: ["audit", 12],
    queryFn: () => apiGet<AuditEntry[]>("/audit?limit=12"),
  });

  const [now, setNow] = useState(() => new Date());
  const [teamFilter, setTeamFilter] = useState("ALL");
  const [presenceFilter, setPresenceFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [teamDialogOpen, setTeamDialogOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [personDialogOpen, setPersonDialogOpen] = useState(false);
  const [badgePerson, setBadgePerson] = useState<Personnel | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const readiness = readinessQuery.data ?? [];
  const teams = readiness.map((entry: TeamReadiness) => entry.team);
  const personnel = personnelQuery.data ?? [];
  const overview = overviewQuery.data;

  const presenceMutation = useMutation({
    mutationFn: ({ id, presence }: { id: string; presence: Presence }) =>
      apiPatch<Personnel>(`/personnel/${id}`, { presence }),
    onSuccess: (person) => {
      toast.success(`${person.name} → ${PRESENCE_META[person.presence].label}`);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const filteredPersonnel = useMemo(() => {
    const term = search.trim().toLowerCase();
    return personnel.filter((person) => {
      if (teamFilter !== "ALL" && person.team_id !== teamFilter) return false;
      if (presenceFilter !== "ALL" && person.presence !== presenceFilter) return false;
      if (!term) return true;
      return (
        person.name.toLowerCase().includes(term) ||
        person.employee_code.toLowerCase().includes(term) ||
        person.role_title.toLowerCase().includes(term)
      );
    });
  }, [personnel, teamFilter, presenceFilter, search]);

  const teamName = (teamId: string | null) => teams.find((team: Team) => team.id === teamId)?.name ?? "Unassigned";

  const presenceCounts = overview?.presence_counts ?? {};
  const activeIncidents = overview?.active_incidents ?? [];
  const criticalTeams = readiness.filter((entry: TeamReadiness) => entry.indicator === "CRITICAL" && entry.team.active).length;

  return (
    <AppShell
      title="Administration console"
      subtitle="Provision teams, manage the ERT roster, and monitor the live operating picture."
      wide
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => setPersonDialogOpen(true)}>
            <UserPlus className="size-3.5" /> Add personnel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingTeam(null);
              setTeamDialogOpen(true);
            }}
          >
            <Plus className="size-3.5" /> Provision team
          </Button>
        </>
      }
    >
      <Readout
        items={[
          { label: "On site", value: presenceCounts.ON_SITE ?? 0 },
          { label: "Available", value: presenceCounts.AVAILABLE ?? 0 },
          { label: "Deployed", value: presenceCounts.DEPLOYED ?? 0 },
          { label: "Unavailable", value: presenceCounts.UNAVAILABLE ?? 0 },
          { label: "Off duty", value: presenceCounts.OFF_DUTY ?? 0 },
          { label: "Checked out", value: presenceCounts.CHECKED_OUT ?? 0 },
          { label: "Open incidents", value: overview?.incidents_open ?? 0, alert: (overview?.incidents_open ?? 0) > 0 },
          {
            label: "Unacked alerts",
            value: overview?.alerts_unacked ?? 0,
            alert: (overview?.alerts_unacked ?? 0) > 0,
          },
        ]}
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Operating overview</TabsTrigger>
          <TabsTrigger value="personnel">Personnel ({personnel.length})</TabsTrigger>
          <TabsTrigger value="teams">Teams ({teams.filter((team: Team) => team.active).length})</TabsTrigger>
          <TabsTrigger value="escalation">Escalation policies</TabsTrigger>
          <TabsTrigger value="activity">Audit trail</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader className="flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="size-4 text-muted-foreground" /> Team readiness
                  </CardTitle>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {criticalTeams > 0
                      ? `${criticalTeams} team${criticalTeams === 1 ? "" : "s"} below critical minimum`
                      : "All active teams at or above critical minimum"}
                  </p>
                </div>
                <Button variant="ghost" size="xs" render={<Link to="/display" />}>
                  Command wall <ArrowRight className="size-3" />
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border border-t border-border">
                  {readiness.map(({ team, on_shift, deployed, ready, indicator }: TeamReadiness) => (
                    <div
                      key={team.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 px-4 py-3",
                        !team.active && "opacity-50",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-foreground">{team.name}</span>
                          {!team.active && <span className="text-[10px] text-muted-foreground">Retired</span>}
                        </div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {team.code} · {team.description}
                        </div>
                        <div className="mt-1.5">
                          <MarkRail
                            total={team.ideal_headcount}
                            filled={on_shift}
                            missingTone={indicator === "CRITICAL" ? "signal" : "neutral"}
                            ariaLabel={`${on_shift} of ${team.ideal_headcount} on shift for ${team.name}`}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-5">
                        <div className="font-mono text-[10px] tabular-nums text-muted-foreground">
                          <div>
                            On shift <span className="text-foreground">{on_shift}</span>/{team.ideal_headcount}
                          </div>
                          <div className="mt-0.5">
                            Ready <span className="text-foreground">{ready}</span> · Deployed{" "}
                            <span className="text-foreground">{deployed}</span>
                          </div>
                        </div>
                        <ReadinessChip indicator={indicator} />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2">
                    <Siren className="size-4 text-muted-foreground" /> Active incidents
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 pt-0">
                  {activeIncidents.length === 0 && (
                    <div className="py-6 text-sm text-muted-foreground">No active incidents. The site is nominal.</div>
                  )}
                  {activeIncidents.map((incident) => (
                    <div key={incident.id} className="rounded-md border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-muted-foreground">{incident.ref}</span>
                        <PriorityBadge priority={incident.priority} />
                      </div>
                      <div className="mt-1 text-sm font-medium text-foreground">{incident.type}</div>
                      <div className="text-xs text-muted-foreground">{incident.location}</div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-muted-foreground">
                        <span>
                          Dispatched {fmtTime(incident.created_at)} ·{" "}
                          {elapsedSince(incident.created_at, now)}
                        </span>
                        <span>
                          Ack {incident.ack_count}/{incident.alert_count}
                        </span>
                      </div>
                      <div className="mt-2">
                        <MarkRail
                          total={incident.alert_count}
                          filled={incident.ack_count}
                          ariaLabel={`${incident.ack_count} of ${incident.alert_count} acknowledged`}
                        />
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between pb-3">
                  <CardTitle className="flex items-center gap-2">
                    <CalendarCheck className="size-4 text-muted-foreground" /> Checked in today
                  </CardTitle>
                  <span className="font-mono text-xl font-medium tabular-nums text-foreground">
                    {overview?.checked_in_today ?? 0}
                  </span>
                </CardHeader>
                <CardContent className="space-y-2 pt-0">
                  {(overview?.recent_punches ?? []).slice(0, 6).map((punch) => (
                    <div
                      key={punch.id}
                      className="flex items-center justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            punch.type === "IN" ? "bg-emerald-500" : "bg-slate-500",
                          )}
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
                  {(overview?.recent_punches ?? []).length === 0 && (
                    <div className="text-xs text-muted-foreground">No punches recorded today.</div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="personnel">
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 pb-3">
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4 text-muted-foreground" /> ERT roster
                <span className="font-mono text-[10px] font-normal text-muted-foreground">
                  {filteredPersonnel.length} shown
                </span>
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="h-8 w-52 pl-8 text-xs"
                    placeholder="Search name, code, role"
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
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Team</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Presence</TableHead>
                    <TableHead>Last punch</TableHead>
                    <TableHead className="text-right">Badge</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPersonnel.map((person) => (
                    <TableRow key={person.id}>
                      <TableCell>
                        <div className="text-xs font-medium text-foreground">{person.name}</div>
                        <div className="text-[10px] text-muted-foreground">{person.phone || "—"}</div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">{person.employee_code}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{teamName(person.team_id)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{person.role_title}</TableCell>
                      <TableCell>
                        <Select
                          value={person.presence}
                          onValueChange={(value) =>
                            presenceMutation.mutate({ id: person.id, presence: value as Presence })
                          }
                        >
                          <SelectTrigger
                            size="sm"
                            className="h-7 w-36 border-transparent bg-transparent px-1.5"
                          >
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
                      <TableCell className="font-mono text-[10px] tabular-nums text-muted-foreground">
                        {person.last_punch_at ? fmtDateTime(person.last_punch_at) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="xs" onClick={() => setBadgePerson(person)}>
                          QR pass
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredPersonnel.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="py-10 text-center text-xs text-muted-foreground">
                        No personnel match these filters.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="teams">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Team</TableHead>
                    <TableHead>Readiness</TableHead>
                    <TableHead>Staffing</TableHead>
                    <TableHead>Thresholds</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-right">Manage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {readiness.map(({ team, on_shift, deployed, ready, indicator }: TeamReadiness) => (
                    <TableRow key={team.id} className={!team.active ? "opacity-60" : undefined}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-foreground">{team.name}</span>
                          {!team.active && <span className="text-[10px] text-muted-foreground">Retired</span>}
                        </div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {team.code} · {team.description || "No description"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <ReadinessChip indicator={indicator} />
                      </TableCell>
                      <TableCell>
                        <MarkRail
                          total={team.ideal_headcount}
                          filled={on_shift}
                          missingTone={indicator === "CRITICAL" ? "signal" : "neutral"}
                          ariaLabel={`${on_shift} of ${team.ideal_headcount} on shift for ${team.name}`}
                        />
                        <div className="mt-1 font-mono text-[10px] tabular-nums text-muted-foreground">
                          On {on_shift} · ready {ready} · deployed {deployed}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-[10px] tabular-nums text-muted-foreground">
                        Ideal {team.ideal_headcount} · critical {team.critical_min}
                      </TableCell>
                      <TableCell className="max-w-52 text-xs text-muted-foreground">
                        {team.status_note || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setEditingTeam(team);
                            setTeamDialogOpen(true);
                          }}
                        >
                          <Pencil className="size-3" /> Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="escalation">
          <EscalationPoliciesTab invalidate={invalidate} />
        </TabsContent>

        <TabsContent value="activity">
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <Card>
              <CardHeader className="flex-row items-center justify-between pb-3">
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="size-4 text-muted-foreground" /> Latest audit entries
                </CardTitle>
                <Button variant="ghost" size="xs" render={<Link to="/audit" />}>
                  Full audit <ArrowRight className="size-3" />
                </Button>
              </CardHeader>
              <CardContent className="space-y-1 pt-0">
                {(auditQuery.data ?? []).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start gap-2 border-b border-border py-1.5 last:border-0"
                  >
                    <span className="mt-0.5 shrink-0 font-mono text-[9px] tabular-nums text-muted-foreground">
                      {fmtDateTime(entry.timestamp)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs text-foreground">{entry.details || entry.action}</div>
                      <div className="font-mono text-[9px] text-muted-foreground">
                        {entry.action} · {entry.actor_name}
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <CalendarCheck className="size-4 text-muted-foreground" /> Punch feed
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 pt-0">
                {(overview?.recent_punches ?? []).map((punch) => (
                  <div
                    key={punch.id}
                    className="flex items-center justify-between gap-2 border-b border-border py-1.5 last:border-0"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs text-foreground">{punch.personnel_name}</div>
                      <div className="font-mono text-[9px] text-muted-foreground">
                        {punch.type} · {punch.method} · {teamName(punch.team_id)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-[9px] tabular-nums text-muted-foreground">
                        {fmtDateTime(punch.timestamp)}
                      </div>
                      {punch.offline_queued && <div className="text-[9px] text-amber-600">Offline replay</div>}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <TeamDialog
        open={teamDialogOpen}
        onOpenChange={setTeamDialogOpen}
        team={editingTeam}
        onSaved={invalidate}
      />
      <PersonDialog open={personDialogOpen} onOpenChange={setPersonDialogOpen} teams={teams} onSaved={invalidate} />

      <Dialog open={!!badgePerson} onOpenChange={(open) => !open && setBadgePerson(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Digital ERT pass</DialogTitle>
            <DialogDescription>Simulated QR credential for kiosk check-in.</DialogDescription>
          </DialogHeader>
          {badgePerson && (
            <div className="flex justify-center">
              <QrIdCard personnel={badgePerson} teamName={teamName(badgePerson.team_id)} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function EscalationPoliciesTab({ invalidate }: { invalidate: () => void }) {
  const [policies, setPolicies] = useState<EscalationPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<EscalationPolicy | null>(null);
  const [form, setForm] = useState<{
    name: string;
    description: string;
    defaultTimeoutMinutes: number;
    enabled: boolean;
    incidentPriorities: string[];
    steps: Array<{
      step: number;
      target: "TEAM_LEAD" | "IC" | "ALL_TEAMS" | "CUSTOM";
      targetTeamIds: string[];
      targetPersonnelIds: string[];
      timeoutMinutes: number;
      notifyVia: ("PUSH" | "SMS" | "EMAIL" | "VOICE")[];
    }>;
  }>({
    name: "",
    description: "",
    defaultTimeoutMinutes: 5,
    enabled: true,
    incidentPriorities: ["HIGH", "CRITICAL"],
    steps: [
      { step: 1, target: "TEAM_LEAD", targetTeamIds: [], targetPersonnelIds: [], timeoutMinutes: 5, notifyVia: ["PUSH", "VOICE"] },
      { step: 2, target: "IC", targetTeamIds: [], targetPersonnelIds: [], timeoutMinutes: 10, notifyVia: ["PUSH", "VOICE"] },
      { step: 3, target: "ALL_TEAMS", targetTeamIds: [], targetPersonnelIds: [], timeoutMinutes: 15, notifyVia: ["PUSH", "VOICE", "SMS"] },
    ],
  });

  const queryClient = useQueryClient();

  useEffect(() => {
    async function load() {
      try {
        const data = await apiGet<EscalationPolicy[]>("/escalation/policies");
        setPolicies(data);
      } catch (error) {
        console.error("Failed to load escalation policies:", error);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  function openCreate() {
    setForm({
      name: "",
      description: "",
      defaultTimeoutMinutes: 5,
      enabled: true,
      incidentPriorities: ["HIGH", "CRITICAL"],
      steps: [
        { step: 1, target: "TEAM_LEAD", targetTeamIds: [], targetPersonnelIds: [], timeoutMinutes: 5, notifyVia: ["PUSH", "VOICE"] },
        { step: 2, target: "IC", targetTeamIds: [], targetPersonnelIds: [], timeoutMinutes: 10, notifyVia: ["PUSH", "VOICE"] },
        { step: 3, target: "ALL_TEAMS", targetTeamIds: [], targetPersonnelIds: [], timeoutMinutes: 15, notifyVia: ["PUSH", "VOICE", "SMS"] },
      ],
    });
    setEditingPolicy(null);
    setDialogOpen(true);
  }

  function openEdit(policy: EscalationPolicy) {
    setEditingPolicy(policy);
    setForm({
      name: policy.name,
      description: policy.description,
      defaultTimeoutMinutes: policy.defaultTimeoutMinutes,
      enabled: policy.enabled,
      incidentPriorities: policy.incidentPriorities,
      steps: policy.steps.map((s) => ({
        step: s.step,
        target: s.target,
        targetTeamIds: s.targetTeamIds ?? [],
        targetPersonnelIds: s.targetPersonnelIds ?? [],
        timeoutMinutes: s.timeoutMinutes,
        notifyVia: s.notifyVia,
      })),
    });
    setDialogOpen(true);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    try {
      if (editingPolicy) {
        await apiPatch<EscalationPolicy>(`/escalation/policies/${editingPolicy.id}`, form);
        toast.success("Policy updated");
      } else {
        await apiPost<EscalationPolicy>("/escalation/policies", form);
        toast.success("Policy created");
      }
      setDialogOpen(false);
      setEditingPolicy(null);
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["escalation-policies"] });
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  async function handleDelete(policy: EscalationPolicy) {
    if (!window.confirm(`Delete policy "${policy.name}"?`)) return;
    try {
      await apiDelete(`/escalation/policies/${policy.id}`);
      toast.success("Policy deleted");
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["escalation-policies"] });
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  function addStep() {
    const nextStep = form.steps.length + 1;
    setForm({ ...form, steps: [...form.steps, { step: nextStep, target: "CUSTOM", targetTeamIds: [], targetPersonnelIds: [], timeoutMinutes: 5, notifyVia: ["PUSH"] }] });
  }

  function removeStep(index: number) {
    if (form.steps.length <= 1) return;
    setForm({ ...form, steps: form.steps.filter((_, i) => i !== index).map((s, i) => ({ ...s, step: i + 1 })) });
  }

  function moveStepUp(index: number) {
    if (index === 0) return;
    const steps = [...form.steps];
    [steps[index - 1], steps[index]] = [steps[index], steps[index - 1]];
    setForm({ ...form, steps: steps.map((s, i) => ({ ...s, step: i + 1 })) });
  }

  function moveStepDown(index: number) {
    if (index === form.steps.length - 1) return;
    const steps = [...form.steps];
    [steps[index], steps[index + 1]] = [steps[index + 1], steps[index]];
    setForm({ ...form, steps: steps.map((s, i) => ({ ...s, step: i + 1 })) });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading escalation policies
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Escalation Policies</h2>
          <p className="text-sm text-muted-foreground">Configure auto-escalation rules for unacknowledged alerts</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="size-3.5" /> New policy
        </Button>
      </div>

      {policies.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <ShieldAlert className="mx-auto size-10 text-muted-foreground" />
            <p className="mt-4 text-sm">No escalation policies configured. Create one to enable auto-escalation.</p>
            <Button variant="outline" className="mt-4" onClick={openCreate}>
              Create first policy
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {policies.map((policy) => (
            <Card key={policy.id} className={!policy.enabled ? "opacity-60" : ""}>
              <CardHeader className="flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    {policy.name}
                    {!policy.enabled && <Badge variant="secondary" className="ml-2">Disabled</Badge>}
                  </CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">{policy.description || "No description"}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={policy.enabled ? "default" : "secondary"}>
                    {policy.enabled ? "Enabled" : "Disabled"}
                  </Badge>
                  <Badge variant="outline">{policy.steps.length} steps</Badge>
                  <Badge variant="outline">Default: {policy.defaultTimeoutMinutes}min</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Incident Priorities</p>
                    <div className="flex flex-wrap gap-1">
                      {policy.incidentPriorities.map((p) => (
                        <Badge key={p} variant={p === "CRITICAL" ? "destructive" : p === "HIGH" ? "default" : "secondary"}>{p}</Badge>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Default Timeout</p>
                    <p className="font-mono text-lg">{policy.defaultTimeoutMinutes} minutes</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Status</p>
                    <Badge variant={policy.enabled ? "default" : "secondary"}>{policy.enabled ? "Active" : "Inactive"}</Badge>
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-sm font-medium text-foreground">Escalation Steps</h4>
                  {policy.steps.map((step) => (
                    <div key={step.step} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-muted/50 p-3">
                      <div className="flex items-center gap-3">
                        <Badge variant="outline" className="shrink-0">{step.step}</Badge>
                        <div>
                          <div className="flex items-center gap-1.5 text-sm">
                            <span className="font-medium">Target:</span>
                            <Badge variant={step.target === "TEAM_LEAD" ? "default" : step.target === "IC" ? "destructive" : step.target === "ALL_TEAMS" ? "secondary" : "outline"}>{step.target}</Badge>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Timeout: {step.timeoutMinutes} min
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>Notify: {step.notifyVia?.join(", ") || "PUSH, VOICE"}</span>
                        {step.targetTeamIds?.length && <span>Teams: {step.targetTeamIds.length}</span>}
                        {step.targetPersonnelIds?.length && <span>People: {step.targetPersonnelIds.length}</span>}
                      </div>
                    </div>
                  ))}
                </div>

                <DialogFooter className="pt-4">
                  <Button variant="outline" size="sm" onClick={() => openEdit(policy)}>
                    <Pencil className="size-3.5" /> Edit
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => handleDelete(policy)}>
                    <Trash2 className="size-3.5" /> Delete
                  </Button>
                </DialogFooter>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>{editingPolicy ? "Edit Policy" : "New Escalation Policy"}</DialogTitle>
            <DialogDescription>Configure auto-escalation rules for unacknowledged alerts</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="policy-name">Name</Label>
              <Input id="policy-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="policy-description">Description</Label>
              <Textarea id="policy-description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="policy-timeout">Default Timeout (minutes)</Label>
                <Input id="policy-timeout" type="number" min={1} max={1440} value={form.defaultTimeoutMinutes} onChange={(e) => setForm({ ...form, defaultTimeoutMinutes: Number(e.target.value) })} required />
              </div>
              <div className="space-y-1.5">
                <Label>Enabled</Label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
                  <span className="text-sm">Policy is active</span>
                </label>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Incident Priorities</Label>
              <div className="flex flex-wrap gap-2">
                {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((p) => (
                  <label key={p} className="inline-flex items-center gap-1.5 rounded border px-2 py-1 text-sm transition-colors hover:bg-muted/50">
                    <input type="checkbox" checked={form.incidentPriorities.includes(p)} onChange={(e) => setForm({ ...form, incidentPriorities: e.target.checked ? [...form.incidentPriorities, p] : form.incidentPriorities.filter((x) => x !== p) })} />
                    <span className={p === "CRITICAL" ? "text-red-600" : p === "HIGH" ? "text-amber-600" : p === "MEDIUM" ? "text-blue-600" : "text-slate-600"}>{p}</span>
                  </label>
                ))}
              </div>
            </div>

            <SectionTitle>Escalation Steps</SectionTitle>
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {form.steps.map((step, index) => (
                <div key={index} className="flex flex-col gap-2 rounded border border-border bg-muted/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Step {step.step}</span>
                    <div className="flex items-center gap-1">
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => moveStepUp(index)} disabled={index === 0}><ChevronUp className="size-3.5" /></Button>
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => moveStepDown(index)} disabled={index === form.steps.length - 1}><ChevronDown className="size-3.5" /></Button>
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeStep(index)} disabled={form.steps.length <= 1}><Trash2 className="size-3.5" /></Button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Target</Label>
                      <Select value={step.target} onValueChange={(v) => setForm({ ...form, steps: form.steps.map((s, i) => i === index ? { ...s, target: v as "TEAM_LEAD" | "IC" | "ALL_TEAMS" | "CUSTOM" } : s) })}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="TEAM_LEAD">Team Lead</SelectItem>
                          <SelectItem value="IC">Incident Commander</SelectItem>
                          <SelectItem value="ALL_TEAMS">All Teams</SelectItem>
                          <SelectItem value="CUSTOM">Custom</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Timeout (minutes)</Label>
                      <Input type="number" min={1} max={1440} value={step.timeoutMinutes} onChange={(e) => setForm({ ...form, steps: form.steps.map((s, i) => i === index ? { ...s, timeoutMinutes: Number(e.target.value) } : s) })} required />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Notify Via</Label>
                    <div className="flex flex-wrap gap-2">
                      {(["PUSH", "VOICE", "SMS", "EMAIL"] as const).map((n) => (
                        <label key={n} className="inline-flex items-center gap-1.5 rounded border px-2 py-1 text-sm transition-colors hover:bg-muted/50">
                          <input type="checkbox" checked={step.notifyVia?.includes(n)} onChange={(e) => setForm({ ...form, steps: form.steps.map((s, i) => i === index ? { ...s, notifyVia: e.target.checked ? [...(s.notifyVia ?? []), n] : (s.notifyVia ?? []).filter((x) => x !== n) } : s) })} />
                          <span className="text-sm">{n}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addStep}>
              <Plus className="size-3.5" /> Add Step
            </Button>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!form.name.trim() || form.steps.length === 0}>
                {editingPolicy ? "Save changes" : "Create policy"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
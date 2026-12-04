import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  CalendarDays,
  Clock,
  Edit,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { fmtDateTime } from "@/components/ops";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { apiErrorMessage, apiGet, apiPatch, apiPost } from "@/lib/api";
import type { Personnel, Shift, Site, TeamReadiness } from "@/lib/types";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  SCHEDULED: "secondary",
  ACTIVE: "default",
  COMPLETED: "outline",
  CANCELLED: "destructive",
};

interface ShiftFormState {
  name: string;
  code: string;
  description: string;
  site_id: string;
  team_id: string;
  start_time: string;
  end_time: string;
  timezone: string;
  assigned_personnel: string[];
}

const emptyShiftForm: ShiftFormState = {
  name: "",
  code: "",
  description: "",
  site_id: "NONE",
  team_id: "NONE",
  start_time: "",
  end_time: "",
  timezone: "UTC",
  assigned_personnel: [],
};

interface SiteFormState {
  name: string;
  code: string;
  description: string;
  address: string;
  timezone: string;
  active: boolean;
}

const emptySiteForm: SiteFormState = {
  name: "",
  code: "",
  description: "",
  address: "",
  timezone: "UTC",
  active: true,
};

function toLocalInput(iso: string): string {
  const date = parseISO(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ShiftTable({
  shifts,
  teams,
  sites,
  onEdit,
  onHandover,
}: {
  shifts: Shift[];
  teams: TeamReadiness[];
  sites: Site[];
  onEdit: (shift: Shift) => void;
  onHandover: (shift: Shift) => void;
}) {
  const teamName = (id: string | null) => teams.find((t) => t.team.id === id)?.team.name ?? "—";
  const siteName = (id: string | null) => sites.find((s) => s.id === id)?.name ?? "—";

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Shift</TableHead>
          <TableHead>Window</TableHead>
          <TableHead>Team</TableHead>
          <TableHead>Site</TableHead>
          <TableHead>Crew</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {shifts.map((shift) => (
          <TableRow key={shift.id}>
            <TableCell>
              <div className="text-xs font-medium text-foreground">{shift.name}</div>
              <div className="font-mono text-[10px] text-muted-foreground">{shift.code}</div>
            </TableCell>
            <TableCell className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {format(parseISO(shift.start_time), "d MMM HH:mm")} → {format(parseISO(shift.end_time), "d MMM HH:mm")}
            </TableCell>
            <TableCell className="text-xs text-muted-foreground">{teamName(shift.team_id)}</TableCell>
            <TableCell className="text-xs text-muted-foreground">{siteName(shift.site_id)}</TableCell>
            <TableCell className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {shift.assigned_personnel.length}
            </TableCell>
            <TableCell>
              <Badge variant={STATUS_VARIANT[shift.status] ?? "secondary"}>{shift.status}</Badge>
            </TableCell>
            <TableCell className="text-right">
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon-sm" title="Edit shift" onClick={() => onEdit(shift)}>
                  <Edit className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  title="Handover"
                  onClick={() => onHandover(shift)}
                  disabled={shift.assigned_personnel.length === 0}
                >
                  <RotateCcw className="size-3.5" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
        {shifts.length === 0 && (
          <TableRow>
            <TableCell colSpan={7} className="py-12 text-center text-xs text-muted-foreground">
              No shifts match these filters.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

export default function Shifts() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("all");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [teamFilter, setTeamFilter] = useState("ALL");
  const [siteFilter, setSiteFilter] = useState("ALL");

  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [shiftForm, setShiftForm] = useState<ShiftFormState>(emptyShiftForm);
  const [shiftSaving, setShiftSaving] = useState(false);

  const [handoverShift, setHandoverShift] = useState<Shift | null>(null);
  const [outgoingId, setOutgoingId] = useState("");
  const [incomingId, setIncomingId] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");
  const [handoverSaving, setHandoverSaving] = useState(false);

  const [siteDialogOpen, setSiteDialogOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [siteForm, setSiteForm] = useState<SiteFormState>(emptySiteForm);
  const [siteSaving, setSiteSaving] = useState(false);

  const shiftsQuery = useQuery({
    queryKey: ["shifts", "all"],
    queryFn: () => apiGet<Shift[]>("/shifts?limit=200"),
  });
  const upcomingQuery = useQuery({
    queryKey: ["shifts", "upcoming"],
    queryFn: () => apiGet<Shift[]>("/shifts/upcoming?hours=48"),
    refetchInterval: 60_000,
  });
  const handoverDueQuery = useQuery({
    queryKey: ["shifts", "handover-due"],
    queryFn: () => apiGet<Shift[]>("/shifts/handover-due"),
    refetchInterval: 60_000,
  });
  const sitesQuery = useQuery({
    queryKey: ["sites"],
    queryFn: () => apiGet<Site[]>("/shifts/sites?active_only=false"),
  });
  const teamsQuery = useQuery({
    queryKey: ["teams"],
    queryFn: () => apiGet<TeamReadiness[]>("/teams"),
  });
  const personnelQuery = useQuery({
    queryKey: ["personnel"],
    queryFn: () => apiGet<Personnel[]>("/personnel"),
  });

  const shifts = shiftsQuery.data ?? [];
  const sites = sitesQuery.data ?? [];
  const teams = teamsQuery.data ?? [];
  const personnel = (personnelQuery.data ?? []).filter((p) => p.active);

  const filteredShifts = useMemo(
    () =>
      shifts.filter(
        (s) =>
          (statusFilter === "ALL" || s.status === statusFilter) &&
          (teamFilter === "ALL" || s.team_id === teamFilter) &&
          (siteFilter === "ALL" || s.site_id === siteFilter),
      ),
    [shifts, statusFilter, teamFilter, siteFilter],
  );

  const counts = useMemo(
    () => ({
      active: shifts.filter((s) => s.status === "ACTIVE").length,
      scheduled: shifts.filter((s) => s.status === "SCHEDULED").length,
      upcoming: upcomingQuery.data?.length ?? 0,
      handoverDue: handoverDueQuery.data?.length ?? 0,
    }),
    [shifts, upcomingQuery.data, handoverDueQuery.data],
  );

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["shifts"] });
    void queryClient.invalidateQueries({ queryKey: ["sites"] });
    void queryClient.invalidateQueries({ queryKey: ["personnel"] });
    void queryClient.invalidateQueries({ queryKey: ["audit"] });
  }

  function openCreate() {
    setEditingShift(null);
    setShiftForm(emptyShiftForm);
    setShiftDialogOpen(true);
  }

  function openEdit(shift: Shift) {
    setEditingShift(shift);
    setShiftForm({
      name: shift.name,
      code: shift.code,
      description: shift.description,
      site_id: shift.site_id ?? "NONE",
      team_id: shift.team_id ?? "NONE",
      start_time: toLocalInput(shift.start_time),
      end_time: toLocalInput(shift.end_time),
      timezone: shift.timezone,
      assigned_personnel: shift.assigned_personnel,
    });
    setShiftDialogOpen(true);
  }

  function openHandover(shift: Shift) {
    setHandoverShift(shift);
    setOutgoingId(shift.assigned_personnel[0] ?? "");
    setIncomingId("");
    setHandoverNotes("");
  }

  function openSiteCreate() {
    setEditingSite(null);
    setSiteForm(emptySiteForm);
    setSiteDialogOpen(true);
  }

  function openSiteEdit(site: Site) {
    setEditingSite(site);
    setSiteForm({
      name: site.name,
      code: site.code,
      description: site.description,
      address: site.address ?? "",
      timezone: site.timezone,
      active: site.active ?? true,
    });
    setSiteDialogOpen(true);
  }

  const shiftMutation = useMutation({
    mutationFn: async () => {
      const body = {
        name: shiftForm.name.trim(),
        code: shiftForm.code.trim().toUpperCase(),
        description: shiftForm.description.trim(),
        site_id: shiftForm.site_id === "NONE" ? null : shiftForm.site_id,
        team_id: shiftForm.team_id === "NONE" ? null : shiftForm.team_id,
        start_time: new Date(shiftForm.start_time).toISOString(),
        end_time: new Date(shiftForm.end_time).toISOString(),
        timezone: shiftForm.timezone || "UTC",
        assigned_personnel: shiftForm.assigned_personnel,
      };
      if (editingShift) {
        return apiPatch<Shift>(`/shifts/${editingShift.id}`, body);
      }
      return apiPost<Shift>("/shifts", body);
    },
    onSuccess: () => {
      toast.success(editingShift ? "Shift updated" : "Shift created");
      setShiftDialogOpen(false);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const siteMutation = useMutation({
    mutationFn: async () => {
      if (editingSite) {
        return apiPatch<Site>(`/shifts/sites/${editingSite.id}`, siteForm);
      }
      return apiPost<Site>("/shifts/sites", siteForm);
    },
    onSuccess: () => {
      toast.success(editingSite ? "Site updated" : "Site created");
      setSiteDialogOpen(false);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const handoverMutation = useMutation({
    mutationFn: () =>
      apiPost(`/shifts/${handoverShift!.id}/handover`, {
        shift_id: handoverShift!.id,
        outgoing_personnel_id: outgoingId,
        incoming_personnel_id: incomingId || null,
        notes: handoverNotes.trim(),
      }),
    onSuccess: () => {
      toast.success("Handover recorded");
      setHandoverShift(null);
      invalidate();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const handoverCandidates = handoverShift
    ? personnel.filter((p) => handoverShift.assigned_personnel.includes(p.id))
    : [];

  return (
    <AppShell
      title="Shift management"
      subtitle="Schedule coverage windows, assign crews, and record shift handovers."
      actions={
        <>
          <Button variant="outline" size="sm" onClick={openSiteCreate}>
            <MapPin className="size-3.5" /> New site
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-3.5" /> New shift
          </Button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
        {[
          { label: "Active now", value: counts.active, icon: Clock },
          { label: "Scheduled", value: counts.scheduled, icon: CalendarDays },
          { label: "Upcoming 48h", value: counts.upcoming, icon: CalendarDays },
          { label: "Handover due", value: counts.handoverDue, icon: RotateCcw },
        ].map((item) => (
          <div key={item.label} className="bg-card px-3 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-muted-foreground">{item.label}</span>
              <item.icon className="size-3.5 text-muted-foreground" />
            </div>
            <div className="mt-1 font-mono text-xl font-medium tabular-nums text-foreground">{item.value}</div>
          </div>
        ))}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all">All shifts</TabsTrigger>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="handover">Handover due</TabsTrigger>
          <TabsTrigger value="sites">Sites</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="mt-4">
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px]">Status</Label>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger size="sm" className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All</SelectItem>
                      <SelectItem value="SCHEDULED">Scheduled</SelectItem>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="COMPLETED">Completed</SelectItem>
                      <SelectItem value="CANCELLED">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Team</Label>
                  <Select value={teamFilter} onValueChange={setTeamFilter}>
                    <SelectTrigger size="sm" className="w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All teams</SelectItem>
                      {teams.map((entry) => (
                        <SelectItem key={entry.team.id} value={entry.team.id}>
                          {entry.team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Site</Label>
                  <Select value={siteFilter} onValueChange={setSiteFilter}>
                    <SelectTrigger size="sm" className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All sites</SelectItem>
                      {sites.map((site) => (
                        <SelectItem key={site.id} value={site.id}>
                          {site.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <ShiftTable
                shifts={filteredShifts}
                teams={teams}
                sites={sites}
                onEdit={openEdit}
                onHandover={openHandover}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="upcoming" className="mt-4">
          <Card>
            <CardContent className="p-0">
              <ShiftTable
                shifts={upcomingQuery.data ?? []}
                teams={teams}
                sites={sites}
                onEdit={openEdit}
                onHandover={openHandover}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="handover" className="mt-4">
          <div className="space-y-3">
            {(handoverDueQuery.data ?? []).length === 0 && (
              <Card>
                <CardContent className="py-12 text-center text-xs text-muted-foreground">
                  No shifts ending in the next 2 hours — nothing needs handover.
                </CardContent>
              </Card>
            )}
            {(handoverDueQuery.data ?? []).map((shift) => (
              <Card key={shift.id} className="border-l-4 border-l-amber-500">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{shift.name}</span>
                      <Badge variant="destructive">Ends {format(parseISO(shift.end_time), "HH:mm")}</Badge>
                      <Badge variant="outline">{shift.assigned_personnel.length} assigned</Badge>
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {fmtDateTime(shift.start_time)} → {fmtDateTime(shift.end_time)}
                    </div>
                  </div>
                  <Button size="sm" onClick={() => openHandover(shift)}>
                    <RotateCcw className="size-3.5" /> Initiate handover
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="sites" className="mt-4">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Site</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Timezone</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sites.map((site) => (
                    <TableRow key={site.id}>
                      <TableCell>
                        <div className="text-xs font-medium text-foreground">{site.name}</div>
                        <div className="max-w-64 truncate text-[10px] text-muted-foreground">{site.address || site.description}</div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">{site.code}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{site.timezone}</TableCell>
                      <TableCell>
                        <Badge variant={site.active ? "default" : "secondary"}>{site.active ? "Active" : "Inactive"}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon-sm" title="Edit site" onClick={() => openSiteEdit(site)}>
                          <Edit className="size-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {sites.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-12 text-center text-xs text-muted-foreground">
                        No sites configured yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Shift create/edit */}
      <Dialog open={shiftDialogOpen} onOpenChange={setShiftDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingShift ? "Edit shift" : "New shift"}</DialogTitle>
            <DialogDescription>Define the coverage window and assign crew members.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              shiftMutation.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Name</Label>
                <Input value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} required />
              </div>
              <div className="space-y-1.5">
                <Label>Code</Label>
                <Input
                  maxLength={10}
                  value={shiftForm.code}
                  onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value.toUpperCase() })}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea rows={2} value={shiftForm.description} onChange={(e) => setShiftForm({ ...shiftForm, description: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Starts</Label>
                <Input
                  type="datetime-local"
                  value={shiftForm.start_time}
                  onChange={(e) => setShiftForm({ ...shiftForm, start_time: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Ends</Label>
                <Input
                  type="datetime-local"
                  value={shiftForm.end_time}
                  onChange={(e) => setShiftForm({ ...shiftForm, end_time: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Team</Label>
                <Select value={shiftForm.team_id} onValueChange={(v) => setShiftForm({ ...shiftForm, team_id: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="No team" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">No team</SelectItem>
                    {teams.map((entry) => (
                      <SelectItem key={entry.team.id} value={entry.team.id}>
                        {entry.team.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Site</Label>
                <Select value={shiftForm.site_id} onValueChange={(v) => setShiftForm({ ...shiftForm, site_id: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="No site" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">No site</SelectItem>
                    {sites.map((site) => (
                      <SelectItem key={site.id} value={site.id}>
                        {site.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Timezone</Label>
                <Input value={shiftForm.timezone} onChange={(e) => setShiftForm({ ...shiftForm, timezone: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <Users className="size-3.5" /> Assigned personnel
              </Label>
              <div className="max-h-44 space-y-0.5 overflow-y-auto rounded border border-border p-1.5">
                {personnel.map((person) => (
                  <label
                    key={person.id}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-slate-100"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-3.5"
                        checked={shiftForm.assigned_personnel.includes(person.id)}
                        onChange={(e) =>
                          setShiftForm({
                            ...shiftForm,
                            assigned_personnel: e.target.checked
                              ? [...shiftForm.assigned_personnel, person.id]
                              : shiftForm.assigned_personnel.filter((id) => id !== person.id),
                          })
                        }
                      />
                      <span className="truncate text-xs text-foreground">{person.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-muted-foreground">{person.employee_code}</span>
                  </label>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShiftDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={shiftMutation.isPending || !shiftForm.name.trim() || !shiftForm.start_time || !shiftForm.end_time}>
                {shiftMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                {editingShift ? "Save changes" : "Create shift"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Handover */}
      <Dialog open={!!handoverShift} onOpenChange={(open) => !open && setHandoverShift(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Shift handover</DialogTitle>
            <DialogDescription>
              {handoverShift?.name} · ends {handoverShift ? format(parseISO(handoverShift.end_time), "d MMM HH:mm") : ""}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handoverMutation.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label>Outgoing personnel</Label>
              <Select value={outgoingId} onValueChange={setOutgoingId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select outgoing" />
                </SelectTrigger>
                <SelectContent>
                  {handoverCandidates.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name} ({person.employee_code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Incoming personnel (optional)</Label>
              <Select value={incomingId || "NONE"} onValueChange={(v) => setIncomingId(v === "NONE" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="None — shift ending" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">None — shift ending</SelectItem>
                  {personnel
                    .filter((p) => p.id !== outgoingId)
                    .map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.name} ({person.employee_code})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea rows={3} value={handoverNotes} onChange={(e) => setHandoverNotes(e.target.value)} placeholder="Ongoing issues, pending tasks…" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setHandoverShift(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={handoverMutation.isPending || !outgoingId}>
                {handoverMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                Complete handover
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Site create/edit */}
      <Dialog open={siteDialogOpen} onOpenChange={setSiteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingSite ? "Edit site" : "New site"}</DialogTitle>
            <DialogDescription>Sites group shifts and coverage areas.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              siteMutation.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Name</Label>
                <Input value={siteForm.name} onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })} required />
              </div>
              <div className="space-y-1.5">
                <Label>Code</Label>
                <Input
                  maxLength={10}
                  value={siteForm.code}
                  onChange={(e) => setSiteForm({ ...siteForm, code: e.target.value.toUpperCase() })}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Address</Label>
              <Input value={siteForm.address} onChange={(e) => setSiteForm({ ...siteForm, address: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea rows={2} value={siteForm.description} onChange={(e) => setSiteForm({ ...siteForm, description: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Timezone</Label>
              <Input value={siteForm.timezone} onChange={(e) => setSiteForm({ ...siteForm, timezone: e.target.value })} />
            </div>
            {editingSite && (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  className="size-3.5"
                  checked={siteForm.active}
                  onChange={(e) => setSiteForm({ ...siteForm, active: e.target.checked })}
                />
                Site is active
              </label>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSiteDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={siteMutation.isPending || !siteForm.name.trim() || !siteForm.code.trim()}>
                {siteMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                {editingSite ? "Save changes" : "Create site"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

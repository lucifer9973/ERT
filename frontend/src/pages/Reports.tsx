import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  FileText,
  Users,
  AlertTriangle,
  RefreshCw,
  CalendarDays,
  FileSpreadsheet,
  FileType,
  BarChart2,
  Printer,
} from "lucide-react";
import { format, subDays, startOfDay, endOfDay } from "date-fns";

import { AppShell } from "@/components/AppShell";
import { fmtDateTime } from "@/components/ops";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";

import { jsPDF } from "jspdf";
import "jspdf-autotable";
import * as XLSX from "xlsx";

export default function Reports() {
  const [filters, setFilters] = useState<{
    dateFrom: Date | null;
    dateTo: Date | null;
    teamId: string;
    personnelId: string;
    incidentId: string;
    alertStatus: string;
    punchType: string;
  }>({
    dateFrom: subDays(new Date(), 30),
    dateTo: new Date(),
    teamId: "ALL",
    personnelId: "ALL",
    incidentId: "ALL",
    alertStatus: "ALL",
    punchType: "ALL",
  });
  const [activeTab, setActiveTab] = useState("attendance");
  const [exporting, setExporting] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const personnelQuery = useQuery({
    queryKey: ["personnel"],
    queryFn: () => apiGet<{ id: string; name: string; employee_code: string; team_id: string | null }[]>("/personnel"),
    staleTime: 5 * 60 * 1000,
  });

  const teamsQuery = useQuery({
    queryKey: ["teams"],
    queryFn: () => apiGet<Array<{ team: { id: string; name: string; code: string; ideal_headcount: number }; on_shift: number; ready: number; deployed: number; indicator: string }>>("/teams"),
    staleTime: 5 * 60 * 1000,
  });

  const incidentsQuery = useQuery({
    queryKey: ["incidents"],
    queryFn: () => apiGet<Array<{ id: string; ref: string; type: string; location: string; priority: string; status: string; created_at: string; created_by_name: string; target_mode: string; alert_count: number; ack_count: number; escalation_level: number; target_team_ids?: string[] }>>("/incidents"),
    staleTime: 5 * 60 * 1000,
  });

  const auditQuery = useQuery({
    queryKey: ["audit", "full"],
    queryFn: () => apiGet<Array<{ id: string; timestamp: string; actor_name: string; actor_id: string; actor_role: string; action: string; entity_type: string; entity_id: string; details: string | null }>>("/audit?limit=1000"),
    staleTime: 2 * 60 * 1000,
  });

  const punchesQuery = useQuery({
    queryKey: ["punches", "reports", filters.dateFrom, filters.dateTo],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.dateFrom) params.set("from", format(filters.dateFrom, "yyyy-MM-dd"));
      if (filters.dateTo) params.set("to", format(filters.dateTo, "yyyy-MM-dd"));
      if (filters.teamId !== "ALL") params.set("team_id", filters.teamId);
      if (filters.personnelId !== "ALL") params.set("personnel_id", filters.personnelId);
      if (filters.punchType !== "ALL") params.set("type", filters.punchType);
      return apiGet<Array<{ id: string; timestamp: string; personnel_name: string; personnel_code: string; team_name: string | null; team_id: string; type: string; method: string; offline_queued: boolean; personnel_id: string }>>(`/punch/events?${params.toString()}`);
    },
    enabled: !!filters.dateFrom && !!filters.dateTo,
  });

  const alertsQuery = useQuery({
    queryKey: ["alerts", "reports", filters.dateFrom, filters.dateTo],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.dateFrom) params.set("from", format(filters.dateFrom, "yyyy-MM-dd"));
      if (filters.dateTo) params.set("to", format(filters.dateTo, "yyyy-MM-dd"));
      if (filters.teamId !== "ALL") params.set("team_id", filters.teamId);
      if (filters.incidentId !== "ALL") params.set("incident_id", filters.incidentId);
      if (filters.alertStatus !== "ALL") params.set("state", filters.alertStatus.toLowerCase());
      return apiGet<Array<{ id: string; created_at: string; incident_ref: string; incident_type: string; priority: string; to_name: string; to_code: string; to_team: string | null; acknowledged: boolean; escalated: boolean; acknowledged_at: string | null; incident_id: string; team_id: string }>>(`/incidents/alerts?${params.toString()}`);
    },
    enabled: !!filters.dateFrom && !!filters.dateTo,
  });

  const personnel = personnelQuery.data ?? [];
  const teamReadiness = teamsQuery.data ?? [];
  const teams = teamReadiness.map((r) => r.team);
  const incidents = incidentsQuery.data ?? [];
  const auditEntries = auditQuery.data ?? [];
  const punches = punchesQuery.data ?? [];
  const alerts = alertsQuery.data ?? [];

  const filteredPunches = useMemo(() => {
    let result = punches;
    if (filters.teamId !== "ALL") result = result.filter((p) => p.team_id === filters.teamId);
    if (filters.personnelId !== "ALL") result = result.filter((p) => p.personnel_id === filters.personnelId);
    if (filters.punchType !== "ALL") result = result.filter((p) => p.type === filters.punchType);
    return result;
  }, [punches, filters]);

  const filteredAlerts = useMemo(() => {
    let result = alerts;
    if (filters.teamId !== "ALL") result = result.filter((a) => a.team_id === filters.teamId);
    if (filters.incidentId !== "ALL") result = result.filter((a) => a.incident_id === filters.incidentId);
    if (filters.alertStatus !== "ALL") result = result.filter((a) => (a.acknowledged ? "acked" : "unacked") === filters.alertStatus);
    return result;
  }, [alerts, filters]);

  const filteredIncidents = useMemo(() => {
    let result = incidents;
    if (filters.teamId !== "ALL") result = result.filter((i) => i.target_team_ids?.includes(filters.teamId) || i.target_mode === "ALL");
    if (filters.incidentId !== "ALL") result = result.filter((i) => i.id === filters.incidentId);
    return result;
  }, [incidents, filters]);

  const filteredAudit = useMemo(() => {
    let result = auditQuery.data ?? [];
    const from = filters.dateFrom ? startOfDay(filters.dateFrom).getTime() : -Infinity;
    const to = filters.dateTo ? endOfDay(filters.dateTo).getTime() : Infinity;
    result = result.filter((e) => {
      const ts = new Date(e.timestamp).getTime();
      return ts >= from && ts <= to;
    });
    if (filters.personnelId !== "ALL") result = result.filter((e) => e.actor_id === filters.personnelId);
    return result;
  }, [auditQuery.data, filters]);

  const attendanceStats = useMemo(() => ({
    inCount: filteredPunches.filter((p) => p.type === "IN").length,
    outCount: filteredPunches.filter((p) => p.type === "OUT").length,
    uniquePersonnel: new Set(filteredPunches.map((p) => p.personnel_id)).size,
    totalEvents: filteredPunches.length,
  }), [filteredPunches]);

  const incidentStats = useMemo(() => ({
    total: filteredIncidents.length,
    active: filteredIncidents.filter((i) => i.status === "ACTIVE").length,
    escalated: filteredIncidents.filter((i) => i.status === "ESCALATED").length,
    resolved: filteredIncidents.filter((i) => i.status === "RESOLVED").length,
  }), [filteredIncidents]);

  const alertStats = useMemo(() => ({
    total: filteredAlerts.length,
    acknowledged: filteredAlerts.filter((a) => a.acknowledged).length,
    unacknowledged: filteredAlerts.filter((a) => !a.acknowledged).length,
    escalated: filteredAlerts.filter((a) => a.escalated).length,
  }), [filteredAlerts]);

  function exportToCSV(data: any[], filename: string, headers: string[]) {
    const csv = [headers.join(","), ...data.map((row) => headers.map((h) => { const val = row[h]; return typeof val === "string" && val.includes(",") ? `"${val}"` : val; }).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportToExcel(data: any[], filename: string, sheetName: string) {
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, filename);
  }

  function exportToPDF(data: any[], filename: string, title: string, columns: { header: string; dataKey: string }[]) {
    const doc = new jsPDF("landscape", "mm", "a4");
    doc.setFontSize(16);
    doc.text(title, 14, 16);
    doc.setFontSize(10);
    doc.text(`Generated: ${format(new Date(), "dd MMM yyyy HH:mm")}`, 14, 22);
    doc.text(`Records: ${data.length}`, 14, 28);
    (doc as any).autoTable({
      startY: 32,
      head: [columns.map((c) => c.header)],
      body: data.map((row) => columns.map((c) => row[c.dataKey] ?? "")),
      styles: { fontSize: 7, cellPadding: 2 },
      headStyles: { fillColor: [220, 38, 38] },
      alternateRowStyles: { fillColor: [249, 250, 251] },
    });
    doc.save(filename);
  }

  function getReportData(tab: string) {
    switch (tab) {
      case "attendance":
        return filteredPunches.map((p) => ({
          timestamp: fmtDateTime(p.timestamp),
          personnel: p.personnel_name,
          code: p.personnel_code,
          team: p.team_name ?? "Unassigned",
          type: p.type,
          method: p.method,
          offline: p.offline_queued ? "Yes" : "No",
        }));
      case "incidents":
        return filteredIncidents.map((i) => ({
          ref: i.ref,
          type: i.type,
          location: i.location,
          priority: i.priority,
          status: i.status,
          created: fmtDateTime(i.created_at),
          createdBy: i.created_by_name,
          targetMode: i.target_mode,
          alerts: i.alert_count,
          acknowledged: i.ack_count,
          escalationLevel: i.escalation_level,
        }));
      case "alerts":
        return filteredAlerts.map((a) => ({
          timestamp: fmtDateTime(a.created_at),
          incident: a.incident_ref,
          type: a.incident_type,
          priority: a.priority,
          recipient: a.to_name,
          team: a.to_team ?? "N/A",
          status: a.acknowledged ? "Acknowledged" : "Pending",
          escalated: a.escalated ? "Yes" : "No",
          ackTime: a.acknowledged_at ? fmtDateTime(a.acknowledged_at) : "—",
        }));
      case "audit":
        return filteredAudit.map((e) => ({
          timestamp: fmtDateTime(e.timestamp),
          actor: e.actor_name,
          role: e.actor_role.replaceAll("_", " ").toLowerCase(),
          action: e.action.replaceAll("_", " ").toLowerCase(),
          entity: e.entity_type,
          entityId: e.entity_id,
          details: e.details,
        }));
      case "readiness":
        return [];
      default:
        return [];
    }
  }

  async function fetchReadinessData(): Promise<Array<{
    team: string;
    code: string;
    ideal: number;
    onShift: number;
    ready: number;
    deployed: number;
    status: string;
  }>> {
    const { apiGet } = await import("@/lib/api");
    const data = await apiGet<Array<{ team: { name: string; code: string; ideal_headcount: number }; on_shift: number; ready: number; deployed: number; indicator: string }>>(`/teams`);
    return (data ?? []).map((r) => ({
      team: r.team.name,
      code: r.team.code,
      ideal: r.team.ideal_headcount,
      onShift: r.on_shift,
      ready: r.ready,
      deployed: r.deployed,
      status: r.indicator,
    }));
  }

  async function handleExport(fmt: "csv" | "excel" | "pdf") {
    setExporting(true);
    try {
      const baseName = `ERT_${activeTab}_report_${format(new Date(), "yyyyMMdd_HHmmss")}`;

      if (activeTab === "readiness") {
        const readinessData = await fetchReadinessData();
        if (fmt === "csv") {
          await exportToCSV(readinessData, `${baseName}.csv`, ["team", "code", "ideal", "onShift", "ready", "deployed", "status"]);
        } else if (fmt === "excel") {
          await exportToExcel(readinessData, `${baseName}.xlsx`, "Team Readiness");
        } else {
          await exportToPDF(readinessData, `${baseName}.pdf`, "Team Readiness Report", [
            { header: "Team", dataKey: "team" },
            { header: "Code", dataKey: "code" },
            { header: "Ideal", dataKey: "ideal" },
            { header: "On Shift", dataKey: "onShift" },
            { header: "Ready", dataKey: "ready" },
            { header: "Deployed", dataKey: "deployed" },
            { header: "Status", dataKey: "status" },
          ]);
        }
        return;
      }

      const data = getReportData(activeTab);

      if (fmt === "csv") {
        const headers = Object.keys(data[0] ?? {});
        await exportToCSV(data, `${baseName}.csv`, headers);
      } else if (fmt === "excel") {
        await exportToExcel(data, `${baseName}.xlsx`, activeTab.charAt(0).toUpperCase() + activeTab.slice(1));
      } else {
        const title = `${activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} Report`;
        const columns = Object.keys(data[0] ?? {}).map((k) => ({ header: k.charAt(0).toUpperCase() + k.slice(1), dataKey: k }));
        await exportToPDF(data, `${baseName}.pdf`, title, columns);
      }
    } catch (error) {
      console.error("Export failed:", error);
      alert("Export failed. Check console for details.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <AppShell
      title="Reports & Exports"
      subtitle="Generate, preview, and export attendance, incident, alert, audit, and readiness reports."
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-3.5" /> Print
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowPreview(true)}>
            <FileText className="size-3.5" /> Preview
          </Button>
          <Button size="sm" onClick={() => handleExport("csv")} disabled={exporting}>
            <FileSpreadsheet className="size-3.5" /> CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={() => handleExport("excel")} disabled={exporting}>
            <FileType className="size-3.5" /> Excel
          </Button>
          <Button size="sm" onClick={() => handleExport("pdf")} disabled={exporting}>
            <FileText className="size-3.5" /> PDF
          </Button>
        </>
      }
    >
      <div className="mb-6">
        <Card className="bg-muted">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="flex-1 min-w-[200px]">
                <Label className="text-xs font-medium text-muted-foreground">Date From</Label>
                <Input type="date" value={filters.dateFrom ? format(filters.dateFrom, "yyyy-MM-dd") : ""} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value ? new Date(e.target.value) : null })} className="mt-1.5" />
              </div>
              <div className="flex-1 min-w-[200px]">
                <Label className="text-xs font-medium text-muted-foreground">Date To</Label>
                <Input type="date" value={filters.dateTo ? format(filters.dateTo, "yyyy-MM-dd") : ""} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value ? new Date(e.target.value) : null })} className="mt-1.5" />
              </div>
              <div className="flex-1 min-w-[180px]">
                <Label className="text-xs font-medium text-muted-foreground">Team</Label>
                <Select value={filters.teamId} onValueChange={(v) => setFilters({ ...filters, teamId: v })} >
                  <SelectTrigger><SelectValue placeholder="All teams" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All teams</SelectItem>
                    {teams.map((t) => (<SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 min-w-[180px]">
                <Label className="text-xs font-medium text-muted-foreground">Personnel</Label>
                <Select value={filters.personnelId} onValueChange={(v) => setFilters({ ...filters, personnelId: v })} >
                  <SelectTrigger><SelectValue placeholder="All personnel" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All personnel</SelectItem>
                    {personnel.map((p) => (<SelectItem key={p.id} value={p.id}>{p.name} ({p.employee_code})</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 min-w-[160px]">
                <Label className="text-xs font-medium text-muted-foreground">Incident</Label>
                <Select value={filters.incidentId} onValueChange={(v) => setFilters({ ...filters, incidentId: v })} >
                  <SelectTrigger><SelectValue placeholder="All incidents" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All incidents</SelectItem>
                    {incidents.map((i) => (<SelectItem key={i.id} value={i.id}>{i.ref} — {i.type}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 min-w-[160px]">
                <Label className="text-xs font-medium text-muted-foreground">Alert Status</Label>
                <Select value={filters.alertStatus} onValueChange={(v) => setFilters({ ...filters, alertStatus: v })} >
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    <SelectItem value="acked">Acknowledged</SelectItem>
                    <SelectItem value="unacked">Unacknowledged</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 min-w-[160px]">
                <Label className="text-xs font-medium text-muted-foreground">Punch Type</Label>
                <Select value={filters.punchType} onValueChange={(v) => setFilters({ ...filters, punchType: v })} >
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    <SelectItem value="IN">Punch In</SelectItem>
                    <SelectItem value="OUT">Punch Out</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button variant="outline" size="sm" onClick={() => setFilters({ dateFrom: subDays(new Date(), 30), dateTo: new Date(), teamId: "ALL", personnelId: "ALL", incidentId: "ALL", alertStatus: "ALL", punchType: "ALL" })}>
                <RefreshCw className="size-3.5" /> Reset
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {activeTab === "attendance" && [
          { label: "Punch In", value: attendanceStats.inCount, color: "emerald" },
          { label: "Punch Out", value: attendanceStats.outCount, color: "slate" },
          { label: "Unique Personnel", value: attendanceStats.uniquePersonnel, color: "blue" },
          { label: "Total Events", value: attendanceStats.totalEvents, color: "signal" },
        ].map((stat) => (
          <Card key={stat.label} className="border-l-4 border-l-green-500">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-bold text-foreground">{stat.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
        {activeTab === "incidents" && [
          { label: "Active", value: incidentStats.active, color: "red" },
          { label: "Escalated", value: incidentStats.escalated, color: "amber" },
          { label: "Resolved", value: incidentStats.resolved, color: "emerald" },
          { label: "Total", value: incidentStats.total, color: "blue" },
        ].map((stat) => (
          <Card key={stat.label} className={cn("border-l-4", stat.color === "red" && "border-l-red-500", stat.color === "amber" && "border-l-amber-500", stat.color === "emerald" && "border-l-emerald-500", stat.color === "blue" && "border-l-blue-500")}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-bold text-foreground">{stat.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
        {activeTab === "alerts" && [
          { label: "Unacknowledged", value: alertStats.unacknowledged, color: "red" },
          { label: "Acknowledged", value: alertStats.acknowledged, color: "emerald" },
          { label: "Escalated", value: alertStats.escalated, color: "amber" },
          { label: "Total", value: alertStats.total, color: "blue" },
        ].map((stat) => (
          <Card key={stat.label} className={cn("border-l-4", stat.color === "red" && "border-l-red-500", stat.color === "amber" && "border-l-amber-500", stat.color === "emerald" && "border-l-emerald-500", stat.color === "blue" && "border-l-blue-500")}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-bold text-foreground">{stat.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
        {activeTab === "audit" && [
          { label: "Total Entries", value: filteredAudit.length, color: "blue" },
          { label: "Date Range", value: `${filters.dateFrom ? format(filters.dateFrom, "dd MMM") : "—"} – ${filters.dateTo ? format(filters.dateTo, "dd MMM") : "—"}`, color: "slate" },
        ].map((stat, i) => (
          <Card key={i} className={cn("border-l-4", stat.color === "blue" && "border-l-blue-500", stat.color === "slate" && "border-l-slate-500")}>
            <CardContent className="p-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                <p className="text-2xl font-bold text-foreground">{stat.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
        {activeTab === "readiness" && [
          { label: "Teams", value: teams.length },
          { label: "Ideal", value: teams.reduce((s, t) => s + t.ideal_headcount, 0) },
          { label: "On Shift", value: teams.reduce((s, t) => s + (teamReadiness.find((r) => r.team.id === t.id)?.on_shift ?? 0), 0) },
          { label: "Critical", value: teams.filter((t) => teamReadiness.find((r) => r.team.id === t.id)?.indicator === "CRITICAL").length },
        ].map((stat, i) => (
          <Card key={i} className="border-l-4 border-l-blue-500">
            <CardContent className="p-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                <p className="text-2xl font-bold text-foreground">{stat.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-4">
        <TabsList className="grid w-full grid-cols-5">
          {[
            { id: "attendance", label: "Attendance", icon: CalendarDays, count: attendanceStats.totalEvents },
            { id: "incidents", label: "Incidents", icon: AlertTriangle, count: incidentStats.total },
            { id: "alerts", label: "Alerts", icon: BarChart2, count: alertStats.total },
            { id: "audit", label: "Audit Trail", icon: FileText, count: filteredAudit.length },
            { id: "readiness", label: "Team Readiness", icon: Users, count: teams.length },
          ].map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              <tab.icon className="size-3.5 mr-1.5" />
              {tab.label}
              <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded">{tab.count}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="attendance" className="mt-4">
          <ScrollArea className="h-[600px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Personnel</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Offline</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPunches.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-[11px]">{fmtDateTime(p.timestamp)}</TableCell>
                    <TableCell><div className="font-medium">{p.personnel_name}</div><div className="text-xs text-muted-foreground">{p.personnel_code}</div></TableCell>
                    <TableCell className="font-mono text-[11px]">{p.personnel_code}</TableCell>
                    <TableCell className="text-sm">{p.team_name ?? "Unassigned"}</TableCell>
                    <TableCell><Badge variant={p.type === "IN" ? "default" : "secondary"}>{p.type}</Badge></TableCell>
                    <TableCell className="text-sm text-muted-foreground">{p.method}</TableCell>
                    <TableCell className="text-center">{p.offline_queued ? <Badge variant="secondary">Offline</Badge> : "—"}</TableCell>
                  </TableRow>
                ))}
                {filteredPunches.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">No attendance records match the current filters.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="incidents" className="mt-4">
          <ScrollArea className="h-[600px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ref</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Created By</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Alerts</TableHead>
                  <TableHead>Acked</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredIncidents.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-mono text-[11px] font-medium">{i.ref}</TableCell>
                    <TableCell className="text-sm">{i.type}</TableCell>
                    <TableCell className="text-sm">{i.location}</TableCell>
                    <TableCell><Badge variant={i.priority === "CRITICAL" ? "destructive" : i.priority === "HIGH" ? "default" : "secondary"}>{i.priority}</Badge></TableCell>
                    <TableCell><Badge variant={i.status === "ACTIVE" ? "default" : i.status === "ESCALATED" ? "destructive" : "secondary"}>{i.status}</Badge></TableCell>
                    <TableCell className="font-mono text-[11px]">{fmtDateTime(i.created_at)}</TableCell>
                    <TableCell className="text-sm">{i.created_by_name}</TableCell>
                    <TableCell className="text-sm">{i.target_mode}</TableCell>
                    <TableCell className="font-mono text-[11px] tabular-nums">{i.alert_count}</TableCell>
                    <TableCell className="font-mono text-[11px] tabular-nums">{i.ack_count}</TableCell>
                  </TableRow>
                ))}
                {filteredIncidents.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">No incidents match the current filters.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="alerts" className="mt-4">
          <ScrollArea className="h-[600px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Incident</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Escalated</TableHead>
                  <TableHead>Ack Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAlerts.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-[11px]">{fmtDateTime(a.created_at)}</TableCell>
                    <TableCell className="font-mono text-[11px]">{a.incident_ref}</TableCell>
                    <TableCell className="text-sm">{a.incident_type}</TableCell>
                    <TableCell><Badge variant={a.priority === "CRITICAL" ? "destructive" : a.priority === "HIGH" ? "default" : "secondary"}>{a.priority}</Badge></TableCell>
                    <TableCell><div className="font-medium">{a.to_name}</div><div className="text-xs text-muted-foreground">{a.to_code}</div></TableCell>
                    <TableCell className="text-sm text-muted-foreground">{a.to_team ?? "—"}</TableCell>
                    <TableCell><Badge variant={a.acknowledged ? "default" : "secondary"}>{a.acknowledged ? "Acknowledged" : "Pending"}</Badge></TableCell>
                    <TableCell className="text-center">{a.escalated ? <Badge variant="destructive">Yes</Badge> : "No"}</TableCell>
                    <TableCell className="font-mono text-[11px]">{a.acknowledged_at ? fmtDateTime(a.acknowledged_at) : "—"}</TableCell>
                  </TableRow>
                ))}
                {filteredAlerts.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="py-12 text-center text-muted-foreground">No alerts match the current filters.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="audit" className="mt-4">
          <ScrollArea className="h-[600px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Entity ID</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAudit.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-mono text-[10px]">{fmtDateTime(e.timestamp)}</TableCell>
                    <TableCell className="font-medium text-sm">{e.actor_name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{e.actor_role.replaceAll("_", " ").toLowerCase()}</TableCell>
                    <TableCell className="text-xs font-medium">{e.action.replaceAll("_", " ").toLowerCase()}</TableCell>
                    <TableCell className="font-mono text-[10px]">{e.entity_type}</TableCell>
                    <TableCell className="font-mono text-[10px] truncate max-w-[120px]">{e.entity_id}</TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[300px] truncate">{e.details || "—"}</TableCell>
                  </TableRow>
                ))}
                {filteredAudit.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">No audit entries match the current filters.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="readiness" className="mt-4">
          <ScrollArea className="h-[600px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Team</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Ideal</TableHead>
                  <TableHead>On Shift</TableHead>
                  <TableHead>Ready</TableHead>
                  <TableHead>Deployed</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>On Shift %</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {teams.map((team) => {
                  const readiness = teamReadiness.find((r) => r.team.id === team.id);
                  return (
                    <TableRow key={team.id}>
                      <TableCell className="font-medium">{team.name}</TableCell>
                      <TableCell className="font-mono text-[11px]">{team.code}</TableCell>
                      <TableCell className="font-mono tabular-nums">{team.ideal_headcount}</TableCell>
                      <TableCell className="font-mono tabular-nums">{teamReadiness.find((r) => r.team.id === team.id)?.on_shift ?? 0}</TableCell>
                      <TableCell className="font-mono tabular-nums">{teamReadiness.find((r) => r.team.id === team.id)?.ready ?? 0}</TableCell>
                      <TableCell className="font-mono tabular-nums">{teamReadiness.find((r) => r.team.id === team.id)?.deployed ?? 0}</TableCell>
                      <TableCell><Badge variant={teamReadiness.find((r) => r.team.id === team.id)?.indicator === "CRITICAL" ? "destructive" : teamReadiness.find((r) => r.team.id === team.id)?.indicator === "NON_IDEAL" ? "secondary" : "default"}>{teamReadiness.find((r) => r.team.id === team.id)?.indicator ?? "—"}</Badge></TableCell>
                      <TableCell className="font-mono tabular-nums text-right">{team.ideal_headcount > 0 ? Math.round((teamReadiness.find((r) => r.team.id === team.id)?.on_shift ?? 0) / team.ideal_headcount * 100) : 0}%</TableCell>
                    </TableRow>
                  );
                })}
                {teams.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">No teams configured.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </TabsContent>
      </Tabs>

      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-w-[90vw] max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Report Preview — {activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}</DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[70vh] p-4">
            <Table>
              <TableHeader>
                <TableRow>
                  {Object.keys(getReportData(activeTab)[0] ?? {}).map((k) => (
                    <TableHead key={k}>{k.charAt(0).toUpperCase() + k.slice(1)}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {getReportData(activeTab).slice(0, 50).map((row, i) => (
                  <TableRow key={i}>
                    {Object.values(row).map((v, j) => (
                      <TableCell key={j} className="text-xs">{String(v)}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {getReportData(activeTab).length > 50 && (
              <p className="mt-2 text-xs text-muted-foreground">Showing first 50 of {getReportData(activeTab).length} rows.</p>
            )}
          </ScrollArea>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPreview(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
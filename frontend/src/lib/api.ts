import type {
  Alert,
  AuditEntry,
  EscalationPolicy,
  Incident,
  Overview,
  Personnel,
  PunchEvent,
  PunchScanResult,
  Shift,
  ShiftHandover,
  Site,
  Team,
  TeamReadiness,
  User,
} from "@/lib/types";
import {
  MOCK_ALERTS,
  MOCK_AUDIT,
  MOCK_INCIDENTS,
  MOCK_PERSONAS,
  MOCK_PERSONNEL,
  MOCK_PUNCHES,
  MOCK_SHIFTS,
  MOCK_SITES,
  MOCK_TEAMS,
  mockUserForPersona,
} from "@/lib/mockData";

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    super(`Request failed with status ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

// --- In-memory mutable store ---
let teamsStore: Team[] = [...MOCK_TEAMS];
let personnelStore: Personnel[] = [...MOCK_PERSONNEL];
let incidentsStore: Incident[] = [...MOCK_INCIDENTS];
let alertsStore: Alert[] = [...MOCK_ALERTS];
let auditStore: AuditEntry[] = [...MOCK_AUDIT];
let shiftsStore: Shift[] = [...MOCK_SHIFTS];
let sitesStore: Site[] = [...MOCK_SITES];
let punchStore: PunchEvent[] = [...MOCK_PUNCHES];
let policiesStore: EscalationPolicy[] = [
  {
    id: "default",
    name: "Standard Escalation",
    description: "Default escalation: Team Lead → IC → All Teams",
    incidentPriorities: ["HIGH", "CRITICAL"],
    steps: [
      { step: 1, target: "TEAM_LEAD", timeoutMinutes: 5, notifyVia: ["PUSH", "VOICE"] },
      { step: 2, target: "IC", timeoutMinutes: 10, notifyVia: ["PUSH", "VOICE"] },
      { step: 3, target: "ALL_TEAMS", timeoutMinutes: 15, notifyVia: ["PUSH", "VOICE", "SMS"] },
    ],
    defaultTimeoutMinutes: 5,
    enabled: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];
const teamConfigs = new Map<string, Record<string, unknown>>();

const SESSION_KEY = "ert_mock_user";
function loadStoredUser(): User | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

let currentUser: User | null = typeof window !== "undefined" ? loadStoredUser() : null;

function delay(ms = 200) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const uid = () => `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const nowIso = () => new Date().toISOString();

const ON_SHIFT = new Set(["ON_SITE", "AVAILABLE", "DEPLOYED"]);
const PUNCHABLE_IN = new Set(["CHECKED_OUT", "OFF_DUTY"]);

function logAudit(action: string, entityType: string, entityId: string, details: string) {
  if (!currentUser) return;
  auditStore.unshift({
    id: uid(),
    timestamp: nowIso(),
    actor_id: currentUser.id,
    actor_name: currentUser.name,
    actor_role: currentUser.role,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  });
}

function teamReadiness(team: Team): TeamReadiness {
  const members = personnelStore.filter((p) => p.team_id === team.id && p.active);
  const on_shift = members.filter((p) => ON_SHIFT.has(p.presence)).length;
  const deployed = members.filter((p) => p.presence === "DEPLOYED").length;
  const ready = members.filter((p) => p.presence === "ON_SITE" || p.presence === "AVAILABLE").length;
  const indicator = on_shift >= team.ideal_headcount ? "IDEAL" : on_shift >= team.critical_min ? "NON_IDEAL" : "CRITICAL";
  return { team, on_shift, deployed, ready, indicator };
}

function withCounts(incident: Incident): Incident {
  const alerts = alertsStore.filter((a) => a.incident_id === incident.id);
  return {
    ...incident,
    alert_count: alerts.length,
    ack_count: alerts.filter((a) => a.acknowledged).length,
  };
}

function sortedIncidents() {
  return [...incidentsStore].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  await delay();

  const qIndex = path.indexOf("?");
  const base = qIndex === -1 ? path : path.slice(0, qIndex);
  const params = new URLSearchParams(qIndex === -1 ? "" : path.slice(qIndex + 1));
  const segments = base.split("/").filter(Boolean);
  const resource = segments[0];
  const rest = segments.slice(1);
  const method = init.method ?? "GET";
  const body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined;

  // ---- Auth ----
  if (resource === "auth") {
    const sub = rest[0];
    if (sub === "personas" && method === "GET") return MOCK_PERSONAS as unknown as T;
    if (sub === "login" && method === "POST") {
      const persona = MOCK_PERSONAS.find((p) => p.username === body?.username && p.pin === body?.pin);
      if (!persona) throw new ApiError(401, { detail: "Invalid username or PIN" });
      currentUser = mockUserForPersona(persona);
      logAudit("AUTH_LOGIN", "user", currentUser.id, `${currentUser.name} signed in`);
      return currentUser as unknown as T;
    }
    if (sub === "me" && method === "GET") {
      if (!currentUser) throw new ApiError(401, { detail: "Not authenticated" });
      return currentUser as unknown as T;
    }
    if (sub === "logout" && method === "POST") {
      currentUser = null;
      return { ok: true } as unknown as T;
    }
    throw new ApiError(404, { detail: "Not found" });
  }

  if (!currentUser) throw new ApiError(401, { detail: "Not authenticated" });

  // ---- Overview ----
  if (resource === "overview" && method === "GET") {
    const counts: Record<string, number> = {};
    for (const p of PRESENCE_LIST) counts[p] = personnelStore.filter((x) => x.presence === p).length;
    const active = incidentsStore.filter((i) => i.status === "ACTIVE" || i.status === "ESCALATED");
    const today = new Date().toISOString().slice(0, 10);
    const overview: Overview = {
      server_time: nowIso(),
      presence_counts: counts,
      readiness: teamsStore.map(teamReadiness),
      active_incidents: active.map(withCounts),
      incidents_open: active.length,
      alerts_unacked: alertsStore.filter((a) => !a.acknowledged).length,
      checked_in_today: punchStore.filter((p) => p.type === "IN" && p.timestamp.slice(0, 10) === today).length,
      recent_audit: auditStore.slice(0, 12),
      recent_punches: [...punchStore].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 10),
    };
    return overview as unknown as T;
  }

  // ---- Teams ----
  if (resource === "teams") {
    const id = rest[0];
    if (!id && method === "GET") return teamsStore.map(teamReadiness) as unknown as T;
    if (!id && method === "POST") {
      const team: Team = {
        id: uid(),
        name: body.name,
        code: String(body.code ?? "").toUpperCase(),
        description: body.description ?? "",
        icon: body.icon ?? "Users",
        color: body.color ?? "#38BDF8",
        ideal_headcount: body.ideal_headcount ?? 4,
        critical_min: body.critical_min ?? 2,
        status_note: body.status_note ?? null,
        active: body.active ?? true,
        order: teamsStore.length,
        created_at: nowIso(),
      };
      teamsStore.push(team);
      logAudit("TEAM_CREATE", "team", team.id, `Team '${team.name}' (${team.code}) created`);
      return teamReadiness(team) as unknown as T;
    }
    const team = teamsStore.find((t) => t.id === id);
    if (!team) throw new ApiError(404, { detail: "Team not found" });
    if (method === "GET") return teamReadiness(team) as unknown as T;
    if (method === "PATCH") {
      Object.assign(team, body);
      if (body.code) team.code = String(body.code).toUpperCase();
      logAudit("TEAM_UPDATE", "team", team.id, `Team '${team.name}' updated`);
      return teamReadiness(team) as unknown as T;
    }
    if (method === "DELETE") {
      team.active = false;
      return teamReadiness(team) as unknown as T;
    }
  }

  // ---- Personnel ----
  if (resource === "personnel") {
    const id = rest[0];
    const sub = rest[1];

    if (!id && method === "GET") {
      let list = [...personnelStore];
      const teamId = params.get("team_id");
      const presence = params.get("presence");
      const q = params.get("q")?.toLowerCase();
      if (teamId) list = list.filter((p) => p.team_id === teamId);
      if (presence) list = list.filter((p) => p.presence === presence);
      if (q) list = list.filter((p) => p.name.toLowerCase().includes(q) || p.employee_code.toLowerCase().includes(q));
      return list.sort((a, b) => a.name.localeCompare(b.name)) as unknown as T;
    }
    if (!id && method === "POST") {
      const codes = personnelStore.map((p) => parseInt(p.employee_code.split("-")[1] ?? "0", 10)).filter((n) => !Number.isNaN(n));
      const person: Personnel = {
        id: uid(),
        name: body.name,
        employee_code: `ERT-${String(Math.max(0, ...codes) + 1).padStart(4, "0")}`,
        team_id: body.team_id ?? null,
        role_title: body.role_title ?? "ERT Responder",
        phone: body.phone ?? "",
        email: body.email ?? "",
        presence: "CHECKED_OUT",
        skills: body.skills ?? [],
        active: true,
        last_punch_at: null,
      };
      personnelStore.push(person);
      logAudit("PERSONNEL_CREATE", "personnel", person.id, `${person.name} (${person.employee_code}) added`);
      return person as unknown as T;
    }

    const person = personnelStore.find((p) => p.id === id);
    if (!person) throw new ApiError(404, { detail: "Personnel not found" });

    if (sub === "punches" && method === "GET") {
      return punchStore
        .filter((p) => p.personnel_id === id)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .slice(0, 50) as unknown as T;
    }
    if (method === "GET") return person as unknown as T;
    if (method === "PATCH") {
      const hadPresence = person.presence;
      Object.assign(person, body);
      if (body.presence && body.presence !== hadPresence) {
        logAudit("PRESENCE_SET", "personnel", person.id, `${person.name} presence set to ${person.presence}`);
      } else {
        logAudit("PERSONNEL_UPDATE", "personnel", person.id, `${person.name} updated`);
      }
      return person as unknown as T;
    }
  }

  // ---- Punch ----
  if (resource === "punch") {
    const sub = rest[0];
    if (sub === "scan" && method === "POST") {
      const code = String(body?.code ?? "").trim();
      const person = personnelStore.find(
        (p) => p.employee_code.toLowerCase() === code.toLowerCase() || p.id === code,
      );
      if (!person || !person.active) throw new ApiError(404, { detail: "No active ERT member matches that code" });

      const punchingIn = PUNCHABLE_IN.has(person.presence);
      const newPresence = punchingIn ? "ON_SITE" : "CHECKED_OUT";
      const timestamp = body?.client_timestamp ?? nowIso();
      person.presence = newPresence;
      person.last_punch_at = timestamp;

      const event: PunchEvent = {
        id: uid(),
        personnel_id: person.id,
        personnel_name: person.name,
        team_id: person.team_id,
        type: punchingIn ? "IN" : "OUT",
        method: "QR_SIM",
        timestamp,
        by_user: currentUser.name,
        note: body?.note ?? "",
        offline_queued: body?.offline_queued ?? false,
      };
      punchStore.unshift(event);
      logAudit(punchingIn ? "PUNCH_IN" : "PUNCH_OUT", "personnel", person.id, `${person.name} punched ${event.type} — now ${newPresence}`);
      return { event, personnel: person } as unknown as T;
    }
    if (sub === "events" && method === "GET") {
      let list = [...punchStore].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      const teamId = params.get("team_id");
      const personnelId = params.get("personnel_id");
      const type = params.get("type");
      const from = params.get("from");
      const to = params.get("to");
      if (teamId) list = list.filter((p) => p.team_id === teamId);
      if (personnelId) list = list.filter((p) => p.personnel_id === personnelId);
      if (type) list = list.filter((p) => p.type === type);
      if (from) list = list.filter((p) => p.timestamp.slice(0, 10) >= from);
      if (to) list = list.filter((p) => p.timestamp.slice(0, 10) <= to);
      const limit = parseInt(params.get("limit") ?? "20", 10);
      return list.slice(0, Math.min(Math.max(limit, 1), 200)) as unknown as T;
    }
  }

  // ---- Incidents ----
  if (resource === "incidents") {
    const first = rest[0];

    // /incidents/alerts...
    if (first === "alerts") {
      const alertId = rest[1];
      const action = rest[2];

      if (alertId && action === "ack" && method === "POST") {
        const alert = alertsStore.find((a) => a.id === alertId);
        if (!alert) throw new ApiError(404, { detail: "Alert not found" });
        alert.acknowledged = true;
        alert.acknowledged_at = nowIso();
        if (body?.deploy) {
          const person = personnelStore.find((p) => p.id === alert.to_personnel_id);
          if (person) person.presence = "DEPLOYED";
        }
        logAudit("ALERT_ACK", "alert", alert.id, `${alert.to_name} acknowledged ${alert.incident_ref}`);
        return alert as unknown as T;
      }

      if (method === "GET") {
        let list = [...alertsStore].sort((a, b) => b.created_at.localeCompare(a.created_at));
        const scope = params.get("scope");
        const incidentId = params.get("incident_id");
        const state = params.get("state");
        const teamId = params.get("team_id");
        if (incidentId) list = list.filter((a) => a.incident_id === incidentId);
        if (state === "unacked") list = list.filter((a) => !a.acknowledged);
        else if (state === "acked") list = list.filter((a) => a.acknowledged);
        if (teamId) list = list.filter((a) => a.team_id === teamId);
        if (scope === "mine" && currentUser.personnel_id) {
          list = list.filter((a) => a.to_personnel_id === currentUser!.personnel_id);
        } else if (scope === "team" && currentUser.team_id) {
          list = list.filter((a) => a.team_id === currentUser!.team_id);
        }
        const limit = parseInt(params.get("limit") ?? "300", 10);
        return list.slice(0, Math.min(Math.max(limit, 1), 1000)) as unknown as T;
      }
      throw new ApiError(404, { detail: "Not found" });
    }

    const incidentId = first;
    const action = rest[1];

    if (!incidentId && method === "GET") {
      const status = params.get("status");
      let list = sortedIncidents();
      if (status) list = list.filter((i) => i.status === status);
      return list.slice(0, 200).map(withCounts) as unknown as T;
    }

    if (!incidentId && method === "POST") {
      if (body?.target_mode === "TEAMS" && !(body?.team_ids ?? []).length) {
        throw new ApiError(400, { detail: "Select at least one team to alert" });
      }
      if (body?.target_mode === "PEOPLE" && !(body?.personnel_ids ?? []).length) {
        throw new ApiError(400, { detail: "Select at least one person to alert" });
      }
      const priorityKey = (body?.priority ?? "MEDIUM") as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
      const priorityLabel =
        { LOW: "Advisory", MEDIUM: "Medium priority", HIGH: "High priority", CRITICAL: "Critical" }[priorityKey];
      const defaultAnnouncement = [
        "Attention all ERT personnel. This is the Incident Command Centre.",
        `${priorityLabel} incident: ${String(body?.type ?? "").trim()}, reported at ${String(body?.location ?? "").trim()}.`,
        body?.instructions ? String(body.instructions) : "",
        "Targeted members, acknowledge immediately.",
      ]
        .filter(Boolean)
        .join(" ");

      const seq = incidentsStore.length + 1;
      const incident: Incident = {
        id: uid(),
        ref: `INC-${String(seq).padStart(3, "0")}`,
        type: String(body.type ?? "").trim(),
        location: String(body.location ?? "").trim(),
        instructions: body.instructions ?? "",
        priority: body.priority ?? "MEDIUM",
        status: "ACTIVE",
        announcement_text: String(body.announcement_text ?? "").trim() || defaultAnnouncement,
        target_mode: body.target_mode ?? "TEAMS",
        team_ids: body.team_ids ?? [],
        personnel_ids: body.personnel_ids ?? [],
        created_by: currentUser.id,
        created_by_name: currentUser.name,
        created_at: nowIso(),
        resolved_at: null,
        escalation_level: 0,
        ack_count: 0,
        alert_count: 0,
        escalation_policy_id: body.escalation_policy_id ?? null,
        last_escalation_at: null,
        next_escalation_at: null,
      };
      incidentsStore.push(incident);

      let targets: Personnel[] = [];
      if (incident.target_mode === "ALL") {
        targets = personnelStore.filter((p) => p.active);
      } else if (incident.target_mode === "TEAMS") {
        targets = personnelStore.filter((p) => p.active && p.team_id && incident.team_ids.includes(p.team_id));
      } else {
        targets = personnelStore.filter((p) => p.active && incident.personnel_ids.includes(p.id));
      }
      const seen = new Set<string>();
      for (const person of targets) {
        if (seen.has(person.id)) continue;
        seen.add(person.id);
        alertsStore.push({
          id: uid(),
          incident_id: incident.id,
          incident_ref: incident.ref,
          incident_type: incident.type,
          priority: incident.priority,
          to_personnel_id: person.id,
          to_name: person.name,
          team_id: person.team_id,
          acknowledged: false,
          acknowledged_at: null,
          escalated: false,
          escalation_step: 0,
          escalated_at: null,
          escalated_by: null,
          escalation_target: null,
          created_at: incident.created_at,
        });
      }
      logAudit("INCIDENT_CREATE", "incident", incident.id, `${incident.ref} — ${incident.type} at ${incident.location} (${incident.priority})`);
      logAudit("ALERT_DISPATCH", "incident", incident.id, `${seen.size} alert(s) dispatched — mode ${incident.target_mode}`);
      return withCounts(incident) as unknown as T;
    }

    const incident = incidentsStore.find((i) => i.id === incidentId);
    if (!incident) throw new ApiError(404, { detail: "Incident not found" });

    if (method === "GET") {
      const incidentAlerts = alertsStore
        .filter((a) => a.incident_id === incident.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      return { incident: withCounts(incident), alerts: incidentAlerts } as unknown as T;
    }

    if (method === "POST" && action === "escalate") {
      if (incident.status === "RESOLVED") throw new ApiError(400, { detail: "Resolved incidents cannot be escalated" });
      incident.escalation_level = Math.min(incident.escalation_level + 1, 3);
      incident.status = "ESCALATED";
      incident.last_escalation_at = nowIso();
      for (const a of alertsStore) {
        if (a.incident_id === incident.id && !a.acknowledged) {
          a.escalated = true;
          a.escalated_at = nowIso();
          a.escalated_by = currentUser.id;
          a.escalation_target = "IC";
        }
      }
      logAudit("INCIDENT_ESCALATE", "incident", incident.id, `${incident.ref} escalated to level ${incident.escalation_level}`);
      return withCounts(incident) as unknown as T;
    }

    if (method === "POST" && action === "resolve") {
      if (incident.status === "RESOLVED") throw new ApiError(400, { detail: "Incident is already resolved" });
      incident.status = "RESOLVED";
      incident.resolved_at = nowIso();
      const deployedIds = alertsStore
        .filter((a) => a.incident_id === incident.id && a.acknowledged)
        .map((a) => a.to_personnel_id);
      for (const pid of deployedIds) {
        const person = personnelStore.find((p) => p.id === pid);
        if (person && person.presence === "DEPLOYED") person.presence = "AVAILABLE";
      }
      logAudit("INCIDENT_RESOLVE", "incident", incident.id, `${incident.ref} resolved — deployed members stood down`);
      return withCounts(incident) as unknown as T;
    }

    throw new ApiError(404, { detail: "Not found" });
  }

  // ---- Audit ----
  if (resource === "audit" && method === "GET") {
    let list = [...auditStore];
    const action = params.get("action");
    const entityType = params.get("entity_type");
    if (action) list = list.filter((a) => a.action === action);
    if (entityType) list = list.filter((a) => a.entity_type === entityType);
    const limit = parseInt(params.get("limit") ?? "150", 10);
    return list.slice(0, Math.min(Math.max(limit, 1), 500)) as unknown as T;
  }

  // ---- Shifts ----
  if (resource === "shifts") {
    const first = rest[0];

    if (first === "sites") {
      const siteId = rest[1];
      if (!siteId && method === "GET") {
        const activeOnly = params.get("active_only") !== "false";
        return (activeOnly ? sitesStore.filter((s) => s.active !== false) : sitesStore) as unknown as T;
      }
      if (!siteId && method === "POST") {
        const site: Site = {
          id: uid(),
          name: body.name,
          code: String(body.code ?? "").toUpperCase(),
          description: body.description ?? "",
          address: body.address ?? "",
          timezone: body.timezone ?? "UTC",
          active: body.active ?? true,
          created_at: nowIso(),
        };
        sitesStore.push(site);
        return site as unknown as T;
      }
      const site = sitesStore.find((s) => s.id === siteId);
      if (!site) throw new ApiError(404, { detail: "Site not found" });
      if (method === "PATCH") {
        Object.assign(site, body);
        return site as unknown as T;
      }
      throw new ApiError(404, { detail: "Not found" });
    }

    if (first === "upcoming" && method === "GET") {
      const hours = parseInt(params.get("hours") ?? "24", 10);
      const now = Date.now();
      const until = now + hours * 3600_000;
      return shiftsStore
        .filter((s) => {
          const start = new Date(s.start_time).getTime();
          return start >= now && start <= until && (s.status === "SCHEDULED" || s.status === "ACTIVE");
        })
        .sort((a, b) => a.start_time.localeCompare(b.start_time)) as unknown as T;
    }

    if (first === "handover-due" && method === "GET") {
      const now = Date.now();
      const soon = now + 2 * 3600_000;
      return shiftsStore
        .filter((s) => {
          const end = new Date(s.end_time).getTime();
          return end >= now && end <= soon && (s.status === "SCHEDULED" || s.status === "ACTIVE");
        })
        .sort((a, b) => a.end_time.localeCompare(b.end_time)) as unknown as T;
    }

    if (first === "handovers" && method === "GET") {
      const shiftId = rest[1];
      return [] as unknown as T;
    }

    if (!first && method === "GET") {
      let list = [...shiftsStore];
      const status = params.get("status");
      const teamId = params.get("team_id");
      const siteId = params.get("site_id");
      const fromDate = params.get("from_date") ?? params.get("from");
      const toDate = params.get("to_date") ?? params.get("to");
      if (status) list = list.filter((s) => s.status === status);
      if (teamId) list = list.filter((s) => s.team_id === teamId);
      if (siteId) list = list.filter((s) => s.site_id === siteId);
      if (fromDate) list = list.filter((s) => s.end_time >= fromDate);
      if (toDate) list = list.filter((s) => s.start_time <= toDate);
      list.sort((a, b) => a.start_time.localeCompare(b.start_time));
      const limit = parseInt(params.get("limit") ?? "200", 10);
      return list.slice(0, limit) as unknown as T;
    }

    if (!first && method === "POST") {
      const shift: Shift = {
        id: uid(),
        name: body.name,
        code: String(body.code ?? "").toUpperCase(),
        description: body.description ?? "",
        site_id: body.site_id ?? null,
        team_id: body.team_id ?? null,
        start_time: body.start_time,
        end_time: body.end_time,
        timezone: body.timezone ?? "UTC",
        required_roles: body.required_roles ?? {},
        assigned_personnel: body.assigned_personnel ?? [],
        status: "SCHEDULED",
        handover_notes: "",
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      shiftsStore.push(shift);
      logAudit("SHIFT_CREATE", "shift", shift.id, `Shift '${shift.name}' scheduled`);
      return shift as unknown as T;
    }

    const shift = shiftsStore.find((s) => s.id === first);
    if (!shift) throw new ApiError(404, { detail: "Shift not found" });

    if (rest[1] === "handover" && method === "POST") {
      const handover: ShiftHandover = {
        id: uid(),
        shift_id: shift.id,
        outgoing_personnel_id: body.outgoing_personnel_id,
        incoming_personnel_id: body.incoming_personnel_id ?? null,
        handover_time: nowIso(),
        notes: body.notes ?? "",
        status: "COMPLETED",
      };
      if (body.incoming_personnel_id) {
        if (!shift.assigned_personnel.includes(body.incoming_personnel_id)) {
          shift.assigned_personnel.push(body.incoming_personnel_id);
        }
        shift.assigned_personnel = shift.assigned_personnel.filter((pid) => pid !== body.outgoing_personnel_id);
      }
      shift.handover_notes = body.notes ?? "";
      shift.updated_at = nowIso();
      logAudit("SHIFT_HANDOVER", "shift", shift.id, `Handover recorded for '${shift.name}'`);
      return handover as unknown as T;
    }

    if (method === "GET") return shift as unknown as T;
    if (method === "PATCH") {
      Object.assign(shift, body);
      shift.updated_at = nowIso();
      return shift as unknown as T;
    }
  }

  // ---- Escalation ----
  if (resource === "escalation") {
    const first = rest[0];
    if (first === "policies") {
      const policyId = rest[1];
      if (!policyId && method === "GET") return policiesStore as unknown as T;
      if (!policyId && method === "POST") {
        const policy: EscalationPolicy = {
          id: uid(),
          name: body.name ?? "Policy",
          description: body.description ?? "",
          incidentPriorities: body.incidentPriorities ?? [],
          steps: body.steps ?? [],
          defaultTimeoutMinutes: body.defaultTimeoutMinutes ?? 5,
          enabled: body.enabled ?? true,
          createdAt: nowIso(),
          updatedAt: nowIso(),
          ...body,
        };
        policiesStore.push(policy);
        return policy as unknown as T;
      }
      const policy = policiesStore.find((p) => p.id === policyId);
      if (!policy) throw new ApiError(404, { detail: "Policy not found" });
      if (method === "PATCH") {
        Object.assign(policy, body, { updatedAt: nowIso() });
        return policy as unknown as T;
      }
      if (method === "DELETE") {
        policiesStore = policiesStore.filter((p) => p.id !== policyId);
        return { ok: true } as unknown as T;
      }
    }
    if (first === "team-config") {
      const teamId = rest[1];
      if (method === "GET") return (teamConfigs.get(teamId ?? "") ?? null) as unknown as T;
      if (method === "PATCH" && teamId) {
        const config = { ...(teamConfigs.get(teamId) ?? {}), ...body, teamId, updatedAt: nowIso() };
        teamConfigs.set(teamId, config);
        return config as unknown as T;
      }
    }
    if (first === "check-now" && method === "POST") {
      return { ok: true, message: "Escalation check triggered" } as unknown as T;
    }
  }

  throw new ApiError(404, { detail: `Not found: ${method} ${path}` });
}

const PRESENCE_LIST = ["ON_SITE", "AVAILABLE", "DEPLOYED", "UNAVAILABLE", "OFF_DUTY", "CHECKED_OUT"] as const;

function withBody(method: string, body?: unknown): RequestInit {
  return {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

export const apiGet = <T>(path: string): Promise<T> => request<T>(path);

export const apiPost = <T>(path: string, body?: unknown): Promise<T> =>
  request<T>(path, withBody("POST", body));

export const apiPatch = <T>(path: string, body?: unknown): Promise<T> =>
  request<T>(path, withBody("PATCH", body));

export const apiDelete = <T>(path: string): Promise<T> => request<T>(path, { method: "DELETE" });

export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (typeof error.body === "string" && error.body) return error.body;
    if (error.body && typeof error.body === "object" && "detail" in error.body) {
      const detail = (error.body as { detail: unknown }).detail;
      if (typeof detail === "string") return detail;
      if (Array.isArray(detail)) {
        return detail
          .map((item) =>
            item && typeof item === "object" && "msg" in item
              ? String((item as { msg: unknown }).msg)
              : String(item),
          )
          .join(", ");
      }
    }
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Unexpected network error";
}

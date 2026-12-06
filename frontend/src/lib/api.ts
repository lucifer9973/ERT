import type {
  Alert,
  AuditEntry,
  EscalationPolicy,
  Incident,
  PunchEvent,
  Personnel,
  Role,
  Site,
  Team,
  TeamCreate,
  TeamReadiness,
  TeamUpdate,
  User,
} from "@/lib/types";
import { MOCK_ALERTS, MOCK_AUDIT, MOCK_INCIDENTS, MOCK_PERSONAS, MOCK_PERSONNEL, MOCK_SHIFTS, MOCK_SITES, MOCK_TEAMS, MOCK_TEAM_READINESS, mockUserForPersona } from "@/lib/mockData";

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
let auditStore = [...MOCK_AUDIT];
let shiftsStore = [...MOCK_SHIFTS];
let sitesStore = [...MOCK_SITES];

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

function delay(ms = 250) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findIndexById<T extends { id: string }>(arr: T[], id: string) {
  return arr.findIndex((item) => item.id === id);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  await delay();

  const [base, ...rest] = path.split("?");
  const segments = base.split("/").filter(Boolean);
  const resource = segments[0];
  const id = segments[1];
  const sub = segments[2];

  console.log(`[API] ${init.method || "GET"} ${path}`, { currentUser: currentUser?.username, resource, id });

  // ---- Auth ----
  if (resource === "auth") {
    if (base === "/auth/personas" && init.method !== "POST") {
      return MOCK_PERSONAS as unknown as T;
    }
    if (base === "/auth/login" && init.method === "POST") {
      const body = init.body ? JSON.parse(init.body as string) : {};
      const { username, pin } = body as { username?: string; pin?: string };
      const persona = MOCK_PERSONAS.find((p) => p.username === username && p.pin === pin);
      if (!persona) throw new ApiError(401, { detail: "Invalid username or PIN" });
      currentUser = mockUserForPersona(persona);
      return currentUser as unknown as T;
    }
    if (base === "/auth/me" && init.method !== "POST") {
      if (!currentUser) throw new ApiError(401, { detail: "Not authenticated" });
      return currentUser as unknown as T;
    }
    if (base === "/auth/logout" && init.method === "POST") {
      currentUser = null;
      return { ok: true } as unknown as T;
    }
    throw new ApiError(404, { detail: "Not found" });
  }

  if (!currentUser) throw new ApiError(401, { detail: "Not authenticated" });

  // ---- Teams ----
  if (resource === "teams") {
    if (!id && init.method !== "POST") return teamsStore as unknown as T;
    if (!id && init.method === "POST") {
      const body = init.body ? JSON.parse(init.body as string) : {};
      const newTeam: Team = {
        id: `team-${Date.now()}`,
        name: body.name,
        code: body.code,
        description: body.description ?? "",
        icon: body.icon ?? "Shield",
        color: body.color ?? "bg-blue-500",
        ideal_headcount: body.ideal_headcount ?? 8,
        critical_min: body.critical_min ?? 4,
        status_note: body.status_note ?? null,
        active: body.active ?? true,
        order: body.order ?? teamsStore.length + 1,
        created_at: new Date().toISOString(),
      };
      teamsStore.push(newTeam);
      return newTeam as unknown as T;
    }
    const idx = findIndexById(teamsStore, id!);
    if (idx === -1) throw new ApiError(404, { detail: "Team not found" });
    if (init.method === "GET") return teamsStore[idx] as unknown as T;
    if (init.method === "PATCH") {
      const body = init.body ? JSON.parse(init.body as string) : {};
      teamsStore[idx] = { ...teamsStore[idx], ...body };
      return teamsStore[idx] as unknown as T;
    }
    if (init.method === "DELETE") {
      const removed = teamsStore.splice(idx, 1)[0];
      return removed as unknown as T;
    }
  }

  // ---- Personnel ----
  if (resource === "personnel") {
    if (!id && init.method !== "POST") return personnelStore as unknown as T;
    if (!id && init.method === "POST") {
      const body = init.body ? JSON.parse(init.body as string) : {};
      const newPerson: Personnel = {
        id: `personnel-${Date.now()}`,
        name: body.name,
        employee_code: body.employee_code ?? `ERT-${Date.now()}`,
        team_id: body.team_id ?? null,
        role_title: body.role_title,
        phone: body.phone,
        email: body.email,
        presence: body.presence ?? "AVAILABLE",
        skills: body.skills ?? [],
        active: body.active ?? true,
        last_punch_at: null,
      };
      personnelStore.push(newPerson);
      return newPerson as unknown as T;
    }
    const idx = findIndexById(personnelStore, id!);
    if (idx === -1) throw new ApiError(404, { detail: "Personnel not found" });
    if (init.method === "GET") return personnelStore[idx] as unknown as T;
    if (init.method === "PATCH") {
      const body = init.body ? JSON.parse(init.body as string) : {};
      personnelStore[idx] = { ...personnelStore[idx], ...body };
      return personnelStore[idx] as unknown as T;
    }
  }

  // ---- Incidents ----
  if (resource === "incidents") {
    if (!id && init.method !== "POST") return incidentsStore as unknown as T;
    if (!id && init.method === "POST") {
      const body = init.body ? JSON.parse(init.body as string) : {};
      const newIncident: Incident = {
        id: `incident-${Date.now()}`,
        ref: `INC-${String(Math.floor(Math.random() * 900) + 100)}`,
        type: body.type,
        location: body.location,
        instructions: body.instructions,
        priority: body.priority,
        status: "ACTIVE",
        announcement_text: body.announcement_text,
        target_mode: body.target_mode,
        team_ids: body.team_ids ?? [],
        personnel_ids: body.personnel_ids ?? [],
        created_by: currentUser.id,
        created_by_name: currentUser.name,
        created_at: new Date().toISOString(),
        resolved_at: null,
        escalation_level: 0,
        ack_count: 0,
        alert_count: 0,
        escalation_policy_id: null,
        last_escalation_at: null,
        next_escalation_at: null,
      };

      // Create alerts for targeted personnel
      const targetPersonnelIds = body.personnel_ids ?? [];
      const targetTeamIds = body.team_ids ?? [];
      let targetIds = [...targetPersonnelIds];
      if (targetTeamIds.length > 0) {
        const teamPersonnel = personnelStore.filter((p) => targetTeamIds.includes(p.team_id ?? ""));
        targetIds.push(...teamPersonnel.map((p) => p.id));
      }
      if (body.target_mode === "ALL") {
        targetIds = personnelStore.map((p) => p.id);
      }
      targetIds = [...new Set(targetIds)];
      const now = new Date().toISOString();
      targetIds.forEach((pid) => {
        const person = personnelStore.find((p) => p.id === pid);
        if (person) {
          alertsStore.push({
            id: `alert-${Date.now()}-${pid}`,
            incident_id: newIncident.id,
            incident_ref: newIncident.ref,
            incident_type: newIncident.type,
            priority: newIncident.priority,
            to_personnel_id: pid,
            to_name: person.name,
            team_id: person.team_id,
            acknowledged: false,
            acknowledged_at: null,
            escalated: false,
            escalation_step: 1,
            escalated_at: null,
            escalated_by: null,
            escalation_target: null,
            created_at: now,
          });
        }
      });
      newIncident.alert_count = targetIds.length;
      incidentsStore.push(newIncident);
      return newIncident as unknown as T;
    }
    const idx = findIndexById(incidentsStore, id!);
    if (idx === -1) throw new ApiError(404, { detail: "Incident not found" });
    if (init.method === "GET") {
      const incident = incidentsStore[idx];
      const incidentAlerts = alertsStore.filter((a) => a.incident_id === id);
      return { incident, alerts: incidentAlerts } as unknown as T;
    }
    if (init.method === "POST") {
      if (!currentUser) throw new ApiError(401, { detail: "Not authenticated" });
      const basePath = `/incidents/${id}`;
      const subPath = basePath.split("/").slice(3).join("/");
      if (subPath === "escalate") {
        const incident = incidentsStore[idx];
        incident.escalation_level += 1;
        incident.last_escalation_at = new Date().toISOString();
        incident.next_escalation_at = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        // Create new alerts for unacknowledged
        const unackedAlerts = alertsStore.filter((a) => a.incident_id === id && !a.acknowledged);
        const now = new Date().toISOString();
        unackedAlerts.forEach((alert) => {
          alert.escalated = true;
          alert.escalation_step += 1;
          alert.escalated_at = now;
          alert.escalated_by = currentUser!.id;
          alert.escalation_target = "IC";
        });
        return incident as unknown as T;
      }
      if (subPath === "resolve") {
        const incident = incidentsStore[idx];
        incident.status = "RESOLVED";
        incident.resolved_at = new Date().toISOString();
        // Update personnel presence for deployed members
        const incidentAlerts = alertsStore.filter((a) => a.incident_id === id);
        const deployedPersonnelIds = incidentAlerts.map((a) => a.to_personnel_id);
        deployedPersonnelIds.forEach((pid) => {
          const person = personnelStore.find((p) => p.id === pid);
          if (person && person.presence === "DEPLOYED") {
            person.presence = "AVAILABLE";
          }
        });
        return incident as unknown as T;
      }
      throw new ApiError(404, { detail: "Not found" });
    }
  }

  // ---- Alerts ----
  if (resource === "alerts") {
    if (!id && init.method !== "POST") return alertsStore as unknown as T;
    if (id && init.method === "POST") {
      const basePath = `/incidents/alerts/${id}`;
      const subPath = basePath.split("/").slice(4).join("/");
      if (subPath === "ack") {
        const body = init.body ? JSON.parse(init.body as string) : {};
        const alertIdx = findIndexById(alertsStore, id!);
        if (alertIdx === -1) throw new ApiError(404, { detail: "Alert not found" });
        const alert = alertsStore[alertIdx];
        alert.acknowledged = true;
        alert.acknowledged_at = new Date().toISOString();
        const incident = incidentsStore.find((i) => i.id === alert.incident_id);
        if (incident) {
          incident.ack_count = alertsStore.filter((a) => a.incident_id === incident.id && a.acknowledged).length;
        }
        if (body.deploy) {
          const person = personnelStore.find((p) => p.id === alert.to_personnel_id);
          if (person && person.presence === "AVAILABLE") {
            person.presence = "DEPLOYED";
          }
        }
        return alert as unknown as T;
      }
      throw new ApiError(404, { detail: "Not found" });
    }
  }

  // ---- Audit ----
  if (resource === "audit") {
    if (!id && init.method !== "POST") return auditStore as unknown as T;
  }

  // ---- Shifts ----
  if (resource === "shifts") {
    if (!id && init.method !== "POST") return shiftsStore as unknown as T;
  }

  // ---- Sites ----
  if (resource === "sites") {
    if (!id && init.method !== "POST") return sitesStore as unknown as T;
  }

  // ---- Overview ----
  if (resource === "overview") {
    return {
      server_time: new Date().toISOString(),
      presence_counts: {
        ON_SITE: personnelStore.filter((p) => p.presence === "ON_SITE").length,
        AVAILABLE: personnelStore.filter((p) => p.presence === "AVAILABLE").length,
        DEPLOYED: personnelStore.filter((p) => p.presence === "DEPLOYED").length,
        UNAVAILABLE: personnelStore.filter((p) => p.presence === "UNAVAILABLE").length,
        OFF_DUTY: personnelStore.filter((p) => p.presence === "OFF_DUTY").length,
        CHECKED_OUT: personnelStore.filter((p) => p.presence === "CHECKED_OUT").length,
      },
      readiness: MOCK_TEAM_READINESS,
      active_incidents: incidentsStore.filter((i) => i.status === "ACTIVE"),
      incidents_open: incidentsStore.filter((i) => i.status === "ACTIVE").length,
      alerts_unacked: alertsStore.filter((a) => !a.acknowledged).length,
      checked_in_today: personnelStore.filter((p) => p.last_punch_at).length,
      recent_audit: auditStore,
      recent_punches: [],
    } as unknown as T;
  }

  // ---- Punch ----
  if (resource === "punch") {
    if (id === "scan" && init.method === "POST") {
      const body = init.body ? JSON.parse(init.body as string) : {};
      const { code, note, client_timestamp } = body as { code: string; note?: string; client_timestamp?: string };
      const person = personnelStore.find((p) => p.employee_code === code || p.id === code);
      if (!person) throw new ApiError(404, { detail: "Personnel not found" });
      const now = client_timestamp ?? new Date().toISOString();
      const isPunchedIn = person.presence === "ON_SITE" || person.presence === "DEPLOYED";
      const newPresence = isPunchedIn ? "AVAILABLE" : "ON_SITE";
      person.presence = newPresence;
      person.last_punch_at = now;
      const event: PunchEvent = {
        id: `punch-${Date.now()}`,
        personnel_id: person.id,
        personnel_name: person.name,
        team_id: person.team_id,
        type: isPunchedIn ? "OUT" : "IN",
        method: "QR_SIM",
        timestamp: now,
        by_user: currentUser.id,
        note: note ?? (isPunchedIn ? "Shift end" : "Shift start"),
        offline_queued: false,
      };
      return {
        event,
        personnel: person,
      } as unknown as T;
    }
    if (id === "events" && init.method !== "POST") {
      const limit = new URLSearchParams(rest.join("?")).get("limit");
      const events = [...auditStore].reverse().slice(0, limit ? parseInt(limit) : 20);
      return events as unknown as T;
    }
  }

  throw new ApiError(404, { detail: "Not found" });
}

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
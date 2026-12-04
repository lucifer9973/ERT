export type Role = "SYSTEM_ADMIN" | "IC_OPERATOR" | "TEAM_LEAD" | "RESPONDER" | "COMMAND_DISPLAY";
export type Presence = "ON_SITE" | "AVAILABLE" | "DEPLOYED" | "UNAVAILABLE" | "OFF_DUTY" | "CHECKED_OUT";
export type Priority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type TargetMode = "ALL" | "TEAMS" | "PEOPLE";
export type ReadinessIndicator = "IDEAL" | "NON_IDEAL" | "CRITICAL";
export type IncidentStatus = "ACTIVE" | "ESCALATED" | "RESOLVED";
export type EscalationTarget = "TEAM_LEAD" | "IC" | "ALL_TEAMS" | "CUSTOM";
export type EscalationTrigger = "TIMEOUT" | "MANUAL" | "NON_ACKNOWLEDGEMENT";

export interface EscalationStep {
  step: number;
  target: EscalationTarget;
  targetTeamIds?: string[];
  targetPersonnelIds?: string[];
  timeoutMinutes: number;
  notifyVia: ("PUSH" | "SMS" | "EMAIL" | "VOICE")[];
}

export interface EscalationPolicy {
  id: string;
  name: string;
  description: string;
  incidentPriorities: Priority[];
  steps: EscalationStep[];
  defaultTimeoutMinutes: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TeamEscalationConfig {
  teamId: string;
  policyId: string | null;
  customSteps?: EscalationStep[];
  ackTimeoutMinutes: number;
  autoEscalate: boolean;
  notifyTeamLead: boolean;
  notifyIC: boolean;
}

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  personnel_id: string | null;
  team_id: string | null;
}

export interface Persona {
  username: string;
  pin: string;
  name: string;
  role: Role;
  role_title: string;
}

export interface Team {
  id: string;
  name: string;
  code: string;
  description: string;
  icon: string;
  color: string;
  ideal_headcount: number;
  critical_min: number;
  status_note: string | null;
  active: boolean;
  order: number;
  created_at: string;
}

export interface TeamReadiness {
  team: Team;
  on_shift: number;
  deployed: number;
  ready: number;
  indicator: ReadinessIndicator;
}

export interface TeamCreate {
  name: string;
  code: string;
  description?: string;
  icon?: string;
  color?: string;
  ideal_headcount: number;
  critical_min: number;
}

export interface TeamUpdate {
  name?: string;
  code?: string;
  description?: string;
  icon?: string;
  color?: string;
  ideal_headcount?: number;
  critical_min?: number;
  status_note?: string | null;
  active?: boolean;
  order?: number;
}

export interface Personnel {
  id: string;
  name: string;
  employee_code: string;
  team_id: string | null;
  role_title: string;
  phone: string;
  email: string;
  presence: Presence;
  skills: string[];
  active: boolean;
  last_punch_at: string | null;
}

export interface PersonnelCreate {
  name: string;
  team_id: string | null;
  role_title: string;
  phone: string;
  email: string;
  skills: string[];
}

export interface PunchEvent {
  id: string;
  personnel_id: string;
  personnel_name: string;
  team_id: string | null;
  type: "IN" | "OUT";
  method: string;
  timestamp: string;
  by_user: string;
  note: string;
  offline_queued: boolean;
}

export interface PunchScanResult {
  event: PunchEvent;
  personnel: Personnel;
}

export interface Incident {
  id: string;
  ref: string;
  type: string;
  location: string;
  instructions: string;
  priority: Priority;
  status: IncidentStatus;
  announcement_text: string;
  target_mode: TargetMode;
  team_ids: string[];
  personnel_ids: string[];
  created_by: string;
  created_by_name: string;
  created_at: string;
  resolved_at: string | null;
  escalation_level: number;
  ack_count: number;
  alert_count: number;
  escalation_policy_id: string | null;
  last_escalation_at: string | null;
  next_escalation_at: string | null;
}

export interface IncidentCreate {
  type: string;
  location: string;
  instructions: string;
  priority: Priority;
  announcement_text: string;
  target_mode: TargetMode;
  team_ids: string[];
  personnel_ids: string[];
}

export interface Alert {
  id: string;
  incident_id: string;
  incident_ref: string;
  incident_type: string;
  priority: Priority;
  to_personnel_id: string;
  to_name: string;
  team_id: string | null;
  acknowledged: boolean;
  acknowledged_at: string | null;
  escalated: boolean;
  escalation_step: number;
  escalated_at: string | null;
  escalated_by: string | null;
  escalation_target: EscalationTarget | null;
  created_at: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
}

export interface Overview {
  server_time: string;
  presence_counts: Record<string, number>;
  readiness: TeamReadiness[];
  active_incidents: Incident[];
  incidents_open: number;
  alerts_unacked: number;
  checked_in_today: number;
  recent_audit: AuditEntry[];
  recent_punches: PunchEvent[];
}

export type ShiftStatus = "SCHEDULED" | "ACTIVE" | "COMPLETED" | "CANCELLED";

export interface Shift {
  id: string;
  name: string;
  code: string;
  description: string;
  site_id: string | null;
  team_id: string | null;
  site_name?: string;
  team_name?: string;
  start_time: string;
  end_time: string;
  timezone: string;
  required_roles: Record<string, number>;
  assigned_personnel: string[];
  status: ShiftStatus;
  handover_notes: string;
  created_at: string;
  updated_at: string;
}

export interface ShiftCreate {
  name: string;
  code: string;
  description?: string;
  site_id?: string | null;
  team_id?: string | null;
  start_time: string;
  end_time: string;
  timezone?: string;
  required_roles?: Record<string, number>;
  assigned_personnel?: string[];
}

export interface ShiftUpdate {
  name?: string;
  code?: string;
  description?: string;
  site_id?: string | null;
  team_id?: string | null;
  start_time?: string;
  end_time?: string;
  timezone?: string;
  required_roles?: Record<string, number>;
  assigned_personnel?: string[];
  status?: ShiftStatus;
  handover_notes?: string;
}

export interface ShiftHandover {
  id: string;
  shift_id: string;
  outgoing_personnel_id: string;
  incoming_personnel_id?: string | null;
  handover_time: string;
  notes: string;
  status: "PENDING" | "COMPLETED" | "SKIPPED";
}

export interface Site {
  id: string;
  name: string;
  code: string;
  description: string;
  address?: string;
  timezone: string;
  active?: boolean;
  created_at?: string;
}

export interface SiteCreate {
  name: string;
  code: string;
  description?: string;
  address?: string;
  timezone?: string;
  active?: boolean;
}

export interface SiteUpdate {
  name?: string;
  code?: string;
  description?: string;
  address?: string;
  timezone?: string;
  active?: boolean;
}

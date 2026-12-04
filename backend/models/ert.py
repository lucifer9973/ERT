"""Pydantic v2 models for the ERT console.

Every model here has a hand-written TS mirror in frontend/src/lib/types.ts —
change the pair in the same edit (typed-fetch boundary, see TEMPLATE.md §4).
"""

from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field


def _uuid() -> str:
    return str(uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


ROLES = ("SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD", "RESPONDER", "COMMAND_DISPLAY")
PRESENCES = ("ON_SITE", "AVAILABLE", "DEPLOYED", "UNAVAILABLE", "OFF_DUTY", "CHECKED_OUT")
ON_SHIFT_PRESENCES = ("ON_SITE", "AVAILABLE", "DEPLOYED")

Role = Literal["SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD", "RESPONDER", "COMMAND_DISPLAY"]
Presence = Literal["ON_SITE", "AVAILABLE", "DEPLOYED", "UNAVAILABLE", "OFF_DUTY", "CHECKED_OUT"]
Priority = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
TargetMode = Literal["ALL", "TEAMS", "PEOPLE"]
ReadinessIndicator = Literal["IDEAL", "NON_IDEAL", "CRITICAL"]
IncidentStatus = Literal["ACTIVE", "ESCALATED", "RESOLVED"]
EscalationTarget = Literal["TEAM_LEAD", "IC", "ALL_TEAMS", "CUSTOM"]
EscalationTrigger = Literal["TIMEOUT", "MANUAL", "NON_ACKNOWLEDGEMENT"]

ROLE_LABELS = {
    "SYSTEM_ADMIN": "System Administrator",
    "IC_OPERATOR": "Incident Commander / IC Operator",
    "TEAM_LEAD": "Team Lead",
    "RESPONDER": "ERT Responder",
    "COMMAND_DISPLAY": "Command Centre Display",
}

class User(BaseModel):
    id: str = Field(default_factory=_uuid)
    username: str
    name: str
    role: Role
    personnel_id: str | None = None
    team_id: str | None = None

class Persona(BaseModel):
    username: str
    pin: str
    name: str
    role: Role
    role_title: str

class LoginRequest(BaseModel):
    username: str
    pin: str

class Team(BaseModel):
    id: str = Field(default_factory=_uuid)
    name: str
    code: str
    description: str = ""
    icon: str = "Users"
    color: str = "#38BDF8"
    ideal_headcount: int = 4
    critical_min: int = 2
    status_note: str | None = None
    active: bool = True
    order: int = 0
    created_at: datetime = Field(default_factory=_now)

class TeamCreate(BaseModel):
    name: str = Field(min_length=1)
    code: str = Field(min_length=1, max_length=6)
    description: str = ""
    icon: str = "Users"
    color: str = "#38BDF8"
    ideal_headcount: int = Field(default=4, ge=1)
    critical_min: int = Field(default=2, ge=0)

class TeamUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    icon: str | None = None
    color: str | None = None
    ideal_headcount: int | None = Field(default=None, ge=1)
    critical_min: int | None = Field(default=None, ge=0)
    status_note: str | None = None
    active: bool | None = None
    order: int | None = None

class Personnel(BaseModel):
    id: str = Field(default_factory=_uuid)
    name: str
    employee_code: str
    team_id: str | None = None
    role_title: str = "ERT Responder"
    phone: str = ""
    email: str = ""
    presence: Presence = "CHECKED_OUT"
    skills: list[str] = Field(default_factory=list)
    active: bool = True
    last_punch_at: datetime | None = None

class PersonnelCreate(BaseModel):
    name: str = Field(min_length=1)
    team_id: str | None = None
    role_title: str = "ERT Responder"
    phone: str = ""
    email: str = ""
    skills: list[str] = Field(default_factory=list)

class PersonnelUpdate(BaseModel):
    name: str | None = None
    team_id: str | None = None
    role_title: str | None = None
    phone: str | None = None
    email: str = ""
    presence: Presence | None = None
    skills: list[str] | None = None
    active: bool | None = None

class PunchScanRequest(BaseModel):
    code: str = Field(min_length=1)
    note: str = ""
    offline_queued: bool = False
    client_timestamp: datetime | None = None

class PunchEvent(BaseModel):
    id: str = Field(default_factory=_uuid)
    personnel_id: str
    personnel_name: str
    team_id: str | None = None
    type: Literal["IN", "OUT"]
    method: str = "QR_SIM"
    timestamp: datetime = Field(default_factory=_now)
    by_user: str
    note: str = ""
    offline_queued: bool = False

class PunchScanResult(BaseModel):
    event: PunchEvent
    personnel: Personnel

class TeamReadiness(BaseModel):
    team: Team
    on_shift: int
    deployed: int
    ready: int
    indicator: ReadinessIndicator

class EscalationStep(BaseModel):
    step: int
    target: EscalationTarget
    targetTeamIds: list[str] = Field(default_factory=list)
    targetPersonnelIds: list[str] = Field(default_factory=list)
    timeoutMinutes: int
    notifyVia: list[Literal["PUSH", "SMS", "EMAIL", "VOICE"]] = Field(default_factory=lambda: ["PUSH", "VOICE"])

class EscalationPolicy(BaseModel):
    id: str = Field(default_factory=_uuid)
    name: str
    description: str = ""
    incidentPriorities: list[Priority] = Field(default_factory=list)
    steps: list[EscalationStep] = Field(default_factory=list)
    defaultTimeoutMinutes: int = 5
    enabled: bool = True
    createdAt: datetime = Field(default_factory=_now)
    updatedAt: datetime = Field(default_factory=_now)


    autoEscalate: bool = True
    notifyTeamLead: bool = True
    notifyIC: bool = True

class TeamEscalationConfig(BaseModel):
    teamId: str
    policyId: str | None = None
    customSteps: list[EscalationStep] | None = None
    ackTimeoutMinutes: int = 5
    autoEscalate: bool = True
    notifyTeamLead: bool = True
    notifyIC: bool = True

class Incident(BaseModel):
    id: str = Field(default_factory=_uuid)
    ref: str
    type: str
    location: str
    instructions: str = ""
    priority: Priority = "MEDIUM"
    status: Literal["ACTIVE", "ESCALATED", "RESOLVED"] = "ACTIVE"
    announcement_text: str = ""
    target_mode: TargetMode = "TEAMS"
    team_ids: list[str] = Field(default_factory=list)
    personnel_ids: list[str] = Field(default_factory=list)
    created_by: str
    created_by_name: str
    created_at: datetime = Field(default_factory=_now)
    resolved_at: datetime | None = None
    escalation_level: int = 0
    ack_count: int = 0
    alert_count: int = 0
    escalation_policy_id: str | None = None
    last_escalation_at: datetime | None = None
    next_escalation_at: datetime | None = None

class IncidentCreate(BaseModel):
    type: str = Field(min_length=1)
    location: str = Field(min_length=1)
    instructions: str = ""
    priority: Priority = "MEDIUM"
    announcement_text: str = ""
    target_mode: TargetMode = "TEAMS"
    team_ids: list[str] = Field(default_factory=list)
    personnel_ids: list[str] = Field(default_factory=list)
    escalation_policy_id: str | None = None

class Alert(BaseModel):
    id: str = Field(default_factory=_uuid)
    incident_id: str
    incident_ref: str
    incident_type: str
    priority: Priority = "MEDIUM"
    to_personnel_id: str
    to_name: str
    team_id: str | None = None
    acknowledged: bool = False
    acknowledged_at: datetime | None = None
    escalated: bool = False
    escalation_step: int = 0
    escalated_at: datetime | None = None
    escalated_by: str | None = None
    escalation_target: str | None = None
    created_at: datetime = Field(default_factory=_now)

class AlertAck(BaseModel):
    deploy: bool = True

class AuditEntry(BaseModel):
    id: str = Field(default_factory=_uuid)
    timestamp: datetime = Field(default_factory=_now)
    actor_id: str
    actor_name: str
    actor_role: str
    action: str
    entity_type: str
    entity_id: str = ""
    details: str = ""

class Overview(BaseModel):
    server_time: datetime = Field(default_factory=_now)
    presence_counts: dict[str, int]
    readiness: list[TeamReadiness]
    active_incidents: list[Incident]
    incidents_open: int
    alerts_unacked: int
    checked_in_today: int
    recent_audit: list[AuditEntry]
    recent_punches: list[PunchEvent]

ShiftStatus = Literal["SCHEDULED", "ACTIVE", "COMPLETED", "CANCELLED"]

class Shift(BaseModel):
    id: str = Field(default_factory=_uuid)
    name: str
    code: str
    description: str = ""
    site_id: str | None = None
    team_id: str | None = None
    start_time: datetime
    end_time: datetime
    timezone: str = "UTC"
    required_roles: dict[str, int] = Field(default_factory=dict)
    assigned_personnel: list[str] = Field(default_factory=list)
    status: ShiftStatus = "SCHEDULED"
    handover_notes: str = ""
    created_at: datetime = Field(default_factory=_now)
    updated_at: datetime = Field(default_factory=_now)

class ShiftCreate(BaseModel):
    name: str = Field(min_length=1)
    code: str = Field(min_length=1, max_length=10)
    description: str = ""
    site_id: str | None = None
    team_id: str | None = None
    start_time: datetime
    end_time: datetime
    timezone: str = "UTC"
    required_roles: dict[str, int] = Field(default_factory=dict)
    assigned_personnel: list[str] = Field(default_factory=list)

class ShiftUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    site_id: str | None = None
    team_id: str | None = None
    start_time: datetime | None = None
    end_time: datetime | None = None
    timezone: str | None = None
    required_roles: dict[str, int] | None = None
    assigned_personnel: list[str] | None = None
    status: ShiftStatus | None = None
    handover_notes: str | None = None

class ShiftHandover(BaseModel):
    id: str = Field(default_factory=_uuid)
    shift_id: str
    outgoing_personnel_id: str
    incoming_personnel_id: str | None = None
    handover_time: datetime = Field(default_factory=_now)
    notes: str = ""
    status: Literal["PENDING", "COMPLETED", "SKIPPED"] = "PENDING"

class Site(BaseModel):
    id: str = Field(default_factory=_uuid)
    name: str
    code: str
    description: str = ""
    address: str = ""
    timezone: str = "UTC"
    active: bool = True
    created_at: datetime = Field(default_factory=_now)

class SiteCreate(BaseModel):
    name: str = Field(min_length=1)
    code: str = Field(min_length=1, max_length=10)
    description: str = ""
    address: str = ""
    timezone: str = "UTC"


class SiteUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    address: str | None = None
    timezone: str | None = None
    active: bool | None = None
"""Incidents + targeted alert dispatch + acknowledgement tracking + escalation."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.audit import log_audit
from lib.db import db
from lib.dates import aware
from models.ert import Alert, AlertAck, Incident, IncidentCreate, User
from routers.deps import get_current_user, require_roles

router = APIRouter(prefix="/incidents", tags=["incidents"])

ESCALATION_MAX = 3


def _announcement_default(body: IncidentCreate) -> str:
    prio = {"LOW": "Advisory", "MEDIUM": "Medium priority", "HIGH": "High priority", "CRITICAL": "Critical"}[body.priority]
    parts = [
        f"Attention all ERT personnel. This is the Incident Command Centre.",
        f"{prio} incident: {body.type}, reported at {body.location}.",
    ]
    if body.instructions:
        parts.append(body.instructions)
    parts.append("Targeted members, acknowledge immediately.")
    return " ".join(parts)


async def _with_counts(doc: dict) -> Incident:
    doc = dict(doc)
    doc["alert_count"] = await db.alerts.count_documents({"incident_id": doc["id"]})
    doc["ack_count"] = await db.alerts.count_documents({"incident_id": doc["id"], "acknowledged": True})
    return Incident(**{**doc, "created_at": aware(doc.get("created_at")), "resolved_at": aware(doc.get("resolved_at"))})


@router.get("", response_model=list[Incident])
async def list_incidents(status: str | None = None, user: User = Depends(get_current_user)) -> list[Incident]:
    query = {"status": status} if status else {}
    docs = await db.incidents.find(query).sort("created_at", -1).to_list(200)
    return [await _with_counts(d) for d in docs]


@router.post("", response_model=Incident, status_code=201)
async def create_incident(body: IncidentCreate, user: User = Depends(require_roles("IC_OPERATOR", "SYSTEM_ADMIN", "TEAM_LEAD", "RESPONDER"))) -> Incident:
    if body.target_mode == "TEAMS" and not body.team_ids:
        raise HTTPException(status_code=400, detail="Select at least one team to alert")
    if body.target_mode == "PEOPLE" and not body.personnel_ids:
        raise HTTPException(status_code=400, detail="Select at least one person to alert")

    now = datetime.now(timezone.utc)
    seq = await db.incidents.count_documents({}) + 1
    incident = Incident(
        ref=f"INC-{seq:03d}",
        type=body.type.strip(),
        location=body.location.strip(),
        instructions=body.instructions.strip(),
        priority=body.priority,
        status="ACTIVE",
        announcement_text=body.announcement_text.strip() or _announcement_default(body),
        target_mode=body.target_mode,
        team_ids=body.team_ids,
        personnel_ids=body.personnel_ids,
        created_by=user.id,
        created_by_name=user.name,
        created_at=now,
    )
    await db.incidents.insert_one(incident.model_dump())

    if body.target_mode == "ALL":
        people = await db.personnel.find({"active": True}).to_list(2000)
    elif body.target_mode == "TEAMS":
        people = await db.personnel.find({"active": True, "team_id": {"$in": body.team_ids}}).to_list(2000)
    else:
        people = await db.personnel.find({"id": {"$in": body.personnel_ids}, "active": True}).to_list(2000)

    seen: set[str] = set()
    alerts: list[Alert] = []
    for p in people:
        if p["id"] in seen:
            continue
        seen.add(p["id"])
        alerts.append(
            Alert(
                incident_id=incident.id,
                incident_ref=incident.ref,
                incident_type=incident.type,
                priority=incident.priority,
                to_personnel_id=p["id"],
                to_name=p["name"],
                team_id=p.get("team_id"),
                created_at=now,
            )
        )
    if alerts:
        await db.alerts.insert_many([a.model_dump() for a in alerts])

    await log_audit(user.id, user.name, user.role, "INCIDENT_CREATE", "incident", incident.id, f"{incident.ref} — {incident.type} at {incident.location} ({incident.priority})")
    await log_audit(user.id, user.name, user.role, "ALERT_DISPATCH", "incident", incident.id, f"{len(alerts)} alert(s) dispatched — mode {body.target_mode}")
    incident.alert_count = len(alerts)
    incident.ack_count = 0
    return incident


@router.get("/alerts", response_model=list[Alert])
async def list_alerts(
    scope: str = "all",
    incident_id: str | None = None,
    state: str | None = None,
    limit: int = 300,
    user: User = Depends(get_current_user),
) -> list[Alert]:
    query: dict = {}
    if incident_id:
        query["incident_id"] = incident_id
    if state == "unacked":
        query["acknowledged"] = False
    elif state == "acked":
        query["acknowledged"] = True

    if scope == "mine":
        if not user.personnel_id:
            return []
        query["to_personnel_id"] = user.personnel_id
    elif scope == "team":
        if not user.team_id:
            return []
        query["team_id"] = user.team_id

    docs = await db.alerts.find(query).sort("created_at", -1).to_list(min(max(limit, 1), 1000))
    return [
        Alert(**{**d, "created_at": aware(d.get("created_at")), "acknowledged_at": aware(d.get("acknowledged_at"))})
        for d in docs
    ]


@router.post("/alerts/{alert_id}/ack", response_model=Alert)
async def ack_alert(alert_id: str, body: AlertAck, user: User = Depends(require_roles("RESPONDER", "TEAM_LEAD", "IC_OPERATOR", "SYSTEM_ADMIN"))) -> Alert:
    doc = await db.alerts.find_one({"id": alert_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Alert not found")
    if user.role == "RESPONDER" and doc["to_personnel_id"] != user.personnel_id:
        raise HTTPException(status_code=404, detail="Alert not found")
    if user.role == "TEAM_LEAD" and doc.get("team_id") != user.team_id:
        raise HTTPException(status_code=404, detail="Alert not found")

    now = datetime.now(timezone.utc)
    updates: dict = {"acknowledged": True, "acknowledged_at": now}
    await db.alerts.update_one({"id": alert_id}, {"$set": updates})
    await log_audit(user.id, user.name, user.role, "ALERT_ACK", "alert", alert_id, f"{doc['to_name']} acknowledged {doc['incident_ref']} ({doc['incident_type']})")

    if body.deploy:
        await db.personnel.update_one({"id": doc["to_personnel_id"]}, {"$set": {"presence": "DEPLOYED"}})
        await log_audit(user.id, user.name, user.role, "PRESENCE_SET", "personnel", doc["to_personnel_id"], f"{doc['to_name']} deployed to {doc['incident_ref']}")

    fresh = await db.alerts.find_one({"id": alert_id})
    return Alert(**{**fresh, "created_at": aware(fresh.get("created_at")), "acknowledged_at": aware(fresh.get("acknowledged_at"))})


@router.get("/{incident_id}", response_model=dict)
async def get_incident(incident_id: str, user: User = Depends(get_current_user)) -> dict:
    doc = await db.incidents.find_one({"id": incident_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Incident not found")
    inc = await _with_counts(doc)
    alerts = await db.alerts.find({"incident_id": incident_id}).sort("created_at", 1).to_list(1000)
    alert_models = [
        Alert(**{**a, "created_at": aware(a.get("created_at")), "acknowledged_at": aware(a.get("acknowledged_at"))})
        for a in alerts
    ]
    return {"incident": inc, "alerts": alert_models}


@router.post("/{incident_id}/escalate", response_model=Incident)
async def escalate(incident_id: str, user: User = Depends(get_current_user)) -> Incident:
    doc = await db.incidents.find_one({"id": incident_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Incident not found")

    if user.role not in ("IC_OPERATOR", "SYSTEM_ADMIN"):
        # Team leads may escalate only incidents that target their own team (or all-ERT).
        targets_their_team = doc.get("target_mode") == "ALL" or user.team_id in doc.get("team_ids", [])
        if user.role != "TEAM_LEAD" or not targets_their_team:
            raise HTTPException(status_code=403, detail="Your role does not permit escalation on this incident")

    if doc["status"] == "RESOLVED":
        raise HTTPException(status_code=400, detail="Resolved incidents cannot be escalated")

    level = min(doc.get("escalation_level", 0) + 1, ESCALATION_MAX)
    await db.incidents.update_one({"id": incident_id}, {"$set": {"escalation_level": level, "status": "ESCALATED"}})
    await db.alerts.update_many({"incident_id": incident_id, "acknowledged": False}, {"$set": {"escalated": True}})
    await log_audit(user.id, user.name, user.role, "INCIDENT_ESCALATE", "incident", incident_id, f"{doc['ref']} escalated to level {level} — unacknowledged alerts flagged")
    doc["escalation_level"] = level
    doc["status"] = "ESCALATED"
    return await _with_counts(doc)


@router.post("/{incident_id}/resolve", response_model=Incident)
async def resolve(incident_id: str, user: User = Depends(require_roles("IC_OPERATOR", "SYSTEM_ADMIN"))) -> Incident:
    doc = await db.incidents.find_one({"id": incident_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Incident not found")
    if doc["status"] == "RESOLVED":
        raise HTTPException(status_code=400, detail="Incident is already resolved")

    now = datetime.now(timezone.utc)
    await db.incidents.update_one({"id": incident_id}, {"$set": {"status": "RESOLVED", "resolved_at": now}})

    # Stand-down: members deployed to this incident return to AVAILABLE.
    acked = await db.alerts.find({"incident_id": incident_id, "acknowledged": True}).to_list(1000)
    deployed_ids = [a["to_personnel_id"] for a in acked]
    if deployed_ids:
        await db.personnel.update_many({"id": {"$in": deployed_ids}, "presence": "DEPLOYED"}, {"$set": {"presence": "AVAILABLE"}})
    await log_audit(user.id, user.name, user.role, "INCIDENT_RESOLVE", "incident", incident_id, f"{doc['ref']} resolved — deployed members stood down to AVAILABLE")

    doc["status"] = "RESOLVED"
    doc["resolved_at"] = now
    return await _with_counts(doc)

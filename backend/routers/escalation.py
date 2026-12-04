"""Escalation policies and auto-escalation engine."""

from datetime import datetime, timezone, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks

from lib.audit import log_audit
from lib.db import db
from lib.dates import aware
from models.ert import (
    Alert,
    EscalationPolicy,
    EscalationStep,
    EscalationTarget,
    Incident,
    TeamEscalationConfig,
    User,
)
from routers.deps import get_current_user, require_roles

router = APIRouter(prefix="/escalation", tags=["escalation"])


# Default escalation policy
DEFAULT_POLICY = EscalationPolicy(
    id="default",
    name="Standard Escalation",
    description="Default escalation: Team Lead → IC → All Teams",
    incidentPriorities=["HIGH", "CRITICAL"],
    steps=[
        {"step": 1, "target": "TEAM_LEAD", "timeoutMinutes": 5, "notifyVia": ["PUSH", "VOICE"]},
        {"step": 2, "target": "IC", "timeoutMinutes": 10, "notifyVia": ["PUSH", "VOICE"]},
        {"step": 3, "target": "ALL_TEAMS", "timeoutMinutes": 15, "notifyVia": ["PUSH", "VOICE", "SMS"]},
    ],
    defaultTimeoutMinutes=5,
    enabled=True,
)


async def _get_policies() -> list[dict]:
    docs = await db.escalation_policies.find({"enabled": True}).to_list(100)
    return docs


async def _get_policy(policy_id: str) -> dict | None:
    return await db.escalation_policies.find_one({"id": policy_id})


async def _get_team_config(team_id: str) -> dict | None:
    return await db.team_escalation_config.find_one({"teamId": team_id})


def _calculate_next_escalation(policy: dict, current_step: int, base_time: datetime) -> datetime | None:
    """Calculate next escalation time based on policy steps."""
    steps = policy.get("steps", [])
    if current_step >= len(steps):
        return None
    step = steps[current_step]
    return base_time + timedelta(minutes=step["timeoutMinutes"])


async def _escalate_alert(alert_id: str, incident: dict, policy: dict, step: int, background_tasks: BackgroundTasks):
    """Escalate a single alert to the next step."""
    alert_doc = await db.alerts.find_one({"id": alert_id})
    if not alert_doc or alert_doc.get("acknowledged"):
        return

    policy_steps = policy.get("steps", [])
    step_index = min(len(policy.get("steps", [])) - 1, alert_doc.get("escalation_step", 0))
    step = policy["steps"][step_index]

    # Determine target personnel
    target_personnel = []
    if step["target"] == "TEAM_LEAD":
        # Find team lead for the alert's team
        team_lead = await db.personnel.find_one({
            "team_id": alert_doc.get("team_id"),
            "role": "TEAM_LEAD",
            "active": True
        })
        if team_lead:
            target_personnel.append(team_lead)
    elif step["target"] == "IC":
        # Find IC operators
        ics = await db.personnel.find({"role": "IC_OPERATOR", "active": True}).to_list(10)
        target_personnel.extend(ics)
    elif step["target"] == "ALL_TEAMS":
        # All active personnel
        people = await db.personnel.find({"active": True}).to_list(1000)
        target_personnel.extend(people)

    # Create new alerts for escalation targets
    now = datetime.now(timezone.utc)
    new_alerts = []
    for person in target_personnel:
        if person["id"] == alert_doc["to_personnel_id"]:
            continue  # Don't re-alert the same person
        new_alerts.append({
            "incident_id": alert_doc["incident_id"],
            "incident_ref": alert_doc["incident_ref"],
            "incident_type": alert_doc["incident_type"],
            "priority": alert_doc["priority"],
            "to_personnel_id": person["id"],
            "to_name": person["name"],
            "team_id": person.get("team_id"),
            "created_at": datetime.now(timezone.utc),
            "escalation_step": alert_doc.get("escalation_step", 0) + 1,
            "escalated_at": datetime.now(timezone.utc),
            "escalated_by": "AUTO",
            "escalation_target": step["target"],
        })

    if new_alerts:
        await db.alerts.insert_many(new_alerts)

    # Update original alert
    next_escalation_time = None
    if len(policy.get("steps", [])) > alert_doc.get("escalation_step", 0) + 1:
        next_step = policy["steps"][alert_doc.get("escalation_step", 0) + 1]
        next_escalation_time = datetime.now(timezone.utc) + timedelta(minutes=next_step["timeoutMinutes"])

    await db.alerts.update_one(
        {"id": alert_doc["id"]},
        {"$set": {
            "escalated": True,
            "escalation_step": alert_doc.get("escalation_step", 0) + 1,
            "escalated_at": datetime.now(timezone.utc),
            "escalated_by": "AUTO",
            "escalation_target": step["target"],
            "next_escalation_at": next_escalation_time,
        }}
    )

    # Log audit
    await log_audit(
        "SYSTEM", "AUTO", "SYSTEM",
        "ALERT_ESCALATED", "alert", new_alerts[0]["id"] if new_alerts else "",
        f"Auto-escalated alert {alert_doc['id']} to step {step['step']} ({step['target']})"
    )


async def _check_escalations():
    """Background job to check and process pending escalations."""
    now = datetime.now(timezone.utc)

    # Find unacknowledged alerts that have a next_escalation_at in the past
    alerts = await db.alerts.find({
        "acknowledged": False,
        "next_escalation_at": {"$lte": now, "$ne": None}
    }).to_list(100)

    for alert in alerts:
        incident = await db.incidents.find_one({"id": alert["incident_id"]})
        if not incident or incident.get("status") == "RESOLVED":
            continue

        # Get applicable policy
        policy_id = incident.get("escalation_policy_id")
        policy = None
        if policy_id:
            policy_doc = await db.escalation_policies.find_one({"id": policy_id, "enabled": True})
            if policy_doc:
                policy = policy_doc
        if not policy:
            # Check team config
            team_config = await db.team_escalation_config.find_one({"teamId": alert.get("team_id")})
            if team_config and team_config.get("policyId"):
                policy_doc = await db.escalation_policies.find_one({"id": team_config["policyId"], "enabled": True})
                if policy_doc:
                    policy = policy_doc
        if not policy:
            # Use default policy
            policy = DEFAULT_POLICY.model_dump()

        # Check if this alert needs escalation
        current_step = alert.get("escalation_step", 0)
        policy_steps = policy.get("steps", [])
        if current_step < len(policy_steps):
            # Escalate
            background_tasks = BackgroundTasks()
            await _escalate_alert(alert["id"], alert, policy, current_step, background_tasks)


@router.get("/policies", response_model=list[dict])
async def list_policies(user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR"))) -> list[dict]:
    docs = await db.escalation_policies.find().to_list(100)
    return [doc for doc in docs]


@router.post("/policies", response_model=dict)
async def create_policy(policy: dict, user: User = Depends(require_roles("SYSTEM_ADMIN"))) -> dict:
    policy["id"] = str(uuid.uuid4())
    policy["createdAt"] = datetime.now(timezone.utc)
    policy["updatedAt"] = datetime.now(timezone.utc)
    await db.escalation_policies.insert_one(policy)
    return policy


@router.patch("/policies/{policy_id}", response_model=dict)
async def update_policy(policy_id: str, updates: dict, user: User = Depends(require_roles("SYSTEM_ADMIN"))) -> dict:
    updates["updatedAt"] = datetime.now(timezone.utc)
    result = await db.escalation_policies.update_one({"id": policy_id}, {"$set": updates})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Policy not found")
    return await db.escalation_policies.find_one({"id": policy_id})


@router.delete("/policies/{policy_id}")
async def delete_policy(policy_id: str, user: User = Depends(require_roles("SYSTEM_ADMIN"))):
    result = await db.escalation_policies.delete_one({"id": policy_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Policy not found")
    return {"ok": True}


@router.get("/team-config/{team_id}")
async def get_team_config(team_id: str, user: User = Depends(require_roles("SYSTEM_ADMIN", "TEAM_LEAD", "IC_OPERATOR"))) -> dict | None:
    config = await db.team_escalation_config.find_one({"teamId": team_id})
    return config


@router.patch("/team-config/{team_id}")
async def update_team_config(team_id: str, config: dict, user: User = Depends(require_roles("SYSTEM_ADMIN", "TEAM_LEAD"))) -> dict:
    config["teamId"] = team_id
    config["updatedAt"] = datetime.now(timezone.utc)
    await db.team_escalation_config.update_one(
        {"teamId": team_id},
        {"$set": config},
        upsert=True
    )
    return await db.team_escalation_config.find_one({"teamId": team_id})


@router.post("/check-now")
async def trigger_escalation_check(background_tasks: BackgroundTasks, user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR"))):
    """Manually trigger escalation check (for testing or manual override)."""
    background_tasks.add_task(_check_escalations)
    return {"ok": True, "message": "Escalation check triggered"}

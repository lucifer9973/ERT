"""Aggregated operational overview powering dashboards + the command wall."""

from collections import Counter
from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from lib.db import db
from lib.dates import aware
from models.ert import PRESENCES, AuditEntry, Overview, PunchEvent, User
from routers.deps import get_current_user
from routers.teams import team_readiness

router = APIRouter(tags=["overview"])


@router.get("/overview", response_model=Overview)
async def overview(user: User = Depends(get_current_user)) -> Overview:
    now = datetime.now(timezone.utc)

    people = await db.personnel.find({"active": True}).to_list(2000)
    counts = Counter(p.get("presence", "CHECKED_OUT") for p in people)
    presence_counts = {p: counts.get(p, 0) for p in PRESENCES}

    team_docs = await db.teams.find().sort("order", 1).to_list(200)
    readiness = [await team_readiness(d) for d in team_docs]

    active_docs = await db.incidents.find({"status": {"$in": ["ACTIVE", "ESCALATED"]}}).sort("created_at", -1).to_list(50)
    from routers.incidents import _with_counts

    active_incidents = [await _with_counts(d) for d in active_docs]

    alerts_unacked = await db.alerts.count_documents({"acknowledged": False})

    start_today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    checked_in_today = await db.punch_events.count_documents({"type": "IN", "timestamp": {"$gte": start_today}})

    audit_docs = await db.audit_log.find().sort("timestamp", -1).to_list(12)
    recent_audit = [AuditEntry(**{**d, "timestamp": aware(d.get("timestamp"))}) for d in audit_docs]

    punch_docs = await db.punch_events.find().sort("timestamp", -1).to_list(10)
    recent_punches = [PunchEvent(**{**d, "timestamp": aware(d.get("timestamp"))}) for d in punch_docs]

    return Overview(
        server_time=now,
        presence_counts=presence_counts,
        readiness=readiness,
        active_incidents=active_incidents,
        incidents_open=len(active_incidents),
        alerts_unacked=alerts_unacked,
        checked_in_today=checked_in_today,
        recent_audit=recent_audit,
        recent_punches=recent_punches,
    )

"""QR punch-in/out simulation: kiosk scan endpoint + recent punch feed."""

import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.audit import log_audit
from lib.db import db
from lib.dates import aware
from models.ert import PunchEvent, PunchScanRequest, PunchScanResult, Personnel, User
from routers.deps import require_roles

router = APIRouter(prefix="/punch", tags=["punch"])

# Presences that mean the member is not currently on shift / on site.
PUNCHABLE_IN = {"CHECKED_OUT", "OFF_DUTY"}


@router.post("/scan", response_model=PunchScanResult)
async def scan(body: PunchScanRequest, user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD", "RESPONDER"))) -> PunchScanResult:
    code = body.code.strip()
    if not code:
        raise HTTPException(status_code=400, detail="Scan code is required")

    doc = await db.personnel.find_one({"employee_code": {"$regex": f"^{re.escape(code)}$", "$options": "i"}})
    if not doc:
        doc = await db.personnel.find_one({"id": code})
    if not doc or not doc.get("active"):
        raise HTTPException(status_code=404, detail="No active ERT member matches that code")

    if body.client_timestamp is not None:
        now = body.client_timestamp
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)
    else:
        now = datetime.now(timezone.utc)

    punching_in = doc.get("presence") in PUNCHABLE_IN
    new_presence = "ON_SITE" if punching_in else "CHECKED_OUT"

    event = PunchEvent(
        personnel_id=doc["id"],
        personnel_name=doc["name"],
        team_id=doc.get("team_id"),
        type="IN" if punching_in else "OUT",
        method="QR_SIM",
        timestamp=now,
        by_user=user.name,
        note=body.note,
        offline_queued=body.offline_queued,
    )
    await db.personnel.update_one({"id": doc["id"]}, {"$set": {"presence": new_presence, "last_punch_at": now}})
    await db.punch_events.insert_one(event.model_dump())

    suffix = " (offline queue replay)" if body.offline_queued else ""
    await log_audit(
        user.id, user.name, user.role,
        "PUNCH_IN" if punching_in else "PUNCH_OUT",
        "personnel", doc["id"],
        f"{doc['name']} punched {'IN' if punching_in else 'OUT'} via kiosk scan — now {new_presence}{suffix}",
    )
    return PunchScanResult(
        event=event,
        personnel=Personnel(**{**doc, "presence": new_presence, "last_punch_at": now}),
    )


@router.get("/events", response_model=list[PunchEvent])
async def recent_events(limit: int = 20, user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD", "RESPONDER", "COMMAND_DISPLAY"))) -> list[PunchEvent]:
    docs = await db.punch_events.find().sort("timestamp", -1).to_list(min(max(limit, 1), 200))
    return [PunchEvent(**{**d, "timestamp": aware(d.get("timestamp"))}) for d in docs]

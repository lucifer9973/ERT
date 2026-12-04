"""Personnel directory: roster CRUD, presence updates, per-person punch history."""

import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.audit import log_audit
from lib.db import db
from lib.dates import aware
from models.ert import Personnel, PersonnelCreate, PersonnelUpdate, User
from routers.deps import get_current_user, require_roles

router = APIRouter(prefix="/personnel", tags=["personnel"])

SELF_PRESENCES = {"AVAILABLE", "ON_SITE", "UNAVAILABLE", "OFF_DUTY"}


@router.get("", response_model=list[Personnel])
async def list_personnel(
    team_id: str | None = None,
    presence: str | None = None,
    q: str | None = None,
    user: User = Depends(get_current_user),
) -> list[Personnel]:
    query: dict = {}
    if team_id:
        query["team_id"] = team_id
    if presence:
        query["presence"] = presence
    if q:
        query["$or"] = [
            {"name": {"$regex": re.escape(q), "$options": "i"}},
            {"employee_code": {"$regex": re.escape(q), "$options": "i"}},
        ]
    docs = await db.personnel.find(query).sort("name", 1).to_list(2000)
    return [Personnel(**{**d, "last_punch_at": aware(d.get("last_punch_at"))}) for d in docs]


@router.get("/{personnel_id}", response_model=Personnel)
async def get_personnel(personnel_id: str, user: User = Depends(get_current_user)) -> Personnel:
    doc = await db.personnel.find_one({"id": personnel_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Personnel not found")
    return Personnel(**{**doc, "last_punch_at": aware(doc.get("last_punch_at"))})


@router.get("/{personnel_id}/punches", response_model=list[dict])
async def personnel_punches(personnel_id: str, user: User = Depends(get_current_user)) -> list[dict]:
    doc = await db.personnel.find_one({"id": personnel_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Personnel not found")
    events = await db.punch_events.find({"personnel_id": personnel_id}).sort("timestamp", -1).to_list(50)
    out = []
    for e in events:
        e["timestamp"] = aware(e.get("timestamp"))
        e.pop("_id", None)
        out.append(e)
    return out


@router.post("", response_model=Personnel, status_code=201)
async def create_personnel(body: PersonnelCreate, user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR"))) -> Personnel:
    if body.team_id:
        team = await db.teams.find_one({"id": body.team_id})
        if not team:
            raise HTTPException(status_code=404, detail="Team not found")

    codes = await db.personnel.distinct("employee_code")
    nums = [int(c.split("-")[1]) for c in codes if "-" in c and c.split("-")[1].isdigit()]
    code = f"ERT-{max(nums) + 1:04d}" if nums else "ERT-0001"

    person = Personnel(**body.model_dump() | {"employee_code": code})
    await db.personnel.insert_one(person.model_dump())
    await log_audit(user.id, user.name, user.role, "PERSONNEL_CREATE", "personnel", person.id, f"{person.name} ({person.employee_code}) added to the directory")
    return person


@router.patch("/{personnel_id}", response_model=Personnel)
async def update_personnel(personnel_id: str, body: PersonnelUpdate, user: User = Depends(get_current_user)) -> Personnel:
    doc = await db.personnel.find_one({"id": personnel_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Personnel not found")

    updates = body.model_dump(exclude_unset=True)
    if user.role == "SYSTEM_ADMIN":
        pass
    elif user.role == "TEAM_LEAD":
        if doc.get("team_id") != user.team_id:
            raise HTTPException(status_code=404, detail="Personnel not in your team")
        if set(updates) - {"presence"}:
            raise HTTPException(status_code=403, detail="Team leads may only update member presence")
    elif user.role == "RESPONDER":
        if personnel_id != user.personnel_id:
            raise HTTPException(status_code=404, detail="Not your record")
        if set(updates) - {"presence"} or updates.get("presence") not in SELF_PRESENCES:
            raise HTTPException(status_code=403, detail="Responders may only set their own availability")
    else:
        raise HTTPException(status_code=403, detail="Your role does not permit this action")

    if not updates:
        raise HTTPException(status_code=400, detail="Nothing to update")

    await db.personnel.update_one({"id": personnel_id}, {"$set": updates})
    merged = {**doc, **updates}
    if "presence" in updates:
        await log_audit(user.id, user.name, user.role, "PRESENCE_SET", "personnel", personnel_id, f"{merged['name']} presence set to {updates['presence']}")
    else:
        await log_audit(user.id, user.name, user.role, "PERSONNEL_UPDATE", "personnel", personnel_id, f"{merged['name']} updated: {', '.join(updates.keys())}")
    return Personnel(**{**merged, "last_punch_at": aware(merged.get("last_punch_at"))})

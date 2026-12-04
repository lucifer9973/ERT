"""Shift scheduling, handover, and site management."""

from datetime import datetime, timezone, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.audit import log_audit
from lib.db import db
from lib.dates import aware
from models.ert import (
    Shift,
    ShiftCreate,
    ShiftUpdate,
    ShiftHandover,
    Site,
    SiteCreate,
    SiteUpdate,
    Team,
    Personnel,
    User,
)
from routers.deps import get_current_user, require_roles

router = APIRouter(prefix="/shifts", tags=["shifts"])


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def _check_shift_conflicts(team_id: str | None, site_id: str | None, start: datetime, end: datetime, exclude_id: str | None = None) -> list[dict]:
    """Check for overlapping shifts for the same team/site."""
    query = {
        "$or": [
            {"start_time": {"$lt": end}, "end_time": {"$gt": start}},
        ]
    }
    if team_id:
        query["team_id"] = team_id
    if site_id:
        query["site_id"] = site_id
    if exclude_id:
        query["id"] = {"$ne": exclude_id}
    return await db.shifts.find(query).to_list(100)


async def _check_personnel_availability(personnel_ids: list[str], start: datetime, end: datetime, exclude_id: str | None = None) -> list[dict]:
    """Check if personnel are already assigned to overlapping shifts."""
    if not personnel_ids:
        return []
    query = {
        "assigned_personnel": {"$in": personnel_ids},
        "start_time": {"$lt": end},
        "end_time": {"$gt": start},
    }
    if exclude_id:
        query["id"] = {"$ne": exclude_id}
    return await db.shifts.find(query).to_list(100)


@router.get("", response_model=list[Shift])
async def list_shifts(
    status: str | None = None,
    team_id: str | None = None,
    site_id: str | None = None,
    from_date: datetime | None = Query(None),
    to_date: datetime | None = Query(None),
    limit: int = 200,
    user: User = Depends(get_current_user),
) -> list[Shift]:
    query = {}
    if status:
        query["status"] = status
    if team_id:
        query["team_id"] = team_id
    if site_id:
        query["site_id"] = site_id
    if from_date:
        query["end_time"] = {"$gte": from_date}
    if to_date:
        query["start_time"] = {"$lte": to_date}

    docs = await db.shifts.find(query).sort("start_time", 1).to_list(limit)
    return [Shift(**{**d, "start_time": aware(d.get("start_time")), "end_time": aware(d.get("end_time")), "created_at": aware(d.get("created_at")), "updated_at": aware(d.get("updated_at"))}) for d in docs]


@router.post("", response_model=Shift, status_code=201)
async def create_shift(body: ShiftCreate, user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD"))) -> Shift:
    if body.start_time >= body.end_time:
        raise HTTPException(status_code=400, detail="Start time must be before end time")

    # Check for team/site conflicts
    conflicts = await _check_shift_conflicts(body.team_id, body.site_id, body.start_time, body.end_time)
    if conflicts:
        raise HTTPException(status_code=409, detail=f"Shift conflicts with {len(conflicts)} existing shift(s)")

    # Check personnel availability
    unavailable = await _check_personnel_availability(body.assigned_personnel, body.start_time, body.end_time)
    if unavailable:
        raise HTTPException(status_code=409, detail=f"{len(unavailable)} personnel already assigned to overlapping shifts")

    now = datetime.now(timezone.utc)
    shift = Shift(
        name=body.name.strip(),
        code=body.code.strip().upper(),
        description=body.description.strip(),
        site_id=body.site_id,
        team_id=body.team_id,
        start_time=body.start_time,
        end_time=body.end_time,
        timezone=body.timezone or "UTC",
        required_roles=body.required_roles or {},
        assigned_personnel=body.assigned_personnel or [],
        status="SCHEDULED",
        created_at=_now(),
        updated_at=_now(),
    )
    await db.shifts.insert_one(shift.model_dump())

    # Update personnel assigned_shifts if needed
    if shift.assigned_personnel:
        await db.personnel.update_many(
            {"id": {"$in": shift.assigned_personnel}},
            {"$addToSet": {"assigned_shifts": shift.id}}
        )

    return shift


# Static single-segment routes must be declared before /{shift_id} or they get captured as a shift id.

# Site management
@router.get("/sites", response_model=list[dict])
async def list_sites(active_only: bool = True, user: User = Depends(get_current_user)) -> list[dict]:
    query = {"active": True} if active_only else {}
    docs = await db.sites.find(query).to_list(200)
    return docs


@router.post("/sites", response_model=dict, status_code=201)
async def create_site(body: SiteCreate, user: User = Depends(require_roles("SYSTEM_ADMIN"))) -> dict:
    now = datetime.now(timezone.utc)
    site = Site(
        name=body.name.strip(),
        code=body.code.strip().upper(),
        description=body.description.strip(),
        address=body.address.strip(),
        timezone=body.timezone or "UTC",
        active=True,
        created_at=now,
    )
    await db.sites.insert_one(site.model_dump())
    return site.model_dump()


@router.patch("/sites/{site_id}", response_model=dict)
async def update_site(site_id: str, body: SiteUpdate, user: User = Depends(require_roles("SYSTEM_ADMIN"))) -> dict:
    doc = await db.sites.find_one({"id": site_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Site not found")

    updates = body.model_dump(exclude_unset=True)
    updates["updated_at"] = datetime.now(timezone.utc)
    await db.sites.update_one({"id": site_id}, {"$set": updates})
    return await db.sites.find_one({"id": site_id})


@router.get("/upcoming", response_model=list[Shift])
async def upcoming_shifts(
    hours: int = Query(24, ge=1, le=168),
    team_id: str | None = None,
    site_id: str | None = None,
    user: User = Depends(get_current_user),
) -> list[Shift]:
    now = datetime.now(timezone.utc)
    until = now + timedelta(hours=hours)
    query = {
        "start_time": {"$gte": now, "$lte": until},
        "status": {"$in": ["SCHEDULED", "ACTIVE"]},
    }
    if team_id:
        query["team_id"] = team_id
    if site_id:
        query["site_id"] = site_id

    docs = await db.shifts.find(query).sort("start_time", 1).to_list(200)
    return [Shift(**{**d, "start_time": aware(d.get("start_time")), "end_time": aware(d.get("end_time")), "created_at": aware(d.get("created_at")), "updated_at": aware(d.get("updated_at"))}) for d in docs]


@router.get("/handover-due", response_model=list[Shift])
async def shifts_needing_handover(user: User = Depends(get_current_user)) -> list[Shift]:
    """Get shifts ending in the next 2 hours that need handover."""
    now = datetime.now(timezone.utc)
    soon = now + timedelta(hours=2)
    docs = await db.shifts.find({
        "end_time": {"$gte": now, "$lte": soon},
        "status": {"$in": ["SCHEDULED", "ACTIVE"]},
    }).sort("end_time", 1).to_list(50)
    return [Shift(**{**d, "start_time": aware(d.get("start_time")), "end_time": aware(d.get("end_time")), "created_at": aware(d.get("created_at")), "updated_at": aware(d.get("updated_at"))}) for d in docs]


@router.get("/handovers/{shift_id}", response_model=list[ShiftHandover])
async def list_handovers(shift_id: str, user: User = Depends(get_current_user)) -> list[ShiftHandover]:
    docs = await db.shift_handovers.find({"shift_id": shift_id}).sort("handover_time", -1).to_list(100)
    return [ShiftHandover(**{**d, "handover_time": aware(d.get("handover_time"))}) for d in docs]


@router.get("/{shift_id}", response_model=Shift)
async def get_shift(shift_id: str, user: User = Depends(get_current_user)) -> Shift:
    doc = await db.shifts.find_one({"id": shift_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Shift not found")
    return Shift(**{**doc, "start_time": aware(doc.get("start_time")), "end_time": aware(doc.get("end_time")), "created_at": aware(doc.get("created_at")), "updated_at": aware(doc.get("updated_at"))})


@router.patch("/{shift_id}", response_model=Shift)
async def update_shift(shift_id: str, body: ShiftUpdate, user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD"))) -> Shift:
    doc = await db.shifts.find_one({"id": shift_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Shift not found")

    updates = body.model_dump(exclude_unset=True)
    if "start_time" in updates and "end_time" in updates:
        if updates["start_time"] >= updates["end_time"]:
            raise HTTPException(status_code=400, detail="Start time must be before end time")
    elif "start_time" in updates:
        if updates["start_time"] >= doc["end_time"]:
            raise HTTPException(status_code=400, detail="Start time must be before end time")
    elif "end_time" in updates:
        if doc["start_time"] >= updates["end_time"]:
            raise HTTPException(status_code=400, detail="End time must be after start time")

    # Check conflicts if time or team/site changed
    new_start = updates.get("start_time", doc["start_time"])
    new_end = updates.get("end_time", doc["end_time"])
    new_team = updates.get("team_id", doc.get("team_id"))
    new_site = updates.get("site_id", doc.get("site_id"))
    new_personnel = updates.get("assigned_personnel")

    conflicts = await _check_shift_conflicts(new_team, new_site, new_start, new_end, exclude_id=doc["id"])
    if conflicts:
        raise HTTPException(status_code=409, detail="Updated shift conflicts with existing shift(s)")

    if "assigned_personnel" in updates:
        unavailable = await _check_personnel_availability(updates["assigned_personnel"], new_start, new_end, exclude_id=doc["id"])
        if unavailable:
            raise HTTPException(status_code=409, detail="Some personnel already assigned to overlapping shifts")

    updates["updated_at"] = datetime.now(timezone.utc)
    await db.shifts.update_one({"id": shift_id}, {"$set": updates})

    doc.update(updates)
    return Shift(**{**doc, "start_time": aware(doc.get("start_time")), "end_time": aware(doc.get("end_time")), "created_at": aware(doc.get("created_at")), "updated_at": aware(doc.get("updated_at"))})


@router.post("/{shift_id}/handover", response_model=ShiftHandover)
async def handover_shift(shift_id: str, body: ShiftHandover, user: User = Depends(require_roles("TEAM_LEAD", "IC_OPERATOR", "SYSTEM_ADMIN"))) -> ShiftHandover:
    shift = await db.shifts.find_one({"id": body.shift_id})
    if not shift:
        raise HTTPException(status_code=404, detail="Shift not found")

    # Verify outgoing personnel is assigned to shift
    if body.outgoing_personnel_id not in shift.get("assigned_personnel", []):
        raise HTTPException(status_code=400, detail="Outgoing personnel not assigned to this shift")

    # If incoming provided, verify they're assigned or available
    if body.incoming_personnel_id:
        incoming = await db.personnel.find_one({"id": body.incoming_personnel_id})
        if not incoming or not incoming.get("active"):
            raise HTTPException(status_code=404, detail="Incoming personnel not found or inactive")

    handover = ShiftHandover(
        shift_id=body.shift_id,
        outgoing_personnel_id=body.outgoing_personnel_id,
        incoming_personnel_id=body.incoming_personnel_id,
        handover_time=datetime.now(timezone.utc),
        notes=body.notes,
        status="COMPLETED",
    )
    await db.shift_handovers.insert_one(handover.model_dump())

    # Update shift assigned personnel if incoming provided
    if body.incoming_personnel_id:
        await db.shifts.update_one(
            {"id": body.shift_id},
            {"$addToSet": {"assigned_personnel": body.incoming_personnel_id}}
        )
        # Remove outgoing if no longer needed
        await db.shifts.update_one(
            {"id": body.shift_id},
            {"$pull": {"assigned_personnel": body.outgoing_personnel_id}}
        )

    # Update shift status if it's active and handover completed
    await db.shifts.update_one({"id": body.shift_id}, {"$set": {"handover_notes": body.notes, "updated_at": datetime.now(timezone.utc)}})

    return ShiftHandover(**{**body.model_dump(), "handover_time": datetime.now(timezone.utc), "status": "COMPLETED"})

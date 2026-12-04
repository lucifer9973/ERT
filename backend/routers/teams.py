"""Teams: configurable list (add / rename / retire / thresholds) + readiness rollup."""

from fastapi import APIRouter, Depends, HTTPException

from lib.audit import log_audit
from lib.db import db
from models.ert import ON_SHIFT_PRESENCES, Team, TeamCreate, TeamReadiness, TeamUpdate, User
from routers.deps import get_current_user, require_roles

router = APIRouter(prefix="/teams", tags=["teams"])


async def team_readiness(doc: dict) -> TeamReadiness:
    team = Team(**doc)
    members = await db.personnel.find({"team_id": team.id, "active": True}).to_list(1000)
    on_shift = sum(1 for m in members if m.get("presence") in ON_SHIFT_PRESENCES)
    deployed = sum(1 for m in members if m.get("presence") == "DEPLOYED")
    ready = sum(1 for m in members if m.get("presence") in ("ON_SITE", "AVAILABLE"))
    if on_shift >= team.ideal_headcount:
        indicator = "IDEAL"
    elif on_shift >= team.critical_min:
        indicator = "NON_IDEAL"
    else:
        indicator = "CRITICAL"
    return TeamReadiness(team=team, on_shift=on_shift, deployed=deployed, ready=ready, indicator=indicator)


@router.get("", response_model=list[TeamReadiness])
async def list_teams(active_only: bool = False, user: User = Depends(get_current_user)) -> list[TeamReadiness]:
    query = {"active": True} if active_only else {}
    docs = await db.teams.find(query).sort("order", 1).to_list(200)
    return [await team_readiness(d) for d in docs]


@router.post("", response_model=TeamReadiness, status_code=201)
async def create_team(body: TeamCreate, user: User = Depends(require_roles("SYSTEM_ADMIN"))) -> TeamReadiness:
    existing = await db.teams.find_one({"code": body.code.upper()})
    if existing:
        raise HTTPException(status_code=400, detail=f"Team code {body.code.upper()} is already in use")
    if body.critical_min > body.ideal_headcount:
        raise HTTPException(status_code=400, detail="Critical minimum cannot exceed ideal headcount")
    top = await db.teams.find_one(sort=[("order", -1)])
    team = Team(
        **body.model_dump() | {"code": body.code.upper(), "order": (top["order"] + 1) if top else 0}
    )
    await db.teams.insert_one(team.model_dump())
    await log_audit(user.id, user.name, user.role, "TEAM_CREATE", "team", team.id, f"Team '{team.name}' ({team.code}) created — ideal {team.ideal_headcount}, critical {team.critical_min}")
    return await team_readiness(team.model_dump())


@router.patch("/{team_id}", response_model=TeamReadiness)
async def update_team(team_id: str, body: TeamUpdate, user: User = Depends(require_roles("SYSTEM_ADMIN"))) -> TeamReadiness:
    doc = await db.teams.find_one({"id": team_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Team not found")

    updates = body.model_dump(exclude_unset=True)
    if "name" in updates and not str(updates["name"]).strip():
        raise HTTPException(status_code=400, detail="Team name cannot be empty")
    ideal = updates.get("ideal_headcount", doc["ideal_headcount"])
    critical = updates.get("critical_min", doc["critical_min"])
    if critical > ideal:
        raise HTTPException(status_code=400, detail="Critical minimum cannot exceed ideal headcount")
    if "code" in updates:
        updates["code"] = str(updates["code"]).upper()
        clash = await db.teams.find_one({"code": updates["code"], "id": {"$ne": team_id}})
        if clash:
            raise HTTPException(status_code=400, detail=f"Team code {updates['code']} is already in use")

    if not updates:
        raise HTTPException(status_code=400, detail="Nothing to update")

    await db.teams.update_one({"id": team_id}, {"$set": updates})
    new_doc = {**doc, **updates}
    if "active" in updates:
        await log_audit(user.id, user.name, user.role, "TEAM_RETIRE" if not updates["active"] else "TEAM_RESTORE", "team", team_id, f"Team '{new_doc['name']}' {'retired' if not updates['active'] else 'reactivated'}")
    else:
        await log_audit(user.id, user.name, user.role, "TEAM_UPDATE", "team", team_id, f"Team '{new_doc['name']}' updated: {', '.join(updates.keys())}")
    return await team_readiness(new_doc)

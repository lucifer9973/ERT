"""Demo-persona authentication: httpOnly session cookie + /me + login-page personas."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from lib.audit import log_audit
from lib.db import db
from models.ert import LoginRequest, Persona, ROLE_LABELS, User
from routers.deps import SESSION_COOKIE, SESSION_TTL, get_current_user, new_session_token

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=User)
async def login(body: LoginRequest, response: Response) -> User:
    username = body.username.strip().lower()
    udoc = await db.users.find_one({"username": username})
    if not udoc or udoc.get("pin") != body.pin.strip():
        raise HTTPException(status_code=401, detail="Invalid username or PIN")

    now = datetime.now(timezone.utc)
    token = new_session_token()
    await db.sessions.insert_one(
        {
            "token": token,
            "user_id": udoc["id"],
            "created_at": now,
            "expires_at": now + SESSION_TTL,
        }
    )
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        samesite="lax",
        path="/",
    )
    user = User(**udoc)
    await log_audit(user.id, user.name, user.role, "AUTH_LOGIN", "user", user.id, f"{user.name} signed in ({ROLE_LABELS[user.role]})")
    return user


@router.post("/logout")
async def logout(request: Request, response: Response) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        sess = await db.sessions.find_one({"token": token})
        if sess:
            udoc = await db.users.find_one({"id": sess["user_id"]}, {"id": 1, "name": 1, "role": 1})
            if udoc:
                await log_audit(udoc["id"], udoc["name"], udoc["role"], "AUTH_LOGOUT", "user", udoc["id"], f"{udoc['name']} signed out")
        await db.sessions.delete_one({"token": token})
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/me", response_model=User)
async def me(user: User = Depends(get_current_user)) -> User:
    return user


@router.get("/personas", response_model=list[Persona])
async def personas() -> list[Persona]:
    """Demo credentials for the prototype login page / reviewer quick-switcher."""
    docs = await db.users.find().sort("role", 1).to_list(50)
    return [
        Persona(
            username=d["username"],
            pin=d.get("pin", ""),
            name=d["name"],
            role=d["role"],
            role_title=ROLE_LABELS.get(d["role"], d["role"]),
        )
        for d in docs
    ]

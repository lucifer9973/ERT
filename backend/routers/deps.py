"""Shared auth dependencies: session-cookie principal + role gates (RBAC, single org)."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import Depends, HTTPException, Request

from lib.db import db
from models.ert import Role, User

SESSION_COOKIE = "ert_session"
SESSION_TTL = timedelta(days=7)


def new_session_token() -> str:
    return uuid4().hex


async def get_current_user(request: Request) -> User:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Not signed in")

    sess = await db.sessions.find_one({"token": token})
    if not sess:
        raise HTTPException(status_code=401, detail="Session expired — sign in again")

    expires = sess.get("expires_at")
    if isinstance(expires, datetime):
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires < datetime.now(timezone.utc):
            await db.sessions.delete_one({"token": token})
            raise HTTPException(status_code=401, detail="Session expired — sign in again")

    udoc = await db.users.find_one({"id": sess["user_id"]})
    if not udoc:
        raise HTTPException(status_code=401, detail="Unknown user")
    return User(**udoc)


def require_roles(*roles: Role):
    """Deny-by-default role gate: the caller must hold one of `roles`."""

    async def dep(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Your role does not permit this action")
        return user

    return dep

"""Audit / history feed (read-only, command & admin roles)."""

from fastapi import APIRouter, Depends

from lib.db import db
from lib.dates import aware
from models.ert import AuditEntry, User
from routers.deps import require_roles

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("", response_model=list[AuditEntry])
async def list_audit(
    action: str | None = None,
    entity_type: str | None = None,
    limit: int = 150,
    user: User = Depends(require_roles("SYSTEM_ADMIN", "IC_OPERATOR")),
) -> list[AuditEntry]:
    query: dict = {}
    if action:
        query["action"] = action
    if entity_type:
        query["entity_type"] = entity_type
    docs = await db.audit_log.find(query).sort("timestamp", -1).to_list(min(max(limit, 1), 500))
    return [AuditEntry(**{**d, "timestamp": aware(d.get("timestamp"))}) for d in docs]

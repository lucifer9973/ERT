"""Audit-trail helper — every state-changing action lands in db.audit_log."""

from datetime import datetime, timezone
from uuid import uuid4

from lib.db import db


async def log_audit(
    actor_id: str,
    actor_name: str,
    actor_role: str,
    action: str,
    entity_type: str,
    entity_id: str = "",
    details: str = "",
) -> None:
    await db.audit_log.insert_one(
        {
            "id": str(uuid4()),
            "timestamp": datetime.now(timezone.utc),
            "actor_id": actor_id,
            "actor_name": actor_name,
            "actor_role": actor_role,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "details": details,
        }
    )

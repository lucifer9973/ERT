"""Idempotent seed for the DLF ERT prototype.

Run:  cd /app/backend && python seed.py           # insert-if-empty (no-op when seeded)
      cd /app/backend && python seed.py --force   # re-seed: clears ONLY this prototype's own collections

Never drops collections or the database; --force uses narrowly-scoped delete_many on the
prototype's own collections only (status_checks is never touched), as an explicit manual action.
"""

import asyncio
import sys
from datetime import datetime, timedelta, timezone

from lib.audit import log_audit
from lib.db import client, db, ensure_indexes
from models.ert import Alert, Incident, PunchEvent, Personnel, Team, User

SEED_COLLECTIONS = ["users", "sessions", "teams", "personnel", "punch_events", "incidents", "alerts", "audit_log"]

TEAMS = [
    {"id": "firefighting", "name": "Firefighting Team", "code": "FFT", "icon": "Flame", "color": "#EF4444", "ideal_headcount": 8, "critical_min": 4, "order": 0, "description": "Initial fire knockdown, hose line deployment, and hazard boundary isolation."},
    {"id": "search_rescue", "name": "Search & Rescue", "code": "SAR", "icon": "Search", "color": "#F97316", "ideal_headcount": 6, "critical_min": 3, "order": 1, "description": "Primary and secondary building sweeps, victim extrication, and thermal imaging."},
    {"id": "evaluation_evacuation", "name": "Evaluation / Evacuation", "code": "EVAC", "icon": "Footprints", "color": "#EAB308", "ideal_headcount": 10, "critical_min": 5, "order": 2, "status_note": "Combined label pending management confirmation", "description": "Floor wardens, stairwell clearance, assisted mobility evacuation, and sweep verification."},
    {"id": "assembly", "name": "Assembly Area Management", "code": "ASM", "icon": "Users", "color": "#10B981", "ideal_headcount": 6, "critical_min": 3, "order": 3, "description": "Muster point roll call, head count verification, missing person triage, and liaison."},
    {"id": "first_aid", "name": "First Aid & Medical Triage", "code": "MED", "icon": "HeartPulse", "color": "#06B6D4", "ideal_headcount": 6, "critical_min": 3, "order": 4, "description": "Triage categorization, CPR/AED deployment, and EMS handoff."},
    {"id": "traffic", "name": "Traffic & Access Control", "code": "TRF", "icon": "Car", "color": "#8B5CF6", "ideal_headcount": 4, "critical_min": 2, "order": 5, "description": "Emergency vehicle corridor clearance, perimeter sealing, and detour enforcement."},
    {"id": "technical", "name": "Technical & Utilities", "code": "TECH", "icon": "Wrench", "color": "#EC4899", "ideal_headcount": 4, "critical_min": 2, "order": 6, "description": "HVAC shutdown, generator sync, gas valve isolation, lift emergency ground-parking."},
    {"id": "salvage", "name": "Salvage & Asset Protection", "code": "SLV", "icon": "ShieldCheck", "color": "#64748B", "ideal_headcount": 4, "critical_min": 2, "order": 7, "description": "Water diversion, critical asset tarping, and structural shoring protection."},
]

# (name, code, team_id, role_title, presence)
PEOPLE = [
    ("Vikram Rao", "ERT-0101", "firefighting", "Firefighting Team Lead", "ON_SITE"),
    ("Rahul Nair", "ERT-0102", "firefighting", "Nozzle Operator", "ON_SITE"),
    ("Sandeep Malik", "ERT-0103", "firefighting", "Hose Line Operator", "DEPLOYED"),
    ("Farhan Sheikh", "ERT-0104", "firefighting", "Line Firefighter", "ON_SITE"),
    ("Joseph Thomas", "ERT-0105", "firefighting", "Line Firefighter", "AVAILABLE"),
    ("Dev Patel", "ERT-0106", "firefighting", "Hydrant & Riser Tech", "DEPLOYED"),
    ("Akash Verma", "ERT-0107", "firefighting", "Line Firefighter", "AVAILABLE"),
    ("Mohit Bansal", "ERT-0108", "firefighting", "Line Firefighter", "ON_SITE"),
    ("Suresh Iyer", "ERT-0109", "firefighting", "Breathing Apparatus Tech", "CHECKED_OUT"),
    ("Neha Kulkarni", "ERT-0201", "search_rescue", "SAR Team Lead", "ON_SITE"),
    ("Arif Khan", "ERT-0202", "search_rescue", "SAR Specialist", "ON_SITE"),
    ("George Mathew", "ERT-0203", "search_rescue", "Thermal Imaging Operator", "AVAILABLE"),
    ("Pooja Shetty", "ERT-0204", "search_rescue", "SAR Specialist", "ON_SITE"),
    ("Karan Gupta", "ERT-0205", "search_rescue", "Rope Access Tech", "OFF_DUTY"),
    ("Ritu Saxena", "ERT-0206", "search_rescue", "SAR Specialist", "ON_SITE"),
    ("Sameer Joshi", "ERT-0207", "search_rescue", "Confined Space Tech", "UNAVAILABLE"),
    ("Meera Pillai", "ERT-0301", "evaluation_evacuation", "Evacuation Team Lead", "ON_SITE"),
    ("Ananya Iyer", "ERT-0302", "evaluation_evacuation", "Floor Warden", "AVAILABLE"),
    ("Kavya Reddy", "ERT-0303", "evaluation_evacuation", "Floor Warden", "ON_SITE"),
    ("Nitin Arora", "ERT-0304", "evaluation_evacuation", "Stairwell Marshal", "ON_SITE"),
    ("Shalini Das", "ERT-0305", "evaluation_evacuation", "Floor Warden", "AVAILABLE"),
    ("Rakesh Pandey", "ERT-0306", "evaluation_evacuation", "Sweep Marshal", "DEPLOYED"),
    ("Divya Menon", "ERT-0307", "evaluation_evacuation", "Assisted Evacuation Warden", "OFF_DUTY"),
    ("Amit Chauhan", "ERT-0308", "evaluation_evacuation", "Floor Warden", "CHECKED_OUT"),
    ("Sneha Kapoor", "ERT-0309", "evaluation_evacuation", "Floor Warden", "ON_SITE"),
    ("Vivek Anand", "ERT-0310", "evaluation_evacuation", "Sweep Marshal", "UNAVAILABLE"),
    ("Sunil Sharma", "ERT-0401", "assembly", "Assembly Team Lead", "ON_SITE"),
    ("Rekha Bhatt", "ERT-0402", "assembly", "Marshal", "AVAILABLE"),
    ("Imran Qureshi", "ERT-0403", "assembly", "Roll Call Officer", "ON_SITE"),
    ("Latha Nagesh", "ERT-0404", "assembly", "Head Count Marshal", "AVAILABLE"),
    ("Varun Singh", "ERT-0405", "assembly", "Muster Marshal", "ON_SITE"),
    ("Aarti Kulkarni", "ERT-0406", "assembly", "Missing Person Triage", "DEPLOYED"),
    ("Rohan Desai", "ERT-0501", "first_aid", "Medical Team Lead", "ON_SITE"),
    ("Fatima Siddiqui", "ERT-0502", "first_aid", "Paramedic", "ON_SITE"),
    ("Alan D'Souza", "ERT-0503", "first_aid", "AED Responder", "AVAILABLE"),
    ("Priyanka Rao", "ERT-0504", "first_aid", "Triage Nurse", "OFF_DUTY"),
    ("Manoj Kumar", "ERT-0505", "first_aid", "First Aider", "CHECKED_OUT"),
    ("Snehal Pai", "ERT-0506", "first_aid", "First Aider", "ON_SITE"),
    ("Tarun Bhatia", "ERT-0507", "first_aid", "EMS Liaison", "UNAVAILABLE"),
    ("Deepak Yadav", "ERT-0601", "traffic", "Traffic Team Lead", "ON_SITE"),
    ("Zahid Ali", "ERT-0602", "traffic", "Traffic Marshal", "OFF_DUTY"),
    ("Nandini Rao", "ERT-0603", "traffic", "Gate Access Controller", "CHECKED_OUT"),
    ("Prakash Jha", "ERT-0604", "traffic", "Traffic Marshal", "CHECKED_OUT"),
    ("Mahesh Iyer", "ERT-0701", "technical", "Technical Team Lead", "ON_SITE"),
    ("Vinod Sahu", "ERT-0702", "technical", "HVAC Technician", "AVAILABLE"),
    ("Gaurav Tiwari", "ERT-0703", "technical", "Electrical Technician", "ON_SITE"),
    ("Neha Dubey", "ERT-0704", "technical", "Lift & Utilities Tech", "AVAILABLE"),
    ("Ramesh Balan", "ERT-0801", "salvage", "Salvage Team Lead", "AVAILABLE"),
    ("Om Prakash", "ERT-0802", "salvage", "Salvage Specialist", "OFF_DUTY"),
    ("Sagar Wagh", "ERT-0803", "salvage", "Asset Protection Tech", "CHECKED_OUT"),
]

USERS = [
    {"username": "admin@ert.demo", "pin": "1234", "name": "Arjun Mehta", "role": "SYSTEM_ADMIN"},
    {"username": "ic@ert.demo", "pin": "1234", "name": "Priya Sharma", "role": "IC_OPERATOR"},
    {"username": "lead@ert.demo", "pin": "1234", "name": "Vikram Rao", "role": "TEAM_LEAD", "personnel_code": "ERT-0101"},
    {"username": "responder@ert.demo", "pin": "1234", "name": "Ananya Iyer", "role": "RESPONDER", "personnel_code": "ERT-0302"},
    {"username": "display@ert.demo", "pin": "1234", "name": "Command Centre Display", "role": "COMMAND_DISPLAY"},
]

PUNCH_OFFSETS_MIN = [95, 90, 84, 80, 76, 71, 66, 62, 58, 51, 48, 44, 41, 37, 33, 29, 25, 21, 18, 14, 11, 8, 5, 3]


async def seed() -> None:
    force = "--force" in sys.argv

    if force:
        print("--force: clearing ONLY the prototype's own collections (no drops, status_checks untouched)")
        for name in SEED_COLLECTIONS:
            await db[name].delete_many({})

    if await db.teams.count_documents({}) > 0:
        print("Already seeded — pass --force to re-seed from scratch.")
        return

    now = datetime.now(timezone.utc)

    team_docs = [Team(**t, created_at=now - timedelta(days=30)).model_dump() for t in TEAMS]
    await db.teams.insert_many(team_docs)

    code_to_id: dict[str, str] = {}
    people_docs = []
    for i, (name, code, team_id, role_title, presence) in enumerate(PEOPLE):
        person_id = f"p-{team_id}-{i:02d}"
        code_to_id[code] = person_id
        on_shift = presence in ("ON_SITE", "AVAILABLE", "DEPLOYED")
        last_punch = now - timedelta(minutes=PUNCH_OFFSETS_MIN[min(i, len(PUNCH_OFFSETS_MIN) - 1)]) if on_shift else None
        people_docs.append(
            dict(
                Personnel(
                    id=person_id,
                    name=name,
                    employee_code=code,
                    team_id=team_id,
                    role_title=role_title,
                    presence=presence,
                    phone=f"+91 98{10000000 + i * 423717}",
                    email=f"{name.lower().replace(' ', '.').replace(chr(39), '')}@ert.demo",
                    skills=[],
                    active=True,
                    last_punch_at=last_punch,
                ).model_dump()
            )
        )
    await db.personnel.insert_many(people_docs)

    user_docs = []
    for u in USERS:
        personnel_id = code_to_id.get(u.get("personnel_code", ""))
        personnel = next((p for p in people_docs if p["id"] == personnel_id), None)
        user_docs.append(
            dict(
                User(
                    username=u["username"],
                    name=u["name"],
                    role=u["role"],
                    personnel_id=personnel_id or None,
                    team_id=personnel["team_id"] if personnel else None,
                ).model_dump(),
                pin=u["pin"],
            )
        )
    await db.users.insert_many(user_docs)

    ic_user = next(u for u in user_docs if u["role"] == "IC_OPERATOR")

    # Punch history: IN events earlier today for on-shift members.
    punch_events = []
    for p in people_docs:
        if p["presence"] in ("ON_SITE", "AVAILABLE", "DEPLOYED") and p.get("last_punch_at"):
            punch_events.append(
                PunchEvent(
                    personnel_id=p["id"],
                    personnel_name=p["name"],
                    team_id=p["team_id"],
                    type="IN",
                    method="QR_SIM",
                    timestamp=p["last_punch_at"],
                    by_user="KIOSK SIM",
                    note="Seed data",
                ).model_dump()
            )
    await db.punch_events.insert_many(punch_events)

    # One live incident targeted at Firefighting + Evaluation/Evacuation, partially acknowledged.
    target_team_ids = ["firefighting", "evaluation_evacuation"]
    target_people = [p for p in people_docs if p["team_id"] in target_team_ids]
    incident = Incident(
        ref="INC-001",
        type="Fire / Smoke",
        location="Tower B — Level 12, Pantry",
        instructions="Evacuate floors 10–14 via Stairwell B. Firefighting team stage at hydrant riser LB-2. Evacuation wardens sweep floors 11–13 and report head counts.",
        priority="HIGH",
        status="ACTIVE",
        announcement_text=(
            "Attention all ERT personnel. This is the Incident Command Centre. High priority incident: "
            "Fire / Smoke, reported at Tower B — Level 12, Pantry. Evacuate floors 10–14 via Stairwell B. "
            "Firefighting team stage at hydrant riser LB-2. Evacuation wardens sweep floors 11–13 and report "
            "head counts. Targeted members, acknowledge immediately."
        ),
        target_mode="TEAMS",
        team_ids=target_team_ids,
        created_by=ic_user["id"],
        created_by_name=ic_user["name"],
        created_at=now - timedelta(minutes=35),
        escalation_level=1,
    )
    await db.incidents.insert_one(incident.model_dump())

    ack_codes = {c for c in code_to_id}
    alerts = []
    for idx, p in enumerate(target_people):
        acked = idx < 6  # first six acknowledged
        alerts.append(
            Alert(
                incident_id=incident.id,
                incident_ref=incident.ref,
                incident_type=incident.type,
                priority=incident.priority,
                to_personnel_id=p["id"],
                to_name=p["name"],
                team_id=p["team_id"],
                acknowledged=acked,
                acknowledged_at=now - timedelta(minutes=20) if acked else None,
                escalated=idx == 7,
                created_at=now - timedelta(minutes=35),
            ).model_dump()
        )
    await db.alerts.insert_many(alerts)

    # Seed audit history.
    await log_audit(ic_user["id"], ic_user["name"], ic_user["role"], "AUTH_LOGIN", "user", ic_user["id"], "Priya Sharma signed in (Incident Commander / IC Operator)")
    await log_audit(ic_user["id"], ic_user["name"], ic_user["role"], "INCIDENT_CREATE", "incident", incident.id, "INC-001 — Fire / Smoke at Tower B — Level 12, Pantry (HIGH)")
    await log_audit(ic_user["id"], ic_user["name"], ic_user["role"], "ALERT_DISPATCH", "incident", incident.id, f"{len(alerts)} alert(s) dispatched — mode TEAMS")
    await log_audit(ic_user["id"], ic_user["name"], ic_user["role"], "INCIDENT_ESCALATE", "incident", incident.id, "INC-001 escalated to level 1 — unacknowledged alerts flagged")
    admin_user = next(u for u in user_docs if u["role"] == "SYSTEM_ADMIN")
    await log_audit(admin_user["id"], admin_user["name"], admin_user["role"], "PERSONNEL_CREATE", "personnel", "seed", "Prototype roster seeded — 8 teams, 50 personnel")

    print(f"Seeded: {len(TEAMS)} teams, {len(people_docs)} personnel, {len(user_docs)} demo users, 1 live incident, {len(alerts)} alerts.")


async def main() -> None:
    await seed()
    await ensure_indexes()
    client.close()


if __name__ == "__main__":
    asyncio.run(main())

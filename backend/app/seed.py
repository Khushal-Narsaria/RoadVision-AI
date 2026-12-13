"""Seed demo accounts and reports on first start (when SEED_DEMO is on)."""

from __future__ import annotations

import json
import logging
from datetime import timedelta
from pathlib import Path

from sqlmodel import Session, select

from .models import DamageType, Report, Role, Severity, Status, StatusEvent, User, utcnow
from .security import hash_password

log = logging.getLogger("roadvision")
SEED_FILE = Path(__file__).with_name("seed_reports.json")


def load_seed() -> dict:
    return json.loads(SEED_FILE.read_text(encoding="utf-8"))


def seed_demo(session: Session, demo_password: str) -> bool:
    if session.exec(select(User)).first() is not None:
        return False
    data = load_seed()
    pw_hash = hash_password(demo_password)
    users: dict[str, User] = {}
    for u in data["users"]:
        user = User(email=u["email"], name=u["name"], role=Role(u["role"]), password_hash=pw_hash)
        session.add(user)
        users[u["key"]] = user
    session.flush()
    authority = users["authority"]

    now = utcnow()
    for item in data["reports"]:
        created = now - timedelta(days=item["days_ago"])
        status = Status(item["status"])
        report = Report(
            reporter_id=users[item["by"]].id,
            damage_type=DamageType(item["type"]),
            severity=Severity(item["severity"]),
            status=status,
            lat=item["lat"],
            lng=item["lng"],
            address=item["address"],
            description=item["description"],
            assigned_team=item.get("team"),
            created_at=created,
            updated_at=created,
        )
        session.add(report)
        session.flush()
        events = [
            StatusEvent(
                report_id=report.id,
                to_status=Status.reported,
                actor_id=report.reporter_id,
                note="Report submitted",
                created_at=created,
            )
        ]
        for ev_status, at, note in seed_history(item, created):
            events.append(
                StatusEvent(
                    report_id=report.id,
                    from_status=events[-1].to_status,
                    to_status=ev_status,
                    actor_id=authority.id,
                    note=note,
                    created_at=at,
                )
            )
        for ev in events:
            session.add(ev)
        report.updated_at = events[-1].created_at
        if status == Status.resolved:
            report.resolved_at = events[-1].created_at
    session.commit()
    log.info("Seeded %d demo reports", len(data["reports"]))
    return True


def seed_history(item: dict, created):
    """Status changes implied by a seed record's final status (mirrors src/api/demoStore.js)."""
    status = item["status"]
    if status == "rejected":
        yield Status.rejected, created + timedelta(hours=6), item.get("reject_note", "Not actionable")
        return
    if status == "reported":
        return
    yield Status.verified, created + timedelta(hours=4), "Verified from photo and location"
    if status == "verified":
        return
    team = item.get("team") or "crew"
    yield Status.in_progress, created + timedelta(hours=20), f"Assigned to {team}"
    if status == "resolved":
        yield Status.resolved, created + timedelta(days=item["resolved_after_days"]), "Repair completed"

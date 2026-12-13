from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from .. import stats
from ..db import get_session
from ..models import Report, User
from ..security import current_user, require_authority
from .reports import aware

router = APIRouter(prefix="/api/stats", tags=["stats"])


def as_dicts(reports: list[Report]) -> list[dict]:
    return [
        {
            "id": r.id,
            "severity": r.severity.value,
            "status": r.status.value,
            "damage_type": r.damage_type.value,
            "lat": r.lat,
            "lng": r.lng,
            "address": r.address,
            "created_at": aware(r.created_at).isoformat().replace("+00:00", "Z"),
            "resolved_at": aware(r.resolved_at).isoformat().replace("+00:00", "Z") if r.resolved_at else None,
        }
        for r in reports
    ]


@router.get("/summary")
def summary(session: Session = Depends(get_session)) -> dict:
    """City-wide figures. Public: they contain no personal data."""
    return stats.summary(as_dicts(session.exec(select(Report)).all()))


@router.get("/alerts")
def alerts(_: User = Depends(require_authority), session: Session = Depends(get_session)) -> list[dict]:
    return stats.alerts(as_dicts(session.exec(select(Report)).all()))


@router.get("/me")
def my_stats(user: User = Depends(current_user), session: Session = Depends(get_session)) -> dict:
    mine = session.exec(select(Report).where(Report.reporter_id == user.id)).all()
    return stats.summary(as_dicts(mine))

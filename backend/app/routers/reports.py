from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlmodel import Session, col, select

from ..db import get_session
from ..detector import get_detector
from ..images import open_image, read_limited, to_stored_jpeg
from ..models import (
    OPEN_STATUSES,
    TRANSITIONS,
    DamageType,
    EventOut,
    Report,
    ReportOut,
    ReportPhoto,
    Role,
    Severity,
    Status,
    StatusEvent,
    StatusUpdateIn,
    User,
    report_code,
    utcnow,
)
from ..security import current_user, optional_user, rate_limit, require_authority

router = APIRouter(prefix="/api/reports", tags=["reports"])


def aware(dt: datetime | None) -> datetime | None:
    return dt.replace(tzinfo=UTC) if dt and dt.tzinfo is None else dt


def to_out(report: Report, viewer: User | None, events: list[EventOut] | None = None) -> ReportOut:
    return ReportOut(
        id=report.id,
        code=report_code(report.id),
        damage_type=report.damage_type,
        severity=report.severity,
        status=report.status,
        lat=report.lat,
        lng=report.lng,
        address=report.address,
        description=report.description,
        ai_label=report.ai_label,
        ai_confidence=report.ai_confidence,
        assigned_team=report.assigned_team,
        has_photo=report.has_photo,
        photo_url=f"/api/reports/{report.id}/photo" if report.has_photo else None,
        is_mine=bool(viewer and viewer.id == report.reporter_id),
        created_at=aware(report.created_at),
        updated_at=aware(report.updated_at),
        resolved_at=aware(report.resolved_at),
        events=events,
    )


def load_events(session: Session, report_id: int) -> list[EventOut]:
    rows = session.exec(
        select(StatusEvent, User)
        .join(User, StatusEvent.actor_id == User.id, isouter=True)
        .where(StatusEvent.report_id == report_id)
        .order_by(col(StatusEvent.created_at), col(StatusEvent.id))
    ).all()
    return [
        EventOut(
            from_status=ev.from_status,
            to_status=ev.to_status,
            note=ev.note,
            actor_name=actor.name if actor else None,
            created_at=aware(ev.created_at),
        )
        for ev, actor in rows
    ]


@router.get("", response_model=list[ReportOut])
def list_reports(
    session: Session = Depends(get_session),
    viewer: User | None = Depends(optional_user),
    status_: list[Status] | None = Query(default=None, alias="status"),
    severity: list[Severity] | None = Query(default=None),
    mine: bool = False,
    open_only: bool = Query(default=False, alias="open"),
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[ReportOut]:
    q = select(Report)
    if status_:
        q = q.where(col(Report.status).in_(status_))
    if open_only:
        q = q.where(col(Report.status).in_(OPEN_STATUSES))
    if severity:
        q = q.where(col(Report.severity).in_(severity))
    if mine:
        if viewer is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in required")
        q = q.where(Report.reporter_id == viewer.id)
    q = q.order_by(col(Report.created_at).desc()).offset(offset).limit(limit)
    return [to_out(r, viewer) for r in session.exec(q).all()]


@router.post("", response_model=ReportOut, status_code=201, dependencies=[Depends(rate_limit("report", 20, 3600))])
async def create_report(
    request: Request,
    photo: UploadFile = File(...),
    lat: float = Form(..., ge=-90, le=90),
    lng: float = Form(..., ge=-180, le=180),
    severity: Severity = Form(...),
    damage_type: DamageType = Form(...),
    address: str = Form(default="", max_length=200),
    description: str = Form(default="", max_length=1000),
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> ReportOut:
    settings = request.app.state.settings
    data = await read_limited(photo, settings.max_upload_bytes)
    img = open_image(data)

    ai_label = ai_conf = None
    detector = get_detector(settings.model_path)
    if detector is not None:
        detections = await run_in_threadpool(detector.detect, img)
        if detections:
            ai_label, ai_conf = detections[0]["label"], detections[0]["confidence"]

    now = utcnow()
    report = Report(
        reporter_id=user.id,
        damage_type=damage_type,
        severity=severity,
        lat=lat,
        lng=lng,
        address=address.strip(),
        description=description.strip(),
        ai_label=ai_label,
        ai_confidence=ai_conf,
        has_photo=True,
        created_at=now,
        updated_at=now,
    )
    session.add(report)
    session.flush()
    session.add(ReportPhoto(report_id=report.id, content=to_stored_jpeg(img)))
    session.add(
        StatusEvent(
            report_id=report.id, to_status=Status.reported, actor_id=user.id, note="Report submitted", created_at=now
        )
    )
    session.commit()
    session.refresh(report)
    return to_out(report, user, load_events(session, report.id))


@router.get("/{report_id}", response_model=ReportOut)
def get_report(
    report_id: int, session: Session = Depends(get_session), viewer: User | None = Depends(optional_user)
) -> ReportOut:
    report = session.get(Report, report_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found")
    return to_out(report, viewer, load_events(session, report_id))


@router.get("/{report_id}/photo")
def get_photo(report_id: int, session: Session = Depends(get_session)) -> Response:
    photo = session.get(ReportPhoto, report_id)
    if photo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No photo for this report")
    return Response(
        photo.content,
        media_type=photo.mime,
        headers={"Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff"},
    )


@router.patch("/{report_id}/status", response_model=ReportOut)
def update_status(
    report_id: int,
    body: StatusUpdateIn,
    actor: User = Depends(require_authority),
    session: Session = Depends(get_session),
) -> ReportOut:
    report = session.get(Report, report_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found")
    if body.status not in TRANSITIONS[report.status]:
        allowed = ", ".join(s.value for s in TRANSITIONS[report.status])
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Cannot move from {report.status.value} to {body.status.value}. Allowed: {allowed}",
        )
    if body.status == Status.in_progress and not (body.assigned_team or report.assigned_team):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Assign a crew before starting work")

    now = utcnow()
    previous = report.status
    report.status = body.status
    if body.assigned_team:
        report.assigned_team = body.assigned_team.strip()
    report.resolved_at = now if body.status == Status.resolved else None
    report.updated_at = now
    session.add(
        StatusEvent(
            report_id=report.id,
            from_status=previous,
            to_status=body.status,
            note=body.note.strip(),
            actor_id=actor.id,
            created_at=now,
        )
    )
    session.add(report)
    session.commit()
    session.refresh(report)
    return to_out(report, actor, load_events(session, report.id))


@router.delete("/{report_id}", status_code=204)
def withdraw(report_id: int, user: User = Depends(current_user), session: Session = Depends(get_session)) -> Response:
    """A citizen may withdraw their own report while nobody has acted on it yet."""
    report = session.get(Report, report_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found")
    if report.reporter_id != user.id and user.role != Role.authority:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only withdraw your own reports")
    if report.status != Status.reported:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only reports that are still 'reported' can be withdrawn")
    for ev in session.exec(select(StatusEvent).where(StatusEvent.report_id == report_id)).all():
        session.delete(ev)
    photo = session.get(ReportPhoto, report_id)
    if photo:
        session.delete(photo)
    session.flush()
    session.delete(report)
    session.commit()
    return Response(status_code=204)

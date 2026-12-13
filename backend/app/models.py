"""Database tables and API schemas."""

from __future__ import annotations

from datetime import UTC, datetime
from enum import Enum

from pydantic import BaseModel, EmailStr, field_validator
from pydantic import Field as PField
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(UTC)


class Role(str, Enum):
    citizen = "citizen"
    authority = "authority"


class Severity(str, Enum):
    minor = "minor"
    moderate = "moderate"
    severe = "severe"
    critical = "critical"


class Status(str, Enum):
    reported = "reported"
    verified = "verified"
    in_progress = "in_progress"
    resolved = "resolved"
    rejected = "rejected"


class DamageType(str, Enum):
    pothole = "pothole"
    alligator_crack = "alligator_crack"
    longitudinal_crack = "longitudinal_crack"
    transverse_crack = "transverse_crack"
    surface_damage = "surface_damage"
    manhole_drain = "manhole_drain"
    other = "other"


# Allowed status changes. Kept identical to src/lib/workflow.js.
TRANSITIONS: dict[Status, tuple[Status, ...]] = {
    Status.reported: (Status.verified, Status.rejected),
    Status.verified: (Status.in_progress, Status.rejected),
    Status.in_progress: (Status.resolved, Status.verified),
    Status.resolved: (Status.in_progress,),
    Status.rejected: (Status.reported,),
}

OPEN_STATUSES = (Status.reported, Status.verified, Status.in_progress)


# ---------------------------------------------------------------- tables


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True, max_length=254)
    name: str = Field(max_length=80)
    password_hash: str
    role: Role = Field(default=Role.citizen)
    created_at: datetime = Field(default_factory=utcnow)


class Report(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    reporter_id: int | None = Field(default=None, foreign_key="user.id", index=True)
    damage_type: DamageType
    severity: Severity = Field(index=True)
    status: Status = Field(default=Status.reported, index=True)
    lat: float
    lng: float
    address: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=1000)
    ai_label: str | None = Field(default=None, max_length=60)
    ai_confidence: float | None = None
    assigned_team: str | None = Field(default=None, max_length=60)
    has_photo: bool = False
    created_at: datetime = Field(default_factory=utcnow, index=True)
    updated_at: datetime = Field(default_factory=utcnow)
    resolved_at: datetime | None = None


class ReportPhoto(SQLModel, table=True):
    """Photos live in the database so a hosted Postgres keeps them across restarts."""

    report_id: int = Field(foreign_key="report.id", primary_key=True)
    content: bytes
    mime: str = "image/jpeg"


class StatusEvent(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    report_id: int = Field(foreign_key="report.id", index=True)
    from_status: Status | None = None
    to_status: Status
    note: str = Field(default="", max_length=500)
    actor_id: int | None = Field(default=None, foreign_key="user.id")
    created_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------- schemas


class RegisterIn(BaseModel):
    email: EmailStr
    name: str = PField(min_length=2, max_length=80)
    password: str = PField(min_length=8, max_length=128)
    invite_code: str | None = PField(default=None, max_length=128)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("name is too short")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str = PField(min_length=1, max_length=128)


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    role: Role


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class EventOut(BaseModel):
    from_status: Status | None
    to_status: Status
    note: str
    actor_name: str | None
    created_at: datetime


class ReportOut(BaseModel):
    id: int
    code: str
    damage_type: DamageType
    severity: Severity
    status: Status
    lat: float
    lng: float
    address: str
    description: str
    ai_label: str | None
    ai_confidence: float | None
    assigned_team: str | None
    has_photo: bool
    photo_url: str | None
    is_mine: bool = False
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    events: list[EventOut] | None = None


class StatusUpdateIn(BaseModel):
    status: Status
    note: str = PField(default="", max_length=500)
    assigned_team: str | None = PField(default=None, max_length=60)


def report_code(report_id: int) -> str:
    return f"RV-{report_id:05d}"

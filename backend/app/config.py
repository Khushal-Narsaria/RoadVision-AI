"""Runtime configuration, read once from environment variables."""

from __future__ import annotations

import logging
import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

log = logging.getLogger("roadvision")

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_MODEL = BACKEND_DIR / "models" / "road-damage.onnx"


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _list(name: str, default: str) -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    env: str = "development"
    secret_key: str = ""
    database_url: str = "sqlite:///./roadvision.db"
    cors_origins: list[str] = field(default_factory=list)
    max_upload_mb: float = 6.0
    token_ttl_minutes: int = 720
    seed_demo: bool = True
    demo_password: str = ""
    authority_invite_code: str = ""
    model_path: Path = DEFAULT_MODEL
    rate_limit_enabled: bool = True

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @property
    def max_upload_bytes(self) -> int:
        return int(self.max_upload_mb * 1024 * 1024)


def load_settings() -> Settings:
    env = os.getenv("APP_ENV", "development").strip().lower()
    production = env == "production"

    secret = os.getenv("SECRET_KEY", "")
    if not secret:
        if production:
            raise RuntimeError("SECRET_KEY must be set when APP_ENV=production")
        secret = secrets.token_urlsafe(48)
        log.warning("SECRET_KEY not set: using a random per-process key (tokens reset on restart)")
    elif production and len(secret) < 32:
        raise RuntimeError("SECRET_KEY must be at least 32 characters in production")

    seed_demo = _bool("SEED_DEMO", default=not production)
    demo_password = os.getenv("DEMO_PASSWORD", "")
    if seed_demo and not demo_password:
        if production:
            raise RuntimeError("DEMO_PASSWORD must be set when SEED_DEMO is on in production")
        demo_password = "roadvision-demo"

    return Settings(
        env=env,
        secret_key=secret,
        database_url=os.getenv("DATABASE_URL", "sqlite:///./roadvision.db"),
        cors_origins=_list("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"),
        max_upload_mb=float(os.getenv("MAX_UPLOAD_MB", "6")),
        token_ttl_minutes=int(os.getenv("TOKEN_TTL_MINUTES", "720")),
        seed_demo=seed_demo,
        demo_password=demo_password,
        authority_invite_code=os.getenv("AUTHORITY_INVITE_CODE", ""),
        model_path=Path(os.getenv("MODEL_PATH", str(DEFAULT_MODEL))),
        rate_limit_enabled=_bool("RATE_LIMIT_ENABLED", default=True),
    )

import io
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import DEFAULT_MODEL, Settings
from app.main import create_app
from app.security import limiter

DEMO_PW = "test-demo-password"


def make_settings(**overrides) -> Settings:
    base = Settings(
        env="test",
        secret_key="x" * 48,
        database_url="sqlite:///:memory:",
        cors_origins=["http://localhost:5109"],
        max_upload_mb=1,
        seed_demo=True,
        demo_password=DEMO_PW,
        authority_invite_code="invite-123",
        model_path=DEFAULT_MODEL,
        rate_limit_enabled=False,
    )
    return replace(base, **overrides)


@pytest.fixture
def client():
    limiter.reset()
    with TestClient(create_app(make_settings())) as c:
        yield c


def login(client, email, password=DEMO_PW) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def citizen(client):
    return login(client, "citizen@example.com")


@pytest.fixture
def authority(client):
    return login(client, "authority@example.com")


def jpeg_bytes(size=(320, 240), color=(90, 90, 90)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG")
    return buf.getvalue()

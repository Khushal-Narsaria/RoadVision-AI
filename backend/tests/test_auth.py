import jwt
import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app
from tests.conftest import DEMO_PW, login, make_settings


def test_register_login_me(client):
    r = client.post(
        "/api/auth/register", json={"email": "New@Example.com", "name": "  Asha ", "password": "longenough1"}
    )
    assert r.status_code == 201
    body = r.json()
    assert body["user"] == {"id": body["user"]["id"], "email": "new@example.com", "name": "Asha", "role": "citizen"}
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.json()["email"] == "new@example.com"
    assert login(client, "new@example.com", "longenough1")


def test_password_is_hashed_not_stored(client):
    from sqlmodel import Session, select

    from app.models import User

    with Session(client.app.state.engine) as s:
        user = s.exec(select(User).where(User.email == "citizen@example.com")).one()
    assert user.password_hash.startswith("$2b$")
    assert DEMO_PW not in user.password_hash


def test_duplicate_email_rejected(client):
    r = client.post(
        "/api/auth/register", json={"email": "citizen@example.com", "name": "Dup", "password": "longenough1"}
    )
    assert r.status_code == 409


@pytest.mark.parametrize(
    "payload",
    [
        {"email": "not-an-email", "name": "Ok", "password": "longenough1"},
        {"email": "a@example.com", "name": "Ok", "password": "short"},
        {"email": "a@example.com", "name": " ", "password": "longenough1"},
    ],
)
def test_register_validation(client, payload):
    assert client.post("/api/auth/register", json=payload).status_code == 422


def test_wrong_password_and_unknown_user_same_message(client):
    a = client.post("/api/auth/login", json={"email": "citizen@example.com", "password": "wrong-password"})
    b = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong-password"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


def test_authority_invite_code(client):
    bad = client.post(
        "/api/auth/register",
        json={"email": "eng@example.com", "name": "Eng", "password": "longenough1", "invite_code": "nope"},
    )
    assert bad.status_code == 403
    ok = client.post(
        "/api/auth/register",
        json={"email": "eng@example.com", "name": "Eng", "password": "longenough1", "invite_code": "invite-123"},
    )
    assert ok.status_code == 201 and ok.json()["user"]["role"] == "authority"


def test_invite_disabled_when_not_configured():
    with TestClient(create_app(make_settings(authority_invite_code=""))) as c:
        r = c.post(
            "/api/auth/register",
            json={"email": "eng@example.com", "name": "Eng", "password": "longenough1", "invite_code": ""},
        )
        assert r.json()["user"]["role"] == "citizen"
        r = c.post(
            "/api/auth/register",
            json={"email": "eng2@example.com", "name": "Eng", "password": "longenough1", "invite_code": "x"},
        )
        assert r.status_code == 403


def test_tampered_and_expired_tokens(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    forged = jwt.encode({"sub": "1", "exp": 9999999999}, "another-secret-another-secret-another", algorithm="HS256")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
    expired = jwt.encode({"sub": "1", "exp": 1}, "x" * 48, algorithm="HS256")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_rate_limit_on_login():
    from app.security import limiter

    limiter.reset()
    with TestClient(create_app(make_settings(rate_limit_enabled=True))) as c:
        codes = [
            c.post("/api/auth/login", json={"email": "x@example.com", "password": "y"}).status_code for _ in range(11)
        ]
    limiter.reset()
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


def test_production_requires_secret(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        load_settings()
    monkeypatch.setenv("SECRET_KEY", "s" * 40)
    monkeypatch.setenv("SEED_DEMO", "true")
    monkeypatch.delenv("DEMO_PASSWORD", raising=False)
    with pytest.raises(RuntimeError, match="DEMO_PASSWORD"):
        load_settings()
    monkeypatch.setenv("SEED_DEMO", "false")
    s = load_settings()
    assert s.is_production and not s.seed_demo


def test_cors_only_allows_configured_origins(client):
    ok = client.options(
        "/api/reports", headers={"Origin": "http://localhost:5109", "Access-Control-Request-Method": "GET"}
    )
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5109"
    assert "access-control-allow-credentials" not in ok.headers
    bad = client.options(
        "/api/reports", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"}
    )
    assert "access-control-allow-origin" not in bad.headers

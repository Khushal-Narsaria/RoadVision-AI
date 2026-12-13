import json
from datetime import UTC, datetime
from pathlib import Path

from app import stats

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "stats_parity.json").read_text())
NOW = datetime.fromisoformat(FIXTURE["now"].replace("Z", "+00:00"))


def test_summary_matches_shared_fixture():
    assert stats.summary(FIXTURE["reports"], NOW) == FIXTURE["expected_summary"]


def test_alerts_match_shared_fixture():
    assert stats.alerts(FIXTURE["reports"], NOW) == FIXTURE["expected_alerts"]


def test_empty_summary():
    s = stats.summary([], datetime(2026, 1, 15, tzinfo=UTC))
    assert s["totals"]["total"] == 0 and s["resolution"]["median_hours"] is None
    assert [m["month"] for m in s["timeline"]] == ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]


def test_overdue_uses_sla():
    r = {"status": "reported", "severity": "critical", "created_at": "2026-01-01T00:00:00Z"}
    assert not stats.is_overdue(r, datetime(2026, 1, 2, 23, tzinfo=UTC).timestamp())
    assert stats.is_overdue(r, datetime(2026, 1, 3, 1, tzinfo=UTC).timestamp())
    assert not stats.is_overdue({**r, "status": "resolved"}, datetime(2027, 1, 1, tzinfo=UTC).timestamp())


def test_summary_endpoint_public_alerts_restricted(client, citizen, authority):
    assert client.get("/api/stats/summary").json()["totals"]["total"] == 24
    assert client.get("/api/stats/alerts", headers=citizen).status_code == 403
    alerts = client.get("/api/stats/alerts", headers=authority).json()
    assert {a["kind"] for a in alerts} >= {"overdue", "cluster"}
    me = client.get("/api/stats/me", headers=citizen).json()
    assert 0 < me["totals"]["total"] < 24

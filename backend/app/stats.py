"""Dashboard statistics and derived alerts.

Pure functions over plain dicts so the same rules can be mirrored exactly in the
browser demo store (src/lib/stats.js). A shared fixture test checks they agree.
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from datetime import UTC, datetime

SEVERITIES = ("minor", "moderate", "severe", "critical")
STATUSES = ("reported", "verified", "in_progress", "resolved", "rejected")
OPEN = ("reported", "verified", "in_progress")
SEVERITY_RANK = {s: i for i, s in enumerate(SEVERITIES)}
# Target time to resolve an open report, by severity.
SLA_HOURS = {"critical": 48, "severe": 120, "moderate": 336, "minor": 720}
CLUSTER_MIN = 3
HOTSPOT_LIMIT = 6
TIMELINE_MONTHS = 6


def _round1(x: float) -> float:
    return math.floor(x * 10 + 0.5) / 10


def _ts(value) -> float:
    """Seconds since epoch for a datetime (naive = UTC) or ISO string."""
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.timestamp()


def cell_key(lat: float, lng: float) -> str:
    """~1 km grid cell used for hotspots and cluster alerts."""
    return f"{math.floor(lat * 100)}:{math.floor(lng * 100)}"


def _month_key(ts: float) -> str:
    d = datetime.fromtimestamp(ts, tz=UTC)
    return f"{d.year:04d}-{d.month:02d}"


def _last_months(now_ts: float, n: int) -> list[str]:
    d = datetime.fromtimestamp(now_ts, tz=UTC)
    y, m = d.year, d.month
    keys = []
    for _ in range(n):
        keys.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return list(reversed(keys))


def is_overdue(r: dict, now_ts: float) -> bool:
    if r["status"] not in OPEN:
        return False
    return (now_ts - _ts(r["created_at"])) / 3600 > SLA_HOURS[r["severity"]]


def summary(reports: list[dict], now: datetime | None = None) -> dict:
    now_ts = _ts(now or datetime.now(UTC))
    open_r = [r for r in reports if r["status"] in OPEN]
    valid = [r for r in reports if r["status"] != "rejected"]
    resolved = [r for r in reports if r["status"] == "resolved" and r.get("resolved_at")]

    hours = sorted((_ts(r["resolved_at"]) - _ts(r["created_at"])) / 3600 for r in resolved)
    if hours:
        mid = len(hours) // 2
        median = hours[mid] if len(hours) % 2 else (hours[mid - 1] + hours[mid]) / 2
        resolution = {
            "count": len(hours),
            "median_hours": _round1(median),
            "mean_hours": _round1(sum(hours) / len(hours)),
        }
    else:
        resolution = {"count": 0, "median_hours": None, "mean_hours": None}

    months = _last_months(now_ts, TIMELINE_MONTHS)
    rep_m: Counter[str] = Counter(_month_key(_ts(r["created_at"])) for r in valid)
    res_m: Counter[str] = Counter(_month_key(_ts(r["resolved_at"])) for r in resolved)
    timeline = [{"month": k, "reported": rep_m.get(k, 0), "resolved": res_m.get(k, 0)} for k in months]

    cells: dict[str, list[dict]] = defaultdict(list)
    for r in open_r:
        cells[cell_key(r["lat"], r["lng"])].append(r)
    hotspots = []
    for key, items in cells.items():
        worst = max(items, key=lambda r: (SEVERITY_RANK[r["severity"]], _ts(r["created_at"])))
        hotspots.append(
            {
                "cell": key,
                "label": worst["address"] or "Unnamed location",
                "lat": round(sum(r["lat"] for r in items) / len(items), 5),
                "lng": round(sum(r["lng"] for r in items) / len(items), 5),
                "open": len(items),
                "critical": sum(1 for r in items if r["severity"] == "critical"),
            }
        )
    hotspots.sort(key=lambda h: (-h["open"], -h["critical"], h["cell"]))

    total_valid = len(valid)
    return {
        "totals": {
            "total": len(reports),
            "open": len(open_r),
            "resolved": len(resolved),
            "rejected": len(reports) - total_valid,
            "critical_open": sum(1 for r in open_r if r["severity"] == "critical"),
            "overdue": sum(1 for r in open_r if is_overdue(r, now_ts)),
            "resolution_rate": _round1(100 * len(resolved) / total_valid) if total_valid else 0.0,
        },
        "by_status": {s: sum(1 for r in reports if r["status"] == s) for s in STATUSES},
        "by_severity_open": {s: sum(1 for r in open_r if r["severity"] == s) for s in SEVERITIES},
        "by_type": dict(sorted(Counter(r["damage_type"] for r in valid).items(), key=lambda kv: (-kv[1], kv[0]))),
        "resolution": resolution,
        "timeline": timeline,
        "hotspots": hotspots[:HOTSPOT_LIMIT],
    }


def alerts(reports: list[dict], now: datetime | None = None) -> list[dict]:
    now_ts = _ts(now or datetime.now(UTC))
    out: list[dict] = []
    open_r = [r for r in reports if r["status"] in OPEN]
    for r in open_r:
        age_h = (now_ts - _ts(r["created_at"])) / 3600
        if is_overdue(r, now_ts):
            out.append(
                {
                    "id": f"overdue-{r['id']}",
                    "kind": "overdue",
                    "report_ids": [r["id"]],
                    "severity": r["severity"],
                    "title": f"Overdue {r['severity']} report",
                    "message": f"{r['address'] or 'Unnamed location'} has been open {_round1(age_h / 24)} days "
                    f"(target {SLA_HOURS[r['severity']] // 24} days).",
                    "at": r["created_at"],
                }
            )
        elif r["severity"] == "critical":
            out.append(
                {
                    "id": f"critical-{r['id']}",
                    "kind": "critical",
                    "report_ids": [r["id"]],
                    "severity": "critical",
                    "title": "Critical damage reported",
                    "message": f"{r['address'] or 'Unnamed location'} needs action within "
                    f"{SLA_HOURS['critical']} hours.",
                    "at": r["created_at"],
                }
            )
    cells: dict[str, list[dict]] = defaultdict(list)
    for r in open_r:
        cells[cell_key(r["lat"], r["lng"])].append(r)
    for key, items in sorted(cells.items()):
        if len(items) >= CLUSTER_MIN:
            latest = max(items, key=lambda r: _ts(r["created_at"]))
            worst = max(items, key=lambda r: SEVERITY_RANK[r["severity"]])
            out.append(
                {
                    "id": f"cluster-{key}",
                    "kind": "cluster",
                    "report_ids": sorted(r["id"] for r in items),
                    "severity": worst["severity"],
                    "title": f"{len(items)} open reports within about 1 km",
                    "message": f"Damage is clustering around {worst['address'] or 'one area'}.",
                    "at": latest["created_at"],
                }
            )
    order = {"overdue": 0, "critical": 1, "cluster": 2}
    out.sort(key=lambda a: (order[a["kind"]], -_ts(a["at"])))
    return out

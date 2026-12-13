"""Regenerate the cross-language parity fixtures used by pytest and Vitest.

python tools/make_fixtures.py
"""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import stats  # noqa: E402
from app.detector import postprocess  # noqa: E402
from app.seed import load_seed, seed_history  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
NOW = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


def iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def stats_fixture() -> dict:
    reports = []
    for i, item in enumerate(load_seed()["reports"], start=1):
        created = NOW - timedelta(days=item["days_ago"])
        history = list(seed_history(item, created))
        resolved_at = history[-1][1] if item["status"] == "resolved" else None
        reports.append(
            {
                "id": i,
                "severity": item["severity"],
                "status": item["status"],
                "damage_type": item["type"],
                "lat": item["lat"],
                "lng": item["lng"],
                "address": item["address"],
                "created_at": iso(created),
                "resolved_at": iso(resolved_at) if resolved_at else None,
            }
        )
    return {
        "now": iso(NOW),
        "reports": reports,
        "expected_summary": stats.summary(reports, NOW),
        "expected_alerts": stats.alerts(reports, NOW),
    }


def yolo_fixture() -> dict:
    rows = [
        [320, 320, 100, 50, 4, 0.91],
        [322, 321, 98, 52, 4, 0.80],  # suppressed by NMS (same class, overlaps)
        [322, 321, 98, 52, 0, 0.55],  # kept: different class
        [600, 500, 60, 30, 1, 0.40],
        [50, 600, 40, 40, 2, 0.20],  # below threshold
        [5, 170, 30, 30, 3, 0.66],  # clipped at the image edge
    ]
    out = np.zeros((1, 9, len(rows)), dtype=np.float32)
    for i, (cx, cy, w, h, cls, score) in enumerate(rows):
        out[0, :4, i] = [cx, cy, w, h]
        out[0, 4 + cls, i] = score
    names = ["alligator crack", "transverse crack", "longitudinal crack", "other corruption", "Pothole"]
    params = {"scale": 0.5, "pad_x": 0, "pad_y": 160, "width": 1280, "height": 640}
    expected = postprocess(out, names, **params)
    return {"rows": rows, **params, "expected": expected}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "stats_parity.json").write_text(json.dumps(stats_fixture(), indent=1) + "\n")
    (OUT / "yolo_parity.json").write_text(json.dumps(yolo_fixture(), indent=1) + "\n")
    print("fixtures written to", OUT)

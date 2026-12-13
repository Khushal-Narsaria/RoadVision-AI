import numpy as np

from app.detector import nms, postprocess
from tests.conftest import jpeg_bytes


def test_detect_endpoint_runs_model(client):
    r = client.post("/api/detect", files={"file": ("road.jpg", jpeg_bytes((800, 600)), "image/jpeg")})
    assert r.status_code == 200
    body = r.json()
    assert body["width"] == 800 and body["height"] == 600
    assert isinstance(body["detections"], list)
    assert body["summary"]["count"] == len(body["detections"])


def test_detect_rejects_text(client):
    r = client.post("/api/detect", files={"file": ("a.txt", b"hello", "text/plain")})
    assert r.status_code == 415


def test_health_reports_model(client):
    assert client.get("/api/health").json()["model_loaded"] is True


def _fake_output(rows):
    """Build a (1, 9, N) YOLOv8 tensor from (cx, cy, w, h, class, score) rows."""
    out = np.zeros((1, 9, len(rows)), dtype=np.float32)
    for i, (cx, cy, w, h, cls, score) in enumerate(rows):
        out[0, :4, i] = [cx, cy, w, h]
        out[0, 4 + cls, i] = score
    return out


NAMES = ["alligator crack", "transverse crack", "longitudinal crack", "other corruption", "Pothole"]


def test_postprocess_maps_letterbox_back_and_labels():
    # 1280x640 image -> scale 0.5, pad_y 160
    out = _fake_output([(320, 320, 100, 50, 4, 0.9), (10, 10, 5, 5, 0, 0.1)])
    dets = postprocess(out, NAMES, 0.5, 0, 160, 1280, 640)
    assert len(dets) == 1
    d = dets[0]
    assert d["label"] == "Pothole" and d["damage_type"] == "pothole"
    assert d["box"] == [540.0, 270.0, 740.0, 370.0]


def test_nms_is_class_aware():
    boxes = np.array([[0, 0, 10, 10], [1, 1, 10, 10], [0, 0, 10, 10]], dtype=np.float32)
    scores = np.array([0.9, 0.8, 0.7])
    classes = np.array([0, 0, 1])
    assert nms(boxes, scores, classes, 0.45) == [0, 2]


def test_postprocess_parity_fixture():
    """Same fixture as src/lib/yolo.test.js, so browser and server agree."""
    import json
    from pathlib import Path

    fx = json.loads((Path(__file__).parent / "fixtures" / "yolo_parity.json").read_text())
    out = _fake_output(fx["rows"])
    dets = postprocess(out, NAMES, fx["scale"], fx["pad_x"], fx["pad_y"], fx["width"], fx["height"])
    assert dets == fx["expected"]

"""YOLOv8 road-damage detection with onnxruntime (no PyTorch at runtime).

Pre- and post-processing mirror src/lib/yolo.js so the browser demo and the API
return the same boxes for the same image.
"""

from __future__ import annotations

import ast
import logging
import threading
from pathlib import Path

import numpy as np
from PIL import Image

log = logging.getLogger("roadvision")

INPUT_SIZE = 640
CONF_THRESHOLD = 0.25
IOU_THRESHOLD = 0.45

# Raw model class -> (machine key, display label). Kept identical to src/lib/yolo.js.
CLASS_MAP = {
    "alligator crack": ("alligator_crack", "Alligator crack"),
    "transverse crack": ("transverse_crack", "Transverse crack"),
    "longitudinal crack": ("longitudinal_crack", "Longitudinal crack"),
    "other corruption": ("surface_damage", "Surface damage"),
    "pothole": ("pothole", "Pothole"),
}


def letterbox(img: Image.Image, size: int = INPUT_SIZE) -> tuple[np.ndarray, float, int, int]:
    """Resize keeping aspect ratio and pad to a square, as Ultralytics does."""
    w, h = img.size
    scale = min(size / w, size / h)
    nw, nh = round(w * scale), round(h * scale)
    resized = img.resize((nw, nh), Image.BILINEAR)
    canvas = Image.new("RGB", (size, size), (114, 114, 114))
    pad_x, pad_y = (size - nw) // 2, (size - nh) // 2
    canvas.paste(resized, (pad_x, pad_y))
    arr = np.asarray(canvas, dtype=np.float32) / 255.0
    return arr.transpose(2, 0, 1)[None, ...], scale, pad_x, pad_y


def iou(box: np.ndarray, boxes: np.ndarray) -> np.ndarray:
    x1 = np.maximum(box[0], boxes[:, 0])
    y1 = np.maximum(box[1], boxes[:, 1])
    x2 = np.minimum(box[2], boxes[:, 2])
    y2 = np.minimum(box[3], boxes[:, 3])
    inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    area = (box[2] - box[0]) * (box[3] - box[1])
    areas = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
    return inter / np.maximum(area + areas - inter, 1e-9)


def nms(boxes: np.ndarray, scores: np.ndarray, classes: np.ndarray, thr: float) -> list[int]:
    """Class-aware greedy non-maximum suppression."""
    keep: list[int] = []
    order = scores.argsort()[::-1]
    while order.size:
        i = int(order[0])
        keep.append(i)
        rest = order[1:]
        same = classes[rest] == classes[i]
        overl = iou(boxes[i], boxes[rest]) > thr
        order = rest[~(same & overl)]
    return keep


def postprocess(
    output: np.ndarray,
    names: list[str],
    scale: float,
    pad_x: int,
    pad_y: int,
    width: int,
    height: int,
    conf: float = CONF_THRESHOLD,
) -> list[dict]:
    preds = output[0].T  # (8400, 4 + nc)
    scores_all = preds[:, 4:]
    cls = scores_all.argmax(axis=1)
    scores = scores_all[np.arange(len(cls)), cls]
    mask = scores >= conf
    if not mask.any():
        return []
    preds, cls, scores = preds[mask], cls[mask], scores[mask]
    cx, cy, bw, bh = preds[:, 0], preds[:, 1], preds[:, 2], preds[:, 3]
    boxes = np.stack([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2], axis=1)
    boxes[:, [0, 2]] = (boxes[:, [0, 2]] - pad_x) / scale
    boxes[:, [1, 3]] = (boxes[:, [1, 3]] - pad_y) / scale
    boxes[:, [0, 2]] = boxes[:, [0, 2]].clip(0, width)
    boxes[:, [1, 3]] = boxes[:, [1, 3]].clip(0, height)

    out = []
    for i in nms(boxes, scores, cls, IOU_THRESHOLD):
        raw = names[int(cls[i])].lower()
        key, label = CLASS_MAP.get(raw, ("other", raw.capitalize()))
        out.append(
            {
                "box": [round(float(v), 1) for v in boxes[i]],
                "confidence": round(float(scores[i]), 4),
                "label": label,
                "damage_type": key,
            }
        )
    out.sort(key=lambda d: d["confidence"], reverse=True)
    return out


class Detector:
    def __init__(self, model_path: Path):
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        self.session = ort.InferenceSession(str(model_path), opts, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        meta = self.session.get_modelmeta().custom_metadata_map
        names_dict = ast.literal_eval(meta.get("names", "{}")) or {}
        self.names = [names_dict[k] for k in sorted(names_dict)]
        self._lock = threading.Lock()

    def detect(self, img: Image.Image) -> list[dict]:
        img = img.convert("RGB")
        tensor, scale, px, py = letterbox(img)
        with self._lock:
            (output,) = self.session.run(None, {self.input_name: tensor})
        return postprocess(output, self.names, scale, px, py, img.width, img.height)


_detector: Detector | None = None
_detector_error: str | None = None


def get_detector(model_path: Path) -> Detector | None:
    """Load the model lazily once. Returns None (and remembers why) if unavailable."""
    global _detector, _detector_error
    if _detector is None and _detector_error is None:
        try:
            _detector = Detector(model_path)
            log.info("Loaded detection model %s", model_path)
        except Exception as exc:  # pragma: no cover - depends on the deploy
            _detector_error = f"{type(exc).__name__}: {exc}"
            log.error("Detection model unavailable: %s", _detector_error)
    return _detector

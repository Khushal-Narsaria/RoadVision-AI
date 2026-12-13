"""Download the third-party YOLOv8 road-damage weights and export them to ONNX.

The weights are not trained by this project. They come from the Hugging Face
repository ``ozair23/yolov8-road-damage-detector`` (pinned revision below), whose
``data.yaml`` lists five RDD2022 classes. The repository declares no licence.

This is a one-off developer step. It needs the heavy ``ultralytics`` + PyTorch
stack, which the API itself does not use (the API runs the ONNX file with
``onnxruntime``)::

    pip install ultralytics onnx onnxslim
    python tools/export_onnx.py
"""

from __future__ import annotations

import hashlib
import shutil
import sys
import urllib.request
from pathlib import Path

REPO = "ozair23/yolov8-road-damage-detector"
REVISION = "22f923ca00f83dff58c5b9144e88398cb8e290b7"
URL = f"https://huggingface.co/{REPO}/resolve/{REVISION}/best.pt"

HERE = Path(__file__).resolve().parent
OUT_DIR = HERE.parent / "models"


def main() -> int:
    OUT_DIR.mkdir(exist_ok=True)
    weights = OUT_DIR / "road_damage_best.pt"
    if not weights.exists():
        print(f"Downloading {URL}")
        with urllib.request.urlopen(URL) as resp, weights.open("wb") as fh:  # noqa: S310 (pinned https URL)
            shutil.copyfileobj(resp, fh)
    print("sha256(best.pt) =", hashlib.sha256(weights.read_bytes()).hexdigest())

    from ultralytics import YOLO  # imported late: heavy optional dependency

    model = YOLO(str(weights))
    print("classes:", model.names)
    exported = Path(model.export(format="onnx", imgsz=640, opset=12, simplify=True, dynamic=False))
    target = OUT_DIR / "road-damage.onnx"
    shutil.move(str(exported), target)
    print(f"Wrote {target} ({target.stat().st_size / 1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

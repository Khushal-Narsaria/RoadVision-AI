from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from ..detector import get_detector
from ..images import open_image, read_limited
from ..security import rate_limit

router = APIRouter(tags=["detection"])


@router.post("/api/detect", dependencies=[Depends(rate_limit("detect", 60, 60))])
async def detect(request: Request, file: UploadFile = File(...)) -> dict:
    """Run the road-damage model on one image. Nothing is stored."""
    settings = request.app.state.settings
    detector = get_detector(settings.model_path)
    if detector is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Detection model is not available on this server")
    img = open_image(await read_limited(file, settings.max_upload_bytes))
    detections = await run_in_threadpool(detector.detect, img)
    return {
        "width": img.width,
        "height": img.height,
        "detections": detections,
        "summary": {"count": len(detections), "labels": sorted({d["label"] for d in detections})},
    }

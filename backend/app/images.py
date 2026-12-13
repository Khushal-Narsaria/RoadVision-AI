"""Upload validation: size cap, real image check, EXIF-stripping re-encode."""

from __future__ import annotations

import io

from fastapi import HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_PIXELS = 40_000_000
MAX_SIDE = 1600
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


async def read_limited(upload: UploadFile, max_bytes: int) -> bytes:
    """Read at most max_bytes, rejecting larger uploads without buffering them all."""
    chunks, size = [], 0
    while chunk := await upload.read(256 * 1024):
        size += len(chunk)
        if size > max_bytes:
            raise HTTPException(
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                f"Image is larger than {max_bytes // (1024 * 1024)} MB",
            )
        chunks.append(chunk)
    if size == 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Empty file")
    return b"".join(chunks)


def open_image(data: bytes) -> Image.Image:
    try:
        probe = Image.open(io.BytesIO(data))
        fmt = probe.format
        probe.verify()
        if fmt not in ALLOWED_FORMATS:
            raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Use a JPEG, PNG or WebP image")
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)
        img.load()
    except HTTPException:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError) as exc:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "File is not a readable image") from exc
    return img.convert("RGB")


def to_stored_jpeg(img: Image.Image) -> bytes:
    """Downscale and re-encode. Re-encoding drops EXIF, including any GPS tags."""
    copy = img.copy()
    copy.thumbnail((MAX_SIDE, MAX_SIDE))
    buf = io.BytesIO()
    copy.save(buf, format="JPEG", quality=85, optimize=True)
    return buf.getvalue()

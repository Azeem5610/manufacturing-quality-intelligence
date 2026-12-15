from io import BytesIO
from pathlib import Path
import re
from typing import Tuple
import uuid

from fastapi import HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError

from app.config import (
    ALLOWED_CONTENT_TYPES,
    ALLOWED_EXTENSIONS,
    ALLOWED_PIL_FORMATS,
    ANNOTATED_DIR,
    MAX_UPLOAD_BYTES,
    ORIGINALS_DIR,
)

SAFE_FILENAME_RE = re.compile(r"^[a-f0-9]{32}\.(jpg|jpeg|png|bmp)$")


def ensure_upload_directories() -> None:
    ORIGINALS_DIR.mkdir(parents=True, exist_ok=True)
    ANNOTATED_DIR.mkdir(parents=True, exist_ok=True)


def _read_limited_bytes(upload_file: UploadFile, max_bytes: int) -> bytes:
    chunks = []
    total_read = 0
    chunk_size = 1024 * 1024  # 1 MB chunks
    while True:
        chunk = upload_file.file.read(chunk_size)
        if not chunk:
            break
        total_read += len(chunk)
        if total_read > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Image exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _validate_image_bytes(raw_bytes: bytes) -> str:
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            img_format = img.format
            img.verify()

        with Image.open(BytesIO(raw_bytes)) as img:
            img.load()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is not a valid or readable image.",
        ) from exc

    if img_format not in ALLOWED_PIL_FORMATS:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG, and BMP image contents are allowed.",
        )

    return img_format


def validate_and_save_upload(upload_file: UploadFile) -> Tuple[str, Path, str, Path]:
    """Validate upload metadata and image bytes, then persist safely with a UUID filename.

    Returns:
        (relative_original_key, original_abs_path, relative_annotated_key, annotated_abs_path)
    """
    ensure_upload_directories()

    extension = Path(upload_file.filename or "").suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Invalid image extension. Allowed extensions: .jpg, .jpeg, .png, .bmp.",
        )

    if upload_file.content_type and upload_file.content_type.lower() not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG, and BMP MIME types are allowed.",
        )

    raw_bytes = _read_limited_bytes(upload_file, MAX_UPLOAD_BYTES)
    _validate_image_bytes(raw_bytes)

    file_id = uuid.uuid4().hex
    original_filename = f"{file_id}{extension}"
    annotated_filename = f"{file_id}.jpg"

    original_abs_path = ORIGINALS_DIR / original_filename
    annotated_abs_path = ANNOTATED_DIR / annotated_filename

    original_abs_path.write_bytes(raw_bytes)

    return (
        f"originals/{original_filename}",
        original_abs_path,
        f"annotated/{annotated_filename}",
        annotated_abs_path,
    )


def remove_file_quietly(path: Path) -> None:
    try:
        if path.exists() and path.is_file():
            path.unlink()
    except OSError:
        pass


def validate_upload_target(category: str, filename: str) -> Path:
    """Validate category and filename format and return expected safe Path (may not exist on disk yet)."""
    if category == "originals":
        base_dir = ORIGINALS_DIR.resolve()
    elif category == "annotated":
        base_dir = ANNOTATED_DIR.resolve()
    else:
        raise HTTPException(status_code=404, detail="Image category not found.")

    if not SAFE_FILENAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid image filename.")

    target = (base_dir / filename).resolve()
    if not target.is_relative_to(base_dir):
        raise HTTPException(status_code=404, detail="Image not found.")

    return target


def resolve_safe_upload_file(category: str, filename: str) -> Path:
    """Resolve an image path inside ORIGINALS_DIR or ANNOTATED_DIR without path traversal."""
    target = validate_upload_target(category, filename)
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Image not found.")
    return target

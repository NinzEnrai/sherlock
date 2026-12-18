"""Local-first image evidence provider.

The default path never uploads the image anywhere. It extracts EXIF metadata,
computes file hashes, runs local OCR when Tesseract is installed, and returns
manual follow-up links for reverse-image search. Optional vision-model calls are
left to a separate, explicitly configured provider.
"""

from __future__ import annotations

import hashlib
import shutil
import subprocess
from pathlib import Path
from typing import Any

from osint_suite.findings import Finding, RunResult

PROVIDER = "image"
MAX_FILE_BYTES = 64 * 1024 * 1024
GEO_SERVICES = [
    {"name": "Google Lens", "url": "https://lens.google.com/"},
    {"name": "Yandex Images", "url": "https://yandex.com/images/"},
    {"name": "Bing Visual Search", "url": "https://www.bing.com/visualsearch"},
    {"name": "TinEye", "url": "https://tineye.com/"},
]


class ImageInputError(ValueError):
    """Raised when the supplied image path cannot be processed."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _rational(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError, ZeroDivisionError):
        return 0.0


def _dms_to_decimal(dms: Any, ref: Any) -> float | None:
    try:
        degrees, minutes, seconds = [_rational(part) for part in dms]
        decimal = degrees + (minutes / 60.0) + (seconds / 3600.0)
    except (TypeError, ValueError):
        return None
    if str(ref).upper() in {"S", "W"}:
        decimal = -decimal
    return round(decimal, 7)


def _pillow_metadata(path: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return (metadata, findings evidence) using Pillow when available."""
    metadata: dict[str, Any] = {}
    try:
        from PIL import Image, ExifTags
    except ImportError:
        return {"available": False, "reason": "Pillow is not installed"}, metadata

    metadata["available"] = True
    with Image.open(path) as image:
        metadata["format"] = image.format
        metadata["width"], metadata["height"] = image.size
        metadata["mode"] = image.mode
        try:
            exif = image.getexif()
        except Exception:
            exif = None
        if exif:
            named = {}
            for key, value in exif.items():
                name = ExifTags.TAGS.get(key, str(key))
                if name in {"Make", "Model", "Software", "DateTime", "DateTimeOriginal", "DateTimeDigitized", "Artist", "Copyright", "ImageDescription"}:
                    named[name] = str(value)
            if named:
                metadata["exif"] = named
            try:
                gps_ifd = exif.get_ifd(ExifTags.IFD.GPSInfo)
            except Exception:
                gps_ifd = None
            if not gps_ifd:
                try:
                    raw = image._getexif() or {}
                    gps_ifd = raw.get(34853) or {}
                except Exception:
                    gps_ifd = {}
            if gps_ifd:
                gps = {}
                lat_ref = gps_ifd.get(1) or gps_ifd.get("GPSLatitudeRef")
                lat = gps_ifd.get(2) or gps_ifd.get("GPSLatitude")
                lon_ref = gps_ifd.get(3) or gps_ifd.get("GPSLongitudeRef")
                lon = gps_ifd.get(4) or gps_ifd.get("GPSLongitude")
                if lat is not None and lon is not None:
                    decimal_lat = _dms_to_decimal(lat, lat_ref)
                    decimal_lon = _dms_to_decimal(lon, lon_ref)
                    if decimal_lat is not None and decimal_lon is not None:
                        metadata["gps"] = {"lat": decimal_lat, "lon": decimal_lon}
                        gps = metadata["gps"]
                altitude = gps_ifd.get(6) or gps_ifd.get("GPSAltitude")
                if altitude is not None:
                    gps["altitude"] = _rational(altitude)
                if gps:
                    metadata["gps"] = gps
    return metadata, metadata


def _run_ocr(path: Path, timeout: float) -> tuple[str | None, str | None]:
    binary = shutil.which("tesseract")
    if not binary:
        return None, "tesseract is not installed"
    try:
        completed = subprocess.run(
            [binary, str(path), "stdout", "--psm", "6"],
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        return None, str(error)
    if completed.returncode != 0:
        return None, completed.stderr.strip()[:500] or f"tesseract exited with code {completed.returncode}"
    text = completed.stdout.strip()
    return text, None


def run(
    path_value: str,
    *,
    ocr: bool = True,
    timeout: float = 30.0,
) -> RunResult:
    """Build a local evidence pack for one image."""
    path = Path(path_value).expanduser()
    if not path.is_file():
        raise ImageInputError("Image path is not a readable file.")
    size = path.stat().st_size
    if size > MAX_FILE_BYTES:
        raise ImageInputError("Image is larger than the 64 MiB safety limit.")

    findings: list[Finding] = []
    errors: list[dict[str, str]] = []
    checks: dict[str, Any] = {}
    target = path.name
    digest = sha256_file(path)
    findings.append(
        Finding(
            provider=PROVIDER,
            target=target,
            kind="image",
            source="sha256",
            claim="SHA-256 hash of the source image.",
            evidence={"sha256": digest, "bytes": size},
            confidence="high",
            caveats=["A hash identifies this file; it does not identify people or places."],
        )
    )

    metadata: dict[str, Any] = {}
    try:
        metadata, _ = _pillow_metadata(path)
        checks["metadata"] = {"source": "exif", "available": metadata.get("available", False)}
        if metadata.get("exif"):
            findings.append(
                Finding(
                    provider=PROVIDER,
                    target=target,
                    kind="image",
                    source="exif",
                    claim="Embedded EXIF metadata found in the image.",
                    evidence={"exif": metadata["exif"]},
                    confidence="medium",
                    caveats=["EXIF can be edited, stripped, or inherited from another device."],
                )
            )
        gps = metadata.get("gps")
        if gps and "lat" in gps and "lon" in gps:
            lat, lon = gps["lat"], gps["lon"]
            findings.append(
                Finding(
                    provider=PROVIDER,
                    target=target,
                    kind="image",
                    source="exif-gps",
                    claim="The image embeds GPS coordinates.",
                    url=f"https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=15/{lat}/{lon}",
                    evidence={"gps": gps},
                    confidence="high",
                    caveats=[
                        "Embedded coordinates record where the device was, not necessarily where the subject is.",
                        "Coordinates may be stale, synthetic, or from another device.",
                    ],
                )
            )
    except Exception as error:  # Pillow raises several decoder-specific errors
        errors.append({"source": "metadata", "message": str(error)})
        checks["metadata"] = {"source": "exif", "error": str(error)}

    if ocr:
        text, ocr_error = _run_ocr(path, timeout)
        if text:
            findings.append(
                Finding(
                    provider=PROVIDER,
                    target=target,
                    kind="image",
                    source="ocr",
                    claim="Text recognized in the image by local OCR.",
                    evidence={"text": text[:4000], "truncated": len(text) > 4000},
                    confidence="low",
                    caveats=["OCR text is a hint; verify every string against the original image."],
                )
            )
            checks["ocr"] = {"source": "ocr", "characters": len(text)}
        elif ocr_error:
            checks["ocr"] = {"source": "ocr", "skipped": ocr_error}
    else:
        checks["ocr"] = {"source": "ocr", "skipped": "disabled"}

    meta = {
        "external_upload": False,
        "sha256": digest,
        "bytes": size,
        "checks": checks,
        "manual_followups": GEO_SERVICES,
        "note": "Use reverse-image search manually only after confirming you may share the image.",
    }
    return RunResult(provider=PROVIDER, target=target, findings=findings, errors=errors, meta=meta)

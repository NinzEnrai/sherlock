"""Small file-backed case store for OSINT suite runs."""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

from osint_suite.findings import RunResult


def default_runs_dir() -> Path:
    configured = os.environ.get("OSINT_SUITE_RUNS_DIR")
    if configured:
        return Path(configured).expanduser()
    return Path.home() / ".local" / "share" / "osint-suite" / "runs"


def save_run(result: RunResult, runs_dir: str | os.PathLike[str] | None = None) -> Path:
    """Write one result JSON under runs_dir and return its directory.

    The result is written to a temporary file in the same directory and then
    atomically renamed, so a crash cannot leave a half-written report.
    """
    base = Path(runs_dir).expanduser() if runs_dir else default_runs_dir()
    base.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    run_id = f"{stamp}-{result.provider}-{uuid.uuid4().hex[:8]}"
    target = base / run_id
    target.mkdir(parents=True, exist_ok=False)
    final = target / "result.json"
    temp = target / "result.json.tmp"
    temp.write_text(json.dumps(result.to_dict(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(temp, final)
    return target

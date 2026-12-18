#!/usr/bin/env python3
"""Build the pinned Sherlock site pack.

Usage:
  <venv>/bin/python scripts/build_site_pack.py [--exclusions URL_OR_FILE] [--out DIR]

The pack is the installed sherlock-project data.json minus the upstream
false-positive exclusion list, with a SHA-256 sidecar used by the Host.
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import pathlib
import urllib.request

import sherlock_project

DEFAULT_EXCLUSIONS = "https://raw.githubusercontent.com/sherlock-project/sherlock/refs/heads/exclusions/false_positive_exclusions.txt"


def read_exclusions(source: str) -> str:
    if source.startswith("http://") or source.startswith("https://"):
        with urllib.request.urlopen(source, timeout=30) as response:
            return response.read().decode("utf-8")
    return pathlib.Path(source).read_text(encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--exclusions", default=DEFAULT_EXCLUSIONS)
    parser.add_argument("--out", default=str(pathlib.Path(__file__).resolve().parent.parent / "data"))
    args = parser.parse_args()

    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    data_path = pathlib.Path(sherlock_project.__file__).parent / "resources" / "data.json"
    raw_bytes = data_path.read_bytes()
    data = json.loads(raw_bytes)
    sites = {key: value for key, value in data.items() if key != "$schema"}
    exclusions_text = read_exclusions(args.exclusions)
    exclusions = [line.strip() for line in exclusions_text.splitlines() if line.strip() and not line.startswith("#")]
    excluded_present = [name for name in exclusions if name in sites]
    pack = {"$schema": "data.schema.json", **{key: value for key, value in sites.items() if key not in excluded_present}}
    if len(pack) <= 1:
        raise SystemExit("Empty site pack; refusing to write.")

    pack_path = out / "site-pack.json"
    pack_bytes = (json.dumps(pack, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    pack_path.write_bytes(pack_bytes)
    meta = {
        "engineVersion": getattr(sherlock_project, "__version__", "0.16.2"),
        "sourceRepo": "https://github.com/sherlock-project/sherlock",
        "sourceDataSha256": hashlib.sha256(raw_bytes).hexdigest(),
        "exclusionsSha256": hashlib.sha256(exclusions_text.encode("utf-8")).hexdigest(),
        "exclusionsCount": len(exclusions),
        "excludedPresent": len(excluded_present),
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "rawSiteCount": len(sites),
        "siteCount": len(pack) - 1,
        "nsfwCount": sum(1 for value in pack.values() if isinstance(value, dict) and value.get("isNSFW")),
        "sha256": hashlib.sha256(pack_bytes).hexdigest(),
    }
    (out / "site-pack.meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()

"""Command line interface for the OSINT suite."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys

from osint_suite import __version__
from osint_suite.providers import aviation as aviation_provider
from osint_suite.providers import email as email_provider
from osint_suite.providers import image as image_provider
from osint_suite.store import save_run


def _print_result(result, as_json: bool, saved_path=None) -> None:
    if as_json:
        print(json.dumps(result.to_dict(), indent=2, ensure_ascii=False))
        if saved_path is not None:
            print(f"saved to {saved_path}", file=sys.stderr)
        return
    payload = result.to_dict()
    print(f"{payload['provider']} · {payload['target']}")
    print(f"findings: {len(payload['findings'])} · errors: {len(payload['errors'])}")
    for finding in payload["findings"]:
        print(f"- [{finding['confidence']}] {finding['source']}: {finding['claim']}")
        if finding.get("url"):
            print(f"  {finding['url']}")
    for error in payload["errors"]:
        print(f"! {error['source']}: {error['message']}")
    checks = payload.get("meta", {}).get("checks", {})
    for name, check in checks.items():
        if isinstance(check, dict):
            state = check.get("skipped") or check.get("error") or ("ok" if "status_code" in check or "resolved" in check else "")
            if state:
                print(f"  check {name}: {state}")
    if payload.get("meta", {}).get("manual_followups"):
        print("manual follow-ups (no automatic upload):")
        for item in payload["meta"]["manual_followups"]:
            print(f"  - {item['name']}: {item['url']}")
    if saved_path is not None:
        print(f"saved to {saved_path}")


def _run_username(argv: list[str]) -> int:
    """Forward username work to the installed Sherlock engine."""
    command = [sys.executable, "-m", "sherlock_project", *argv]
    return subprocess.call(command)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="osint", description=f"OSINT suite {__version__} (Sherlock fork extensions)")
    sub = parser.add_subparsers(dest="command", required=True)

    p_email = sub.add_parser("email", help="Safe public-source email pivot (no credentials/stealer logs).")
    p_email.add_argument("address")
    p_email.add_argument("--json", action="store_true", dest="as_json")
    p_email.add_argument("--no-redact", action="store_true", help="Show the full address in the report (default: mask).")
    p_email.add_argument("--no-gravatar", action="store_true")
    p_email.add_argument("--no-dns", action="store_true")
    p_email.add_argument("--hibp-key-env", default="HIBP_API_KEY", help="Environment variable holding the HIBP API key.")
    p_email.add_argument("--timeout", type=float, default=10.0)
    p_email.add_argument("--save", action="store_true", help="Save the JSON result under the case store.")

    p_image = sub.add_parser("image", help="Local-first image evidence pack (no automatic upload).")
    p_image.add_argument("path")
    p_image.add_argument("--json", action="store_true", dest="as_json")
    p_image.add_argument("--no-ocr", action="store_true")
    p_image.add_argument("--timeout", type=float, default=30.0)
    p_image.add_argument("--save", action="store_true", help="Save the JSON result under the case store.")

    p_flight = sub.add_parser("flight", help="Experimental aircraft-overhead geometry solver (not a live tracker).")
    p_flight.add_argument("--observer", required=True, help="lat,lon,elevation_m (elevation metres MSL).")
    altitude_group = p_flight.add_mutually_exclusive_group(required=True)
    altitude_group.add_argument("--altitude-m", type=float, help="Aircraft altitude in metres MSL.")
    altitude_group.add_argument("--altitude-ft", type=float, help="Aircraft altitude in feet MSL.")
    angle_group = p_flight.add_mutually_exclusive_group(required=True)
    angle_group.add_argument("--elevation-angle", type=float, help="Observed elevation angle above horizon in degrees.")
    angle_group.add_argument("--slant-distance-m", type=float, help="Line-of-sight distance to the aircraft in metres.")
    p_flight.add_argument("--bearing", type=float, required=True, help="Bearing from observer to aircraft, degrees clockwise from north.")
    p_flight.add_argument("--json", action="store_true", dest="as_json")
    p_flight.add_argument("--save", action="store_true", help="Save the JSON result under the case store.")

    return parser


def main(argv: list[str] | None = None) -> int:
    args_list = list(sys.argv[1:] if argv is None else argv)
    if args_list and args_list[0] == "username":
        return _run_username(args_list[1:])
    parser = build_parser()
    args = parser.parse_args(args_list)
    if args.command == "email":
        try:
            key = os.environ.get(args.hibp_key_env) or None
            gravatar = not args.no_gravatar
            use_dns = not args.no_dns
            redact = not args.no_redact
            result = email_provider.run(
                args.address,
                gravatar=gravatar,
                dns=use_dns,
                hibp_api_key=key,
                timeout=args.timeout,
                redact=redact,
            )
        except email_provider.EmailInputError as error:
            print(f"email: {error}", file=sys.stderr)
            return 2
        saved_path = save_run(result) if args.save else None
        _print_result(result, args.as_json, saved_path)
        return 0
    if args.command == "image":
        try:
            result = image_provider.run(args.path, ocr=not args.no_ocr, timeout=args.timeout)
        except image_provider.ImageInputError as error:
            print(f"image: {error}", file=sys.stderr)
            return 2
        saved_path = save_run(result) if args.save else None
        _print_result(result, args.as_json, saved_path)
        return 0
    if args.command == "flight":
        try:
            parts = [float(part.strip()) for part in args.observer.split(",")]
            if len(parts) != 3:
                raise ValueError("observer must be lat,lon,elevation_m")
            altitude_m = args.altitude_m if args.altitude_m is not None else args.altitude_ft * 0.3048
            result = aviation_provider.run(
                parts[0],
                parts[1],
                parts[2],
                altitude_m,
                args.bearing,
                elevation_angle_deg=args.elevation_angle,
                slant_distance_m=args.slant_distance_m,
            )
        except (ValueError, aviation_provider.AviationInputError) as error:
            print(f"flight: {error}", file=sys.stderr)
            return 2
        saved_path = save_run(result) if args.save else None
        _print_result(result, args.as_json, saved_path)
        return 0
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())

"""Experimental ADS-B / geometry spike for aircraft-overhead geolocation.

This is deliberately a narrow solver, not a live flight tracker. Given an
observer's position, an aircraft altitude, and either an elevation angle or a
slant distance from the observer, it estimates the candidate ground point
below the aircraft. The optional OpenSky helper only fetches state vectors for
a caller-supplied bounding box; it does not track a person or aircraft.
"""

from __future__ import annotations

import math
from typing import Any

import requests

from osint_suite.findings import Finding, RunResult

PROVIDER = "aviation"
EARTH_RADIUS_M = 6_371_008.8
OPENSKY_STATES_URL = "https://opensky-network.org/api/states/all"
USER_AGENT = "sherlock-osint-suite/0.1 (aviation spike)"


class AviationInputError(ValueError):
    """Raised for invalid geometry inputs."""


def _validate_lat_lon(lat: float, lon: float) -> None:
    if not -90.0 <= lat <= 90.0:
        raise AviationInputError("Observer latitude must be between -90 and 90.")
    if not -180.0 <= lon <= 180.0:
        raise AviationInputError("Observer longitude must be between -180 and 180.")


def destination_point(lat: float, lon: float, bearing_deg: float, distance_m: float) -> tuple[float, float]:
    """Spherical direct geodesic: move distance_m from (lat, lon) on bearing_deg."""
    _validate_lat_lon(lat, lon)
    if distance_m < 0:
        raise AviationInputError("Ground distance cannot be negative.")
    lat1 = math.radians(lat)
    lon1 = math.radians(lon)
    bearing = math.radians(bearing_deg % 360.0)
    angular = distance_m / EARTH_RADIUS_M
    lat2 = math.asin(
        math.sin(lat1) * math.cos(angular)
        + math.cos(lat1) * math.sin(angular) * math.cos(bearing)
    )
    lon2 = lon1 + math.atan2(
        math.sin(bearing) * math.sin(angular) * math.cos(lat1),
        math.cos(angular) - math.sin(lat1) * math.sin(lat2),
    )
    return (round(math.degrees(lat2), 7), round(((math.degrees(lon2) + 540.0) % 360.0) - 180.0, 7))


def solve_geometry(
    observer_lat: float,
    observer_lon: float,
    observer_elevation_m: float,
    aircraft_altitude_m: float,
    bearing_deg: float,
    *,
    elevation_angle_deg: float | None = None,
    slant_distance_m: float | None = None,
) -> dict[str, Any]:
    """Estimate the ground point below an observed aircraft.

    Altitudes are metres above mean sea level. Exactly one of
    elevation_angle_deg (degrees above the horizon) or slant_distance_m
    (line-of-sight metres) must be supplied.
    """
    _validate_lat_lon(observer_lat, observer_lon)
    if (elevation_angle_deg is None) == (slant_distance_m is None):
        raise AviationInputError("Supply exactly one of elevation angle or slant distance.")
    height = aircraft_altitude_m - observer_elevation_m
    if height <= 0:
        raise AviationInputError("Aircraft altitude must be above the observer elevation.")

    if elevation_angle_deg is not None:
        if not 0.0 < elevation_angle_deg < 90.0:
            raise AviationInputError("Elevation angle must be greater than 0 and less than 90 degrees.")
        angle = math.radians(elevation_angle_deg)
        ground_range_m = height / math.tan(angle)
        slant_distance_m = height / math.sin(angle)
        method = "elevation-angle"
    else:
        assert slant_distance_m is not None
        if slant_distance_m <= height:
            raise AviationInputError("Slant distance must be greater than the altitude difference.")
        ground_range_m = math.sqrt(slant_distance_m ** 2 - height ** 2)
        method = "slant-distance"

    lat, lon = destination_point(observer_lat, observer_lon, bearing_deg, ground_range_m)
    return {
        "method": method,
        "observer": {"lat": observer_lat, "lon": observer_lon, "elevation_m": observer_elevation_m},
        "aircraft_altitude_m": aircraft_altitude_m,
        "height_difference_m": round(height, 2),
        "bearing_deg": bearing_deg % 360.0,
        "slant_distance_m": round(slant_distance_m, 2),
        "ground_range_m": round(ground_range_m, 2),
        "candidate": {"lat": lat, "lon": lon},
        "assumptions": [
            "Aircraft altitude and observer elevation are both metres above mean sea level.",
            "The line-of-sight measurement is accurate and terrain/earth-curvature effects are ignored at this range.",
            "A single bearing is assumed; a real multi-receiver or audio solution adds uncertainty.",
        ],
    }


def parse_opensky_states(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Normalize OpenSky /states/all vectors into a compact list."""
    states = payload.get("states") if isinstance(payload, dict) else None
    if not states:
        return []
    result = []
    for row in states:
        if not isinstance(row, (list, tuple)) or len(row) < 11:
            continue
        result.append(
            {
                "icao24": row[0],
                "callsign": (row[1] or "").strip() if isinstance(row[1], str) else row[1],
                "origin_country": row[2],
                "time_position": row[3],
                "longitude": row[5],
                "latitude": row[6],
                "baro_altitude_m": row[7],
                "on_ground": row[8],
                "velocity_mps": row[9],
                "true_track": row[10],
            }
        )
    return result


def fetch_opensky_states(
    lamin: float,
    lomin: float,
    lamax: float,
    lomax: float,
    *,
    session: requests.Session | None = None,
    timeout: float = 15.0,
) -> dict[str, Any]:
    """Fetch current state vectors inside a bounding box from OpenSky.

    Caller is responsible for complying with OpenSky's terms and rate limits.
    This helper is intentionally not wired into any automatic tracker.
    """
    if not (-90 <= lamin < lamax <= 90 and -180 <= lomin < lomax <= 180):
        raise AviationInputError("Invalid bounding box for OpenSky.")
    own = session is None
    session = session or requests.Session()
    try:
        response = session.get(
            OPENSKY_STATES_URL,
            params={"lamin": lamin, "lomin": lomin, "lamax": lamax, "lomax": lomax},
            timeout=timeout,
            headers={"User-Agent": USER_AGENT},
        )
        response.raise_for_status()
        payload = response.json()
    finally:
        if own:
            session.close()
    states = parse_opensky_states(payload)
    return {
        "time": payload.get("time") if isinstance(payload, dict) else None,
        "states": states,
        "count": len(states),
    }


def run(
    observer_lat: float,
    observer_lon: float,
    observer_elevation_m: float,
    aircraft_altitude_m: float,
    bearing_deg: float,
    *,
    elevation_angle_deg: float | None = None,
    slant_distance_m: float | None = None,
) -> RunResult:
    """Run the experimental geometry solver and return the shared result shape."""
    solver = solve_geometry(
        observer_lat,
        observer_lon,
        observer_elevation_m,
        aircraft_altitude_m,
        bearing_deg,
        elevation_angle_deg=elevation_angle_deg,
        slant_distance_m=slant_distance_m,
    )
    candidate = solver["candidate"]
    finding = Finding(
        provider=PROVIDER,
        target=f"{candidate['lat']},{candidate['lon']}",
        kind="aviation",
        source="adsb-geometry",
        claim="Candidate ground point beneath an aircraft from observer geometry (experimental).",
        url=f"https://www.openstreetmap.org/?mlat={candidate['lat']}&mlon={candidate['lon']}#map=14/{candidate['lat']}/{candidate['lon']}",
        evidence=solver,
        confidence="low",
        caveats=solver["assumptions"],
    )
    return RunResult(
        provider=PROVIDER,
        target=f"{candidate['lat']},{candidate['lon']}",
        findings=[finding],
        meta={
            "experimental": True,
            "method": solver["method"],
            "live_tracking": False,
            "assumptions": solver["assumptions"],
            "opensky_helper": "available; not called by this command",
        },
    )

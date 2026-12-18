"""Offline tests for the experimental aviation geometry spike."""

import math

import pytest

from osint_suite.providers import aviation


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


class FakeSession:
    def __init__(self, payload):
        self.payload = payload
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append((url, kwargs))
        return FakeResponse(self.payload)

    def close(self):
        pass


def test_solve_geometry_from_elevation_angle():
    solver = aviation.solve_geometry(0.0, 0.0, 0.0, 1000.0, 90.0, elevation_angle_deg=45.0)
    assert solver["method"] == "elevation-angle"
    assert solver["height_difference_m"] == 1000.0
    assert solver["ground_range_m"] == pytest.approx(1000.0, abs=0.01)
    assert solver["slant_distance_m"] == pytest.approx(1000.0 * math.sqrt(2), abs=0.01)
    assert solver["candidate"]["lat"] == pytest.approx(0.0, abs=1e-5)
    assert solver["candidate"]["lon"] == pytest.approx(0.008993, abs=1e-4)


def test_solve_geometry_from_slant_distance_matches_angle():
    slant = 1000.0 * math.sqrt(2)
    solver = aviation.solve_geometry(0.0, 0.0, 0.0, 1000.0, 90.0, slant_distance_m=slant)
    assert solver["method"] == "slant-distance"
    assert solver["ground_range_m"] == pytest.approx(1000.0, abs=0.01)
    assert solver["candidate"]["lon"] == pytest.approx(0.008993, abs=1e-4)


def test_solve_geometry_respects_observer_elevation_and_bearing():
    # 500 m above a 100 m observer, looking north at 45 degrees: 500 m ground range.
    solver = aviation.solve_geometry(52.0, 13.0, 100.0, 600.0, 0.0, elevation_angle_deg=45.0)
    assert solver["height_difference_m"] == 500.0
    assert solver["candidate"]["lat"] > 52.0
    assert solver["candidate"]["lon"] == pytest.approx(13.0, abs=1e-5)


@pytest.mark.parametrize(
    "kwargs",
    [
        {},
        {"elevation_angle_deg": 45.0, "slant_distance_m": 2000.0},
        {"elevation_angle_deg": 0.0},
        {"elevation_angle_deg": 90.0},
        {"slant_distance_m": 500.0},
    ],
)
def test_solve_geometry_rejects_invalid_inputs(kwargs):
    with pytest.raises(aviation.AviationInputError):
        aviation.solve_geometry(0.0, 0.0, 0.0, 1000.0, 90.0, **kwargs)


def test_altitude_below_observer_elevation_is_rejected():
    with pytest.raises(aviation.AviationInputError):
        aviation.solve_geometry(0.0, 0.0, 500.0, 400.0, 90.0, elevation_angle_deg=45.0)


def test_parse_opensky_states_and_fetch():
    payload = {
        "time": 1797620000,
        "states": [
            ["abc123", "TEST123 ", "Testland", 1797619990, 1797619990, 13.0, 52.0, 10000.0, False, 220.0, 90.0, 0.0, None, 10050.0, "1234", False, 0],
        ],
    }
    states = aviation.parse_opensky_states(payload)
    assert states == [
        {
            "icao24": "abc123",
            "callsign": "TEST123",
            "origin_country": "Testland",
            "time_position": 1797619990,
            "longitude": 13.0,
            "latitude": 52.0,
            "baro_altitude_m": 10000.0,
            "on_ground": False,
            "velocity_mps": 220.0,
            "true_track": 90.0,
        }
    ]
    session = FakeSession(payload)
    result = aviation.fetch_opensky_states(51.0, 12.0, 53.0, 14.0, session=session)
    assert result["count"] == 1
    assert result["time"] == 1797620000
    assert session.calls[0][0] == aviation.OPENSKY_STATES_URL
    assert session.calls[0][1]["params"]["lamin"] == 51.0


def test_run_returns_experimental_finding():
    result = aviation.run(0.0, 0.0, 0.0, 1000.0, 90.0, elevation_angle_deg=45.0).to_dict()
    assert result["provider"] == "aviation"
    assert result["meta"]["experimental"] is True
    assert result["meta"]["live_tracking"] is False
    assert result["findings"][0]["source"] == "adsb-geometry"
    assert "openstreetmap.org" in result["findings"][0]["url"]

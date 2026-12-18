"""Offline tests for the safe OSINT-suite providers."""

import json
import socket

import pytest
import requests

from osint_suite.findings import mask_email
from osint_suite.findings import Finding, RunResult
from osint_suite.providers import email as email_provider
from osint_suite.providers import image as image_provider
from osint_suite.store import save_run


class FakeResponse:
    def __init__(self, status_code, payload=None):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


class FakeSession:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append((url, kwargs))
        return self.responses.pop(0)

    def close(self):
        pass


def test_mask_email_and_validation():
    assert mask_email("alice@example.com") == "a***@example.com"
    assert email_provider.validate_email("alice@example.com") == "alice@example.com"
    for bad in ["", "not-an-email", "a@b", "a b@example.com"]:
        with pytest.raises(email_provider.EmailInputError):
            email_provider.validate_email(bad)


def test_email_provider_uses_public_sources_only_and_redacts(monkeypatch):
    session = FakeSession(
        [
            FakeResponse(200),  # gravatar
            FakeResponse(200, ["ExampleBreach", "SecondBreach"]),  # hibp
        ]
    )
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 80))],
    )
    result = email_provider.run(
        "alice@example.com",
        session=session,
        hibp_api_key="test-key",
        redact=True,
    )
    payload = result.to_dict()
    assert payload["target"] == "a***@example.com"
    assert payload["meta"]["public_sources_only"] is True
    assert "breach credentials" in payload["meta"]["excluded"]
    sources = {finding["source"] for finding in payload["findings"]}
    assert sources == {"gravatar", "hibp", "dns"}
    assert len([f for f in payload["findings"] if f["source"] == "hibp"]) == 2
    assert all("alice@example.com" not in json.dumps(f) for f in payload["findings"])
    # Gravatar receives only the MD5 hash; HIBP receives the address over HTTPS.
    assert "alice@example.com" not in session.calls[0][0]
    assert "alice@example.com" in session.calls[1][0]
    assert session.calls[1][1]["headers"]["hibp-api-key"] == "test-key"
    assert "test-key" not in json.dumps(payload)


def test_email_provider_handles_404_and_missing_key():
    session = FakeSession([FakeResponse(404), FakeResponse(404)])
    result = email_provider.run("alice@example.com", session=session, hibp_api_key="k", dns=False)
    payload = result.to_dict()
    assert [f["source"] for f in payload["findings"]] == []
    assert payload["meta"]["checks"]["gravatar"]["found"] is False
    assert payload["meta"]["checks"]["hibp"]["found"] is False


def test_email_provider_redacts_errors_when_redacted():
    class RaisingSession:
        def get(self, url, **kwargs):
            raise requests.RequestException(f"request failed for {url}")

        def close(self):
            pass

    result = email_provider.run(
        "alice@example.com",
        session=RaisingSession(),
        dns=False,
        hibp_api_key="k",
        redact=True,
    )
    payload = result.to_dict()
    dumped = json.dumps(payload)
    assert "alice@example.com" not in dumped
    assert len(payload["errors"]) == 2


def test_image_provider_local_evidence_without_upload(tmp_path, monkeypatch):
    pytest.importorskip("PIL")
    from PIL import Image

    image_path = tmp_path / "sample.png"
    Image.new("RGB", (32, 16), color=(10, 20, 30)).save(image_path)
    monkeypatch.setattr(image_provider, "_run_ocr", lambda path, timeout: ("HELLO 123", None))
    result = image_provider.run(str(image_path), ocr=True)
    payload = result.to_dict()
    assert payload["target"] == "sample.png"
    assert payload["meta"]["external_upload"] is False
    assert payload["meta"]["sha256"] == image_provider.sha256_file(image_path)
    sources = {f["source"] for f in payload["findings"]}
    assert {"sha256", "ocr"} <= sources
    assert any(item["name"] == "Google Lens" for item in payload["meta"]["manual_followups"])
    assert all("http://" not in str(f.get("url") or "") for f in payload["findings"])


def test_image_gps_conversion_handles_refs():
    assert image_provider._dms_to_decimal((52, 30, 0), "N") == 52.5
    assert image_provider._dms_to_decimal((52, 30, 0), "S") == -52.5
    assert image_provider._dms_to_decimal((13, 24, 0), "W") == -13.4


def test_image_provider_rejects_missing_file(tmp_path):
    with pytest.raises(image_provider.ImageInputError):
        image_provider.run(str(tmp_path / "missing.png"))


def test_save_run_writes_atomic_result_json(tmp_path):
    result = RunResult(
        provider="email",
        target="a***@example.com",
        findings=[Finding(provider="email", target="a***@example.com", kind="email", source="test", claim="test finding")],
        meta={"public_sources_only": True},
    )
    run_dir = save_run(result, tmp_path)
    data = json.loads((run_dir / "result.json").read_text(encoding="utf-8"))
    assert data["provider"] == "email"
    assert data["target"] == "a***@example.com"
    assert data["findings"][0]["claim"] == "test finding"
    assert not (run_dir / "result.json.tmp").exists()

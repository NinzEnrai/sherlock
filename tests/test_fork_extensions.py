"""Tests for the fork's structured-output, progress, and rate controls."""

import json
import sys

import pytest

from sherlock_project.notify import QueryNotifyComposite, QueryNotifyJSONL
from sherlock_project.result import QueryResult, QueryStatus
from sherlock_project import sherlock as sherlock_module
from sherlock_project.sherlock import (
    build_json_report,
    non_negative_float_check,
    positive_int_check,
)


def make_results():
    claimed = QueryResult(
        "octocat", "GitHub", "https://github.com/octocat", QueryStatus.CLAIMED, query_time=0.1
    )
    available = QueryResult(
        "octocat", "GitLab", "https://gitlab.com/octocat", QueryStatus.AVAILABLE, query_time=0.2
    )
    unknown = QueryResult(
        "octocat", "Example", "https://example.com/octocat", QueryStatus.UNKNOWN, context="Timeout Error"
    )
    return {
        "GitHub": {
            "url_main": "https://github.com/",
            "url_user": "https://github.com/octocat",
            "status": claimed,
            "http_status": 200,
            "response_text": b"",
        },
        "GitLab": {
            "url_main": "https://gitlab.com/",
            "url_user": "https://gitlab.com/octocat",
            "status": available,
            "http_status": 404,
            "response_text": b"",
        },
        "Example": {
            "url_main": "https://example.com/",
            "url_user": "https://example.com/octocat",
            "status": unknown,
            "http_status": "?",
            "response_text": b"",
        },
    }


def test_build_json_report_includes_all_statuses_and_counts():
    report = build_json_report("octocat", make_results(), include_all=True)
    assert report["username"] == "octocat"
    assert report["site_count"] == 3
    assert report["counts"] == {"claimed": 1, "available": 1, "unknown": 1, "waf": 0, "illegal": 0}
    assert [row["site"] for row in report["results"]] == ["GitHub", "GitLab", "Example"]
    assert report["results"][0]["status"] == "Claimed"
    assert report["results"][2]["context"] == "Timeout Error"


def test_build_json_report_can_filter_to_claimed_rows_only():
    report = build_json_report("octocat", make_results(), include_all=False)
    assert report["counts"]["available"] == 1
    assert [row["site"] for row in report["results"]] == ["GitHub"]


def test_validators_accept_and_reject_values():
    assert positive_int_check("4") == 4
    with pytest.raises(Exception):
        positive_int_check("0")
    with pytest.raises(Exception):
        positive_int_check("4.5")
    assert non_negative_float_check("0.25") == 0.25
    assert non_negative_float_check("0") == 0.0
    with pytest.raises(Exception):
        non_negative_float_check("-1")


def test_progress_jsonl_and_composite_emit_events(tmp_path):
    progress_path = tmp_path / "progress.jsonl"
    notifier = QueryNotifyJSONL(str(progress_path))
    seen = []

    class Recorder(QueryNotifyComposite.__mro__[0]):
        def start(self, message=None):
            seen.append(("start", message))

        def update(self, result):
            seen.append(("update", result.site_name))

        def finish(self, message=None):
            seen.append(("finish", None))

    composite = QueryNotifyComposite(Recorder(), notifier)
    composite.start("octocat")
    result = make_results()["GitHub"]["status"]
    composite.update(result)
    composite.finish()
    notifier.close()

    lines = [json.loads(line) for line in progress_path.read_text(encoding="utf-8").splitlines()]
    assert [line["event"] for line in lines] == ["user_start", "site_result", "run_complete"]
    assert lines[0]["username"] == "octocat"
    assert lines[1]["site"] == "GitHub"
    assert lines[1]["status"] == "Claimed"
    assert seen == [("start", "octocat"), ("update", "GitHub"), ("finish", None)]


def test_main_writes_json_and_progress_without_network(tmp_path, monkeypatch):
    outdir = tmp_path / "out"
    progress_path = tmp_path / "progress.jsonl"
    pack_path = (
        __import__("pathlib").Path(__file__).resolve().parent.parent
        / "sherlock_project"
        / "resources"
        / "data.json"
    )

    class FakeResponse:
        text = '{"tag_name": "v0.16.2", "html_url": "https://github.com/sherlock-project/sherlock/releases"}'

    monkeypatch.setattr(sherlock_module.requests, "get", lambda *a, **k: FakeResponse())

    def fake_sherlock(username, site_data, query_notify, **kwargs):
        query_notify.start(username)
        called.append(kwargs)
        result = QueryResult(
            username, "GitHub", f"https://github.com/{username}", QueryStatus.CLAIMED, query_time=0.1
        )
        query_notify.update(result)
        return {
            "GitHub": {
                "url_main": "https://github.com/",
                "url_user": f"https://github.com/{username}",
                "status": result,
                "http_status": 200,
                "response_text": b"",
            }
        }

    called = []
    monkeypatch.setattr(sherlock_module, "sherlock", fake_sherlock)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "sherlock",
            "--json",
            str(pack_path),
            "--ignore-exclusions",
            "--print-all",
            "--no-color",
            "--output-json",
            "--progress-json",
            str(progress_path),
            "--folderoutput",
            str(outdir),
            "--workers",
            "4",
            "--request-delay",
            "0",
            "--site",
            "GitHub",
            "octocat",
        ],
    )

    sherlock_module.main()

    report = json.loads((outdir / "octocat.json").read_text(encoding="utf-8"))
    assert report["username"] == "octocat"
    assert report["results"][0]["site"] == "GitHub"
    assert report["results"][0]["status"] == "Claimed"
    events = [json.loads(line) for line in progress_path.read_text(encoding="utf-8").splitlines()]
    assert events[0]["event"] == "run_start"
    assert events[0]["usernames"] == ["octocat"]
    assert events[-1]["event"] == "run_complete"
    assert called[0]["workers"] == 4
    assert called[0]["request_delay"] == 0.0

"""Shared result schema for OSINT suite providers."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    if not domain:
        return "***"
    first = local[:1] if local else ""
    return f"{first}***@{domain}"


@dataclass
class Finding:
    provider: str
    target: str
    kind: str
    source: str
    claim: str
    url: str | None = None
    evidence: dict[str, Any] = field(default_factory=dict)
    confidence: str = "low"
    retrieved_at: str = field(default_factory=now_iso)
    caveats: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "target": self.target,
            "kind": self.kind,
            "source": self.source,
            "claim": self.claim,
            "url": self.url,
            "evidence": self.evidence,
            "confidence": self.confidence,
            "retrievedAt": self.retrieved_at,
            "caveats": self.caveats,
        }


@dataclass
class RunResult:
    provider: str
    target: str
    findings: list[Finding] = field(default_factory=list)
    errors: list[dict[str, str]] = field(default_factory=list)
    meta: dict[str, Any] = field(default_factory=dict)
    generated_at: str = field(default_factory=now_iso)

    def to_dict(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "target": self.target,
            "generatedAt": self.generated_at,
            "findings": [finding.to_dict() for finding in self.findings],
            "errors": self.errors,
            "meta": self.meta,
        }

"""Safe public-source email pivot provider.

Only public, non-credential sources are used: DNS resolution, Gravatar's
hash-based avatar endpoint, and breach *names* from Have I Been Pwned when an
API key is configured. No breached passwords, hashes, stealer logs, session
data, or unmask-by-signup sources are requested or stored.
"""

from __future__ import annotations

import hashlib
import re
import socket
from typing import Any

import requests

from osint_suite.findings import Finding, RunResult, mask_email

PROVIDER = "email"
EMAIL_RE = re.compile(
    r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@"
    r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
)
HIBP_URL = "https://haveibeenpwned.com/api/v3/breachedaccount/{email}?truncateResponse=true"
GRAVATAR_URL = "https://www.gravatar.com/avatar/{hash}?d=404&s=80"
USER_AGENT = "sherlock-osint-suite/0.1 (+public-source email pivot)"


class EmailInputError(ValueError):
    """Raised when the supplied address is not a syntactically valid email."""


def validate_email(value: str) -> str:
    email = (value or "").strip()
    if len(email) > 254 or not EMAIL_RE.fullmatch(email):
        raise EmailInputError("Enter a valid email address.")
    return email


def gravatar_hash(email: str) -> str:
    return hashlib.md5(email.strip().lower().encode("utf-8")).hexdigest()


def _check_gravatar(email: str, session: requests.Session, timeout: float) -> tuple[list[Finding], dict[str, Any]]:
    digest = gravatar_hash(email)
    url = GRAVATAR_URL.format(hash=digest)
    findings: list[Finding] = []
    response = session.get(url, timeout=timeout, headers={"User-Agent": USER_AGENT})
    check: dict[str, Any] = {"source": "gravatar", "status_code": response.status_code, "hash": digest}
    if response.status_code == 200:
        findings.append(
            Finding(
                provider=PROVIDER,
                target="",
                kind="email",
                source="gravatar",
                claim="A public Gravatar avatar exists for this email hash.",
                url=f"https://www.gravatar.com/avatar/{digest}",
                evidence={"gravatar_hash": digest, "http_status": 200},
                confidence="medium",
                caveats=[
                    "Gravatar is keyed by an MD5 hash of the lower-cased address; the raw address was not sent.",
                    "An avatar/profile match is a lead, not proof of identity.",
                ],
            )
        )
    elif response.status_code == 404:
        check["found"] = False
    else:
        check["unexpected_status"] = True
    return findings, check


def _check_dns(email: str) -> tuple[list[Finding], dict[str, Any]]:
    domain = email.rsplit("@", 1)[1]
    try:
        infos = socket.getaddrinfo(domain, 80, proto=socket.IPPROTO_TCP)
        addresses = sorted({info[4][0] for info in infos})
        findings = [
            Finding(
                provider=PROVIDER,
                target="",
                kind="domain",
                source="dns",
                claim="The email domain resolves in DNS (A/AAAA).",
                evidence={"domain": domain, "addresses": addresses[:8]},
                confidence="low",
                caveats=["Domain resolution does not prove the mailbox exists or is controlled by the target."],
            )
        ]
        return findings, {"source": "dns", "domain": domain, "resolved": True, "addresses": addresses[:8]}
    except OSError as error:
        return [], {"source": "dns", "domain": domain, "resolved": False, "error": str(error)}


def _check_hibp(email: str, api_key: str, session: requests.Session, timeout: float) -> tuple[list[Finding], dict[str, Any]]:
    url = HIBP_URL.format(email=email)
    response = session.get(
        url,
        timeout=timeout,
        headers={"User-Agent": USER_AGENT, "hibp-api-key": api_key},
    )
    check: dict[str, Any] = {"source": "hibp", "status_code": response.status_code}
    if response.status_code == 404:
        check["found"] = False
        return [], check
    if response.status_code != 200:
        check["unexpected_status"] = True
        return [], check
    breaches = response.json()
    if not isinstance(breaches, list):
        check["unexpected_body"] = True
        return [], check
    findings: list[Finding] = []
    for breach in breaches:
        name = str(breach).strip()
        if not name:
            continue
        findings.append(
            Finding(
                provider=PROVIDER,
                target="",
                kind="email",
                source="hibp",
                claim=f"Email appears in breach: {name}.",
                url="https://haveibeenpwned.com/PwnedWebsites#" + name,
                evidence={"breach": name},
                confidence="high",
                caveats=[
                    "HIBP reports breach names only; no passwords, hashes, or stealer logs are requested or stored.",
                    "A breach match means the address appeared in that incident, not that the account is compromised today.",
                ],
            )
        )
    check["found"] = len(findings) > 0
    check["breaches"] = len(findings)
    return findings, check


def run(
    email: str,
    *,
    session: requests.Session | None = None,
    gravatar: bool = True,
    dns: bool = True,
    hibp_api_key: str | None = None,
    timeout: float = 10.0,
    redact: bool = True,
) -> RunResult:
    """Run the safe public-source email pivot."""
    address = validate_email(email)
    target = mask_email(address) if redact else address
    own_session = session is None
    session = session or requests.Session()
    findings: list[Finding] = []
    errors: list[dict[str, str]] = []
    checks: dict[str, Any] = {}
    meta: dict[str, Any] = {
        "redacted": redact,
        "public_sources_only": True,
        "excluded": ["breach credentials", "stealer logs", "login bypass", "unmask-by-signup"],
        "checks": checks,
    }
    try:
        if gravatar:
            try:
                more, check = _check_gravatar(address, session, timeout)
                findings.extend(more)
                checks["gravatar"] = check
            except requests.RequestException as error:
                message = str(error)
                if redact:
                    message = message.replace(address, target)
                errors.append({"source": "gravatar", "message": message})
                checks["gravatar"] = {"source": "gravatar", "error": message}
        else:
            checks["gravatar"] = {"source": "gravatar", "skipped": "disabled"}

        if dns:
            more, check = _check_dns(address)
            findings.extend(more)
            checks["dns"] = check
        else:
            checks["dns"] = {"source": "dns", "skipped": "disabled"}

        if hibp_api_key:
            try:
                more, check = _check_hibp(address, hibp_api_key, session, timeout)
                findings.extend(more)
                checks["hibp"] = check
            except requests.RequestException as error:
                message = str(error)
                if redact:
                    message = message.replace(address, target)
                errors.append({"source": "hibp", "message": message})
                checks["hibp"] = {"source": "hibp", "error": message}
        else:
            checks["hibp"] = {"source": "hibp", "skipped": "no_api_key"}
    finally:
        if own_session:
            session.close()

    for finding in findings:
        finding.target = target
    return RunResult(provider=PROVIDER, target=target, findings=findings, errors=errors, meta=meta)

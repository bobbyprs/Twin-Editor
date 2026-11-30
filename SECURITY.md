# Security Policy

## Supported versions

| Version            | Supported         |
| ------------------ | ----------------- |
| latest `0.x` minor | ✅ security fixes |
| older `0.x`        | ❌ upgrade        |

After 1.0, each major gets 18 months of security fixes.

## Reporting a vulnerability

**Please do not open a public issue.** Report privately through **GitHub → Security → "Report a vulnerability"** (private vulnerability reporting) on this repository.

Please include:

- affected package(s) and version(s);
- a proof of concept (an HTML payload, document JSON, a pasted clipboard fixture, …);
- the impact you observed (XSS, data exfiltration, DoS, …).

## Our process

| Step                         | Target                                                |
| ---------------------------- | ----------------------------------------------------- |
| Acknowledge the report       | 2 working days                                        |
| Triage & severity (CVSS)     | 5 working days                                        |
| Fix released (critical/high) | 14 days                                               |
| Public advisory + CVE        | at release, crediting you unless you prefer otherwise |

## Scope

In scope: XSS or HTML/CSS injection through paste, import, export, block serializers, embeds or AI output; sanitizer or URL-policy bypasses; prototype pollution; DoS through crafted documents; upload validation bypasses; collaboration payloads that corrupt or escalate.

Out of scope: vulnerabilities in your own server, auth, or provider configuration; issues that require a malicious plugin the host app chose to install (plugins are trusted code); self-XSS that requires pasting into the devtools console.

See [docs/08-security.md](docs/08-security.md) for the security architecture.

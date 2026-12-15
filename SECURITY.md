# Security policy

Finora stores sensitive financial data. Run a supported, updated release behind HTTPS and keep the database, receipt storage, environment files and recovery identity private.

## Reporting a vulnerability

Use [GitHub private vulnerability reporting](https://github.com/gadmin2151/Finora/security/advisories/new) if available. If it is unavailable, contact the [maintainer](https://github.com/gadmin2151) to arrange a private channel before sharing sensitive details. Do not put credentials, receipt URLs, personal receipts, database dumps or working exploits against a live deployment in a public issue.

Include the affected commit/version, prerequisites, impact, and a minimal reproduction using fictional data in an isolated installation. No response SLA or bug-bounty program is promised.

## Security boundaries

- Argon2 password hashing, opaque server-side sessions, CSRF protection and per-request organization membership checks.
- Separate organization administrator, restricted member and server-owner permissions. Hiding a button is not an authorization control.
- Login admission serialized across PostgreSQL workers; password changes and account deactivation invalidate sessions and reject stale in-flight password verification.
- Actual request-byte limits enforced before parsing, plus upload/image bounds and safe image decoding. Request bodies and credentials are not logged.
- Server receipt fetching accepts validated public HTTPS destinations and uses bounded, DNS-pinned network access. The Android receipt browser and application APIs have separate credentials and trust boundaries.
- Assistant actions use a constrained set of application operations. The server verifies the actor, organization and confirmation before applying reviewed changes. Treat provider output and receipt contents as untrusted.
- AI keys encrypted with `SECRET_KEY`; API/worker containers run without root. Backups are encrypted with age. This is not end-to-end encryption of the database.
- Dependency audits in CI for the Python requirement set and JavaScript lockfile; multi-platform images must pass startup and authenticated API checks before publication.

The [December review](docs/AUDIT-2026-12.md) and [September review](docs/AUDIT-2026-09.md) describe coverage and limitations. Passing tests or a dependency scanner is not proof that a system has no vulnerabilities.

## Operating the service

Use a unique password and valid HTTPS origin. Keep `COOKIE_SECURE=true` for public deployments. Do not expose PostgreSQL, Ollama or Docker's socket. Default Compose publishes the API only on loopback; use the provided TLS or Cloudflare overlay for public access.

Protect `.env`, `.secrets`, receipt files and backups. Losing or replacing `SECRET_KEY` prevents decryption of stored provider keys; losing the backup identity prevents recovery. Keep an offline copy of the recovery identity and test restoration into a separate installation. Never restore over a live database as a test.

Use immutable image digests for controlled updates. Apply host, container-runtime and dependency security updates. Re-run the audit on material changes to authentication, organization access, receipt fetching, AI tool capabilities, file handling or deployment scripts.

Use **Profile → Active sessions** to revoke access on a missing device. Change the account password if it may also have been exposed. Revocation cannot erase offline files or recall notifications already sent. Finora has no native MFA or passkey flow.

Restrict access to log archives, database dumps and administrator exports. An organization JSON export can include original receipt text and URLs, file references, chat details and historical entries. Review retention and access for old logs as well as proxy and external logging services. Updating Finora cannot remove earlier records from those systems.

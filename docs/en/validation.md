# Validation Record

[简体中文](../validation.md) | English · [Documentation](README.md)

A summary of verification and acceptance testing across project milestones. All browser tests run in isolated temporary Chromium profiles using fictional Cookies — personal browsers and real accounts are never accessed.

---

## Core Pipeline & Foundations (Stages 1–5)

- **Go gateway & audit**: Passed race detection (`go test -race`) and static checks covering profile routing, pause/revocation mid-request, disconnect grace windows, timeouts, Origin blocking, token auth, concurrent read deduplication, and audit record delivery (early versions persisted to SQLite, since removed)
- **Extension engine & unit tests**: Covered all five match modes, site permissions, linear-time regex, safe JSONPath parsing and script rejection, intact array nodes, valid empty values, decoding, key generation, and HTTPS / WSS enforcement
- **Real browser & Docker integration**:
  - Verified full flow from live `HttpOnly` Cookies → extension policies → WebSocket → HTTP API
  - Verified multi-profile isolation, silent empty results without site grants, `TAP_TOKEN` rotation, >30s MV3 keepalive, and browser restart recovery
  - Verified Docker non-root execution, read-only root filesystem, and healthchecks (the SQLite volume was removed along with server-side logs)
  - Confirmed zero Cookie values or plaintext credentials in audit DBs, and zero dynamic code execution or remote imports in production JS
- **Release packaging**: Cross-compiled macOS / Linux / Windows binaries and extension ZIP with verified checksums and third-party notices

## UI, Permissions & Usability Iterations (Stages 6–16)

- **Light UI & responsive layout (Stages 6–7)**: Verified fixed light theme under OS dark mode, sidebar expand/collapse, zero horizontal overflow at 390px, default browser aliases, shared pause controls, and auto-inferred allowed origins
- **Native permission prompt fix (Stage 8)**: Verified both native **Allow** and **Deny** flows on a clean production manifest with zero pre-granted origins
- **Key names, start script & diagnostics (Stages 9–11)**: Verified key-name snapshots in logs and history retention after deletion; verified `./start.sh` from external directories, port-conflict feedback, `--port` overrides, and full Cookie attributes
- **Policy-scoped writes & cold-start cleanliness (Stage 12)**: Verified live Cookie writes with explicit opt-in and denial for read-only, out-of-scope, paused, or unauthorized calls; confirmed zero runtime or manifest errors in Chrome developer mode during offline cold boots
- **Basic / Advanced tabs & masked previews (Stage 13)**: Verified tab state preservation, background value masking before UI delivery, and multi-policy aggregation vs. single-policy filtering
- **Unified icons, About page, bilingual UI & docs (Stages 14–16)**: Verified Lucide icon generation, About status accuracy, instant Chinese / English switching across tabs and popup, single version source, and automated bilingual doc checks

## Local MCP, Open-Source Release & Hardening (Stages 17–19)

### Stage 17 · Local MCP Package & Shared Relay (2026-12-03)
- Installed the real `.tgz` into a temp directory and verified stdio MCP handshake, tool discovery, and live `HttpOnly` Cookie reads/writes without exposing any key override parameter
- Verified fake relays with invalid proofs are rejected, and a relay holding a low-privilege key cannot forge writes for another key
- Verified multi-host relay sharing, starter exit without dropping other hosts, automatic crash recovery, idle auto-shutdown, `700`/`600` POSIX permissions, and zero secret persistence
- Cross-compiled six platform MCP binaries and included the tarball in checksums

### Stage 18 · Open-Source Licensing, Dependencies & CI (2026-12-04)
- Updated Go and frontend dependencies to official stable releases with zero reported vulnerabilities
- Finalized MIT licensing and attribution across all distribution packages; passed full unit, HTTP/MCP browser, start-script, and Docker tests
- Set up GitHub Actions CI covering tests, audits, full integration, three-platform (Linux / macOS / Windows) MCP smoke tests, and tagged draft Releases

### Stage 19 · Release Review Fixes (2026-12-11)
- Standardized Go baseline to 1.27.5 with zero vulnerabilities and clean module verification
- Fixed live policy-scoped reads/writes under broad browser grants (e.g. `*://*/*`) while preserving domain-specific policy allowlists, HTTP vs. Secure Cookie isolation, and exact-host Domain Cookie protection
- Fixed potential zombie relay child processes under concurrent MCP cold starts, adding 12-client concurrent launch and crash-recovery smoke tests
- Rebuilt all server/MCP binaries, extension ZIP, third-party notices, and SHA-256 checksums

---

## Verification Scope Notes

- Local end-to-end browser tests run in isolated Chromium profiles on macOS without touching daily Chrome / Edge profiles
- Native Linux / Windows MCP installation and lifecycle checks run in GitHub Actions; refer to the corresponding workflow runs for results
- Chrome Web Store submission is not performed automatically during local verification

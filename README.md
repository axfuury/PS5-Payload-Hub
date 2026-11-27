# PS5 Payload Hub

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org)
[![Convex](https://img.shields.io/badge/Convex-Realtime-EE342F?style=flat-square)](https://convex.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)](LICENSE)

**Discover, verify, and send PS5 payloads, game patches, and homebrew tools straight from GitHub releases — with real trust signals and zero guesswork.**

---

## Why PS5 Payload Hub?

Finding reliable jailbreak payloads (`.elf`), game patches, and utilities on GitHub is fragmented across scattered forks, outdated forum links, and unverified binaries. **PS5 Payload Hub** indexes GitHub repositories and `payloads.json` manifests into a single searchable catalog with release freshness, SHA-256 checksums, community voting without login, and a local LAN bridge that streams verified binaries directly to `elfldr` on your PlayStation 5.

---

## Architecture

```mermaid
flowchart LR
    GH["GitHub Repos & Releases"] -->|Cron Sync + ETag| HUB["Cloud Hub (Next.js + Convex)"]
    MN["payloads.json Manifests"] -->|Canonical Slug Dedup| HUB
    HUB -->|GET /api/payloads.json| PM["itsPLK/ps5-payload-manager"]
    HUB -->|Download URL + SHA-256| BR["Local Bridge (127.0.0.1:47921)"]
    BR -->|Fetch Release + Verify SHA-256| BR
    BR -->|TCP Stream :9021| PS5["PS5 Console (elfldr)"]
```

- **Cloud Hub (`src/` + `convex/`):** Indexes repositories, tracks releases and assets, computes `Recomendado` scores, and serves a live catalog + `/api/payloads.json` feed.
- **Local Bridge (`packages/bridge`):** Zero-dependency Node.js agent bound strictly to `127.0.0.1:47921`. Downloads release binaries from official GitHub hosts, verifies SHA-256 **before** opening a socket, and streams `.elf` payloads to `<PS5_LAN_IP>:9021`.

---

## Features

| Capability | Description |
| :--- | :--- |
| **`Recomendado` Trust Score** | Weighted ranking combining GitHub stars, community vote ratio, recent release activity, open-source status, and SHA-256 availability. |
| **Anonymous Anti-Flood Voting** | Upvote/downvote without creating an account using a server-salted `voterHash`, `(repoId, voterHash)` uniqueness, and Convex rate limiting. |
| **Pre-Flight SHA-256 Verification** | Local bridge validates the downloaded asset against the expected SHA-256 digest before touching your PS5 (`HTTP 422` on mismatch). |
| **Release Update Alerts** | Watchlist tracking and release history per repository so you know immediately when a maintainer ships a new `.elf` or firmware fix. |
| **Bidirectional `payloads.json` Feed** | Consumes community manifests (e.g. `itsPLK/ps5-payloads-mirror`) and exports `/api/payloads.json` compatible with `itsPLK/ps5-payload-manager`. |
| **Local `elfldr :9021` Bridge** | Sends payloads over private LAN (`192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`, `.local`) with a Readiness Gate verifying host reachability first. |

---

## Quickstart

### 1. Prerequisites

- **Node.js** `>= 22` (tested on `v24.x`)
- A **Convex** deployment (`npx convex dev`)

### 2. Web Hub Setup

```bash
git clone https://github.com/axfuury/PS5-Payload-Hub.git
cd PS5-Payload-Hub
npm install
```

Configure Convex environment variables on your deployment:

```bash
npx convex env set GITHUB_TOKEN "ghp_your_personal_access_token"
npx convex env set VOTER_HASH_SALT "replace_with_a_long_random_secret_salt"
```

Start Convex and the Next.js development server:

```bash
npx convex dev
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 3. Running the Local Bridge (`@ps5-payload-hub/bridge`)

The local bridge runs on your machine (on the same LAN as your PS5) so the web UI can safely verify checksums and stream `.elf` binaries to `elfldr` on port `9021`:

```bash
cd packages/bridge
npm run build
node dist/cli.js
```

Optional environment variables for the bridge:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `BRIDGE_PORT` | `47921` | Local HTTP port bound strictly on `127.0.0.1` |
| `HUB_ORIGIN` | `—` | Custom web origin allowed in CORS alongside `localhost` and `*.vercel.app` |

Endpoints exposed by the bridge:
- `GET /health` — Bridge status and active port
- `POST /test-ps5` — TCP reachability & latency check (`{ host, port? }`)
- `POST /send-payload` — GitHub release download, SHA-256 check, and TCP transfer to `elfldr`

---

## Security Notice

- **Origin Transparency:** Every indexed payload links directly to its upstream GitHub repository, release tag, release notes, and asset URL.
- **Strict Network Boundaries:** The local bridge listens only on `127.0.0.1`, downloads exclusively from `github.com`, `objects.githubusercontent.com`, and `release-assets.githubusercontent.com` over HTTPS (max `100 MB`), and refuses to transmit to non-LAN/public IP addresses.
- **SHA-256 Integrity:** When an expected SHA-256 digest is present, the bridge runs a timing-safe verification and aborts with `422` if a single byte differs — nothing is sent to the console.
- **Privacy by Design:** No console MAC addresses, raw hardware IDs, or plaintext PS5 IP addresses are logged or stored on the backend. Anonymous voting uses a one-way salted `SHA-256` `voterHash`.

---

## Contributing

Contributions, repository suggestions, and manifest improvements are welcome!

1. Fork the repository and create a feature branch (`git checkout -b feat/my-improvement`).
2. Keep tests green (`npm test`) and TypeScript strict (`npm run typecheck`).
3. Open a Pull Request describing the problem solved and verification steps.

---

<p align="center">
  Built for the PS5 homebrew community · MIT License
</p>

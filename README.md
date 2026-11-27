# PS5 Payload Hub

[![PS5 Homebrew](https://img.shields.io/badge/Platform-PlayStation%205-0070D1?style=flat-square&logo=playstation&logoColor=white)](#)
[![Integrity](https://img.shields.io/badge/Checksum-SHA--256%20Verified-22C55E?style=flat-square)](#safety--privacy)
[![Feed](https://img.shields.io/badge/Feed-Payload%20Manager%20Compatible-18181B?style=flat-square)](#option-2--connect-inside-ps5-payload-manager)
[![License: MIT](https://img.shields.io/badge/License-MIT-71717A?style=flat-square)](LICENSE)

**Discover, verify, and send PS5 payloads, game patches, and homebrew tools in one place — with community ratings, automatic release tracking, and one-click LAN transfer to your console.**

---

## What is PS5 Payload Hub?

Finding reliable PS5 payloads (`.elf`), 60 FPS game patches, and homebrew utilities usually means digging through scattered forum threads, outdated links, and dozens of separate repositories.

**PS5 Payload Hub** brings them together into one clean, searchable catalog built for everyday PS5 homebrew users:

- **Discover Hidden Gems:** Aggregates both well-known essentials and lesser-known community projects in one place.
- **Recommended & Community Rated:** Highlights reliable releases based on project popularity, community thumbs-up/down votes, recent updates, and verified checksums — **no account or login required to vote**.
- **Always Up to Date:** Tracks new releases automatically and lets you bookmark your favorite payloads so you can see immediately when a new version drops.
- **Firmware Filtering:** Filter payloads by compatible PS5 firmware (`3.xx`, `4.03`, `4.50`, `4.51`, `5.xx`, or universal tools).
- **Verified Before Launch:** Every entry links directly to its original author and displays SHA-256 checksums whenever provided.

---

## What You Can Find Here

| Category | Examples |
| :--- | :--- |
| **Loaders** | Core ELF loaders and jailbreak daemons listening on port `9021` |
| **Game Patches** | Frame-rate unlocks, cheats, and game enhancement patches |
| **Servers** | FTP, Telnet/Shell, HTTP web servers, and kernel log viewers |
| **Tools & Utilities** | Save backups, game dump toolkits, DNS helpers, and system tweaks |
| **Homebrew** | Managers, launchers, and native PS5 homebrew apps |

---

## How to Use

### Option 1 — Browse & Download (PC or Phone)

1. Open **PS5 Payload Hub** and search by name, author, or category.
2. Select your PS5 firmware filter if needed.
3. Click any payload card to inspect the latest version, release notes, and **SHA-256 checksum**.
4. Click **Download Payload** (`Baixar Payload`) to save the official release file.

### Option 2 — Connect Inside PS5 Payload Manager

Already using `itsPLK/ps5-payload-manager` directly on your console?

1. Click **Feed JSON** in the top bar of PS5 Payload Hub to copy the live catalog feed URL.
2. Add that URL as a **Custom Repository** inside PS5 Payload Manager.
3. Browse and install payloads tracked by the Hub straight from your PS5.

### Option 3 — Send Directly to Your PS5 (One-Click LAN Transfer)

Want to send `.elf` payloads straight from the Hub to your console over Wi-Fi or Ethernet?

1. **On your PS5:** Make sure your jailbreak and ELF loader (`elfldr`) are active on port `9021`.
2. **On your PC (same home network):** Download this repository (or use a release build) and start the local bridge tool:
   ```bash
   node packages/bridge/dist/cli.js
   ```
   *(If running from source for the first time, run `npm install` and `npm --prefix packages/bridge run build` once.)*
3. **In the Web Hub:** Click **Configure PS5** (`Configurar PS5`), enter your PS5's local IP address (e.g. `192.168.1.50`), and click **Test Connection**.
4. Open any payload and click **Send to PS5** (`Enviar para PS5`) — the bridge downloads the official release, verifies its SHA-256 checksum automatically, and streams it directly to your console.

---

## Safety & Privacy

- **Official Sources Only:** Every payload links back to its original author and official release file.
- **Automatic Checksum Protection:** When sending payloads through the local bridge, the file's SHA-256 checksum is verified before anything is transferred to your PS5. If a single byte doesn't match, the transfer is blocked immediately.
- **Stays on Your Home Network:** Your PS5's local IP address is saved only in your own browser and never leaves your local network.
- **Zero Console Tracking:** No MAC addresses, console hardware IDs, accounts, or personal information are ever collected or stored.

---

## Suggest a Missing Payload or Contribute

Know a great PS5 repository that isn't listed yet?

- Use the **Suggest Repository** (`Sugerir Repositório`) button right inside the Hub to submit any public GitHub repository URL, or
- Open an **Issue** or **Pull Request** here on GitHub to suggest curated sources, improvements, or bug fixes.

If you find this project useful, consider leaving a **Star** on GitHub so more people in the PS5 homebrew community can discover it!

---

<p align="center">
  Built for the PS5 homebrew community · <a href="LICENSE">MIT License</a>
</p>

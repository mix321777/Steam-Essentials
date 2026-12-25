# Steam Essentials

![Version](https://img.shields.io/badge/version-1.0.0-blue)
![Platform](https://img.shields.io/badge/platform-Steam%20Desktop%20(Windows)-1b2838)
![License](https://img.shields.io/badge/license-MIT-green)

An all-in-one extension for the **Steam desktop client** (via [Extendium](https://github.com/BossSloth/Extendium)) that adds GG.deals price comparison, 41-region Steam price tables, live player counts, prominent DRM/launcher warnings, Review Explorer & summaries, advanced Steam Search filters, wishlist previews & roulette, and desktop library tools — with **automatic updates** built into Windows Helper.

> **Disclaimer:** Steam Essentials is an independent open-source project and is **not affiliated with, endorsed by, or sponsored by Valve Corporation, Steam, or GG.deals**.

---

## Preview

**Game page — Live player count, DRM & launcher warnings, and GG.deals Deal Card**
![Game page with live player count, DRM warnings, and GG.deals deal card](screenshots/01-game-page.png)

**Steam Regional Prices — Compare 41 regions in one click (no API key needed)**
![Steam regional prices comparison popover](screenshots/02-regional-prices.png)

**Review Explorer & Author Playtime Stats**
![Review Explorer summary and author playtime details](screenshots/03-review-explorer.png)

**Enhanced Steam Search — Dual price slider, Hide demos, Release & review filters, Review %, Key prices**
![Enhanced Steam Store search](screenshots/04-store-search.png)

**Settings & Custom Style Editor — 9 tabs, 5 themes + full Customizer, 13 languages**
![Steam Essentials Settings and Custom style editor](screenshots/05-settings-themes.png)

---

## Features

- **GG.deals Price Comparison & Deal Card** — official stores, keyshops, promo codes, GG.deals rating, historical lows, top 20 offers, checkout fee breakdown, Copy deal, storefront & cart key prices, and automatic Steam region detection.
- **Steam Regional Prices (41 regions)** — instant converted & local price table on game pages and wishlists (no API key required).
- **Store Page Enhancements** — live in-game player count next to the title, prominent DRM / 3rd-party launcher & anti-cheat banner, auto-skip Steam age gate, and `-XX%` discount badges replacing Steam's green tag icon.
- **Enhanced Steam Search** — two-handle price slider with configurable step, **Hide demos**, positive review `%` badges, and **Release & reviews** filters & sorting.
- **Review Explorer & Summaries** — accent-insensitive review search, author playtime stats (`After review`, `Last 14 days`, `Last played`), and summaries in 13 languages (free local summary or Puter / OpenRouter / Gemini / Groq / DeepSeek / Mistral / Cerebras / AnyModel).
- **Wishlist & Desktop Library** — Wishlist Preview modal (trailers, screenshots, requirements, languages, reviews, best price), price sorting, **Game & Wishlist Roulette** wheel, and download size next to **Update**.
- **Themes & Localization** — 5 built-in themes + full Custom style editor (only styles Steam Essentials UI, leaving original Steam untouched) and 13 interface languages.
- **Automatic Extension Updates** — **Steam Essentials Windows Helper** automatically checks GitHub Releases when Steam launches and updates the extension in `%LocalAppData%\SteamEssentials\extension` (can be toggled off anytime).

---

## Installation in Steam

**Requirements:** Windows, Steam desktop client, [Extendium](https://github.com/BossSloth/Extendium), and Google Chrome.

1. **Install Extendium** — follow the [Extendium guide](https://github.com/BossSloth/Extendium#manual-extension-installation).
2. **Install Windows Helper & Extension (required)** — download `Steam-Essentials-Windows-Helper.zip` from the [latest release](https://github.com/mix321777/Steam-Essentials/releases/latest), extract it, and run in PowerShell:
   ```powershell
   .\Install-Steam-Helper.ps1
   ```
   This installs the helper in Steam auto-start and places the extension in `%LocalAppData%\SteamEssentials\extension` so future releases update automatically.
3. **Load in Steam** — open Extendium → **Manage extensions → Advanced extension management**, enable **Developer mode**, click **Load unpacked**, select `%LocalAppData%\SteamEssentials\extension`, and **restart Steam**.
4. **Pair & Connect** — double-click **Steam Essentials Windows Helper.exe**, click **Copy code**, and paste it in **Settings → Windows Helper**. Then paste your free [GG.deals API key](https://gg.deals/api/) in **Settings → Prices & GG.deals**.

> **SmartScreen note:** The helper `.exe` is unsigned, so Windows may show a warning on first launch. Full C# source code and build instructions are in [`windows-helper/`](windows-helper/).

---

## Privacy & Permissions

- **Zero telemetry, analytics, or tracking.**
- All settings, API keys, pairing code, and custom themes are stored locally in `chrome.storage.local`.
- **Windows Helper** listens strictly on `127.0.0.1:47183`, never receives your GG.deals API key, and only updates browser extension files (executables inside update archives are rejected).
- Full details in [PRIVACY.md](PRIVACY.md).

## Credits & License

- Prices: [GG.deals API](https://gg.deals/api/prices/) · Exchange rates: [Frankfurter](https://frankfurter.dev/) · Flags: [Flagpedia](https://flagpedia.net/) · HLS video: [hls.js](https://github.com/video-dev/hls.js/) · Roulette click: [Mechanical tack](https://commons.wikimedia.org/wiki/File:Mechanical_tack.ogg) (Public Domain).
- Released under the [MIT License](LICENSE).

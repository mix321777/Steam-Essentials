# Privacy Policy — Steam Essentials

**Last updated:** 2026

Steam Essentials is built with privacy in mind. The extension does **not** collect, sell, share, or transmit personal data, browsing history, or analytics to the developers or any advertising/tracking service.

## 1. Local Data Storage
All settings, preferences, custom theme presets, API keys/tokens (GG.deals, optional AI review summary providers, Windows Helper pairing code), and short-lived price/review caches are stored locally on your device using Chromium's `chrome.storage.local` API.

You can delete all stored settings, keys, and cached data at any time via **Settings → General → Reset all settings**, or by uninstalling the extension.

## 2. Network Requests
Steam Essentials communicates directly from your Steam client only with the external services required for the features you enable:

- **Steam (`store.steampowered.com`, `api.steampowered.com`)** — fetches regional store prices, live player counts, game metadata/trailers/screenshots for wishlist previews, search discovery metadata, and public Steam reviews.
- **GG.deals (`api.gg.deals`, `gg.deals`)** — retrieves game price comparisons, historical lows, and offer details using your personal GG.deals API key.
- **Local Windows Helper (`http://127.0.0.1:47183/*`)** — runs strictly on your own machine (`localhost`) using your local pairing code to load public GG.deals offer details inside Steam. The helper never receives your GG.deals API key.
- **Frankfurter (`api.frankfurter.dev`)** — fetches public daily currency exchange rates to convert Steam regional prices.
- **Optional AI Review Summary Providers** (`api.puter.com`, `openrouter.ai`, `generativelanguage.googleapis.com`, `api.groq.com`, `anymodel.org`, `api.deepseek.com`, `api.mistral.ai`, `api.cerebras.ai`) — contacted **only** when you explicitly select that provider and enter your own API key/token. Only excerpts of public Steam user reviews are sent to generate the summary. When set to **Local summary**, no review text leaves your device.

## 3. Permissions Justification
- `storage` — saves your preferences, API keys, pairing code, custom themes, and local caches.
- Host permissions (`manifest.json`) — strictly limited to Steam domains, GG.deals, Frankfurter, `http://127.0.0.1:47183/*` for the local Windows Helper, and supported AI summary API endpoints.

## 4. Third-Party Services
Requests sent to third-party services (Steam, GG.deals, Frankfurter, or any AI provider you configure) are governed by those services' respective privacy policies. Steam Essentials is not affiliated with Valve Corporation, Steam, or GG.deals.

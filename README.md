# Cultural Studies Reference (PWA)

Personal reference work on Cultural Studies and American Studies. Static app: HTML, CSS, vanilla JS (ES modules). No framework, no backend, no tracking, no external scripts.

**This repository is private and personal. Do not publish it.**

## Run locally

```bash
python3 -m http.server 8080
```

Open http://localhost:8080. Service workers need `localhost` or HTTPS.

## Test

With the server running (needs Playwright):

```bash
SHOTS=/tmp node tests/smoke.mjs
```

Covers: topic list, search, glossary sheet, `[Source open]`, recent list, progress flag, theme toggle, portrait/landscape timeline, debate variant B, manifest, offline start.

## Content

All content lives in `/content/*.json` (`topics.json`, `debates.json`, `eras.json`). `/content/_example.json` is the template. Rules: summaries in your own words, quotations under 15 words and marked, every item carries a source, unverifiable points are marked `[open]`. Full-text books go in `/content/sources/`.

After changing code or content, bump `CACHE` in `sw.js` so installed copies refresh.

`/content/sources/Cultural Studies PDF.pdf` is a condensed summary, not the book. It is kept only as a guide to which topics and chapters to cover, never as a cited source.

## Private deployment

GitHub Pages is not available for private repos on the free plan. Connect the private repo to Netlify or Vercel and set access to owner-only (Netlify: password/identity protection; Vercel: Deployment Protection). Do not make the site public. No API keys or secrets belong in this repo.

## Install on iPhone

1. Open the deployed (HTTPS, protected) URL in **Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open it from the home screen. It runs standalone and works offline after the first visit.

## Settings and flags (stored in localStorage)

`theme` (system/light/dark), `show_progress` (default off), `debate_display` (`dropdown` = variant A, `page` = variant B), `timeline_button` (`jump` or `sheet`).

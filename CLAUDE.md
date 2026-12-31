# AdShrink: rules for Claude Code

Cross-browser (Chromium + Firefox) Manifest V3 extension. Read README.md and ROADMAP.md first.

- Keep it dependency-free plain JS. No build step, no bundler, no remote code (store policies reject it).
- Site logic only goes in `src/adapters/<site>.js`. The engine (`src/content.js`) stays site-agnostic.
- Selectors break when sites update. Every adapter lists several fallback selectors and fails quietly.
- Always restore the viewer's own mute, volume and playback speed after an ad.
- No analytics, no network calls, no collecting browsing data. Only the `storage` permission plus host matches.
- After each change: `python test/e2e.py` must pass. Add a mock page and e2e checks for every new adapter.
- Commit after each working step. Bump `version` in manifest.json for anything user-facing.
- Never publish to a store or push a release tag without the owner's go-ahead.

# AdShrink2: rules for Claude Code

Cross-browser (Chromium + Firefox) Manifest V3 extension. Read README.md and ROADMAP.md first.

- Keep it dependency-free plain JS. No build step, no bundler, no remote code (store policies reject it).
- Site logic only goes in `src/adapters/<site>.js`. The engines (`src/content.js`, `src/continue.js`) stay site-agnostic.
- Selectors break when sites update. Every adapter lists several fallback selectors and fails quietly.
- Always restore the viewer's own mute, volume and playback speed after an ad.
- No analytics, no collecting browsing data, no calls to our own or third-party servers. The only extra traffic is the site's own embedded player. Only the `storage` permission plus host matches.
- After each change: `python test/e2e.py` and `python test/e2e2.py` must pass, and e2e2's measured numbers must not get worse. Log milestones with times in PROGRESS.md.
- Commit after each working step. Bump `version` in manifest.json for anything user-facing.
- Never publish to a store or push a release tag without the owner's go-ahead.

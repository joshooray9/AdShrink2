# AdShrink

Instead of an ad taking over your screen, AdShrink shrinks it into a corner of the player, mutes it (or plays calm music instead), and clicks **Skip** for you as soon as the site allows.

**Status:** v0.1, works on YouTube (desktop web, mobile web, embedded players).

## Install (developer mode, takes 1 minute)

**Opera / Opera GX**
1. Unzip this folder somewhere permanent (for example `Documents\adshrink`).
2. Go to `opera://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `adshrink` folder (the one with `manifest.json`).
4. Pin AdShrink from the extensions (cube) icon, then play a YouTube video.

**Chrome / Edge / Brave:** same steps at `chrome://extensions`, `edge://extensions` or `brave://extensions`.

**Firefox:** go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and pick `manifest.json`. A permanent Firefox install needs a signed build from addons.mozilla.org.

## Settings (click the toolbar icon)
- Shrink ad into the corner (small or medium, any corner)
- Mute the ad
- Play calm music instead (generated in the browser, no audio files)
- Click "Skip" automatically
- Fast-forward ads that can't be skipped yet (off by default)

## How it works
- `src/content.js`: the engine. It checks the player 4 times a second. When an ad starts, it remembers your mute and speed settings, shrinks the video with CSS, mutes it, and clicks Skip when the button appears. When the ad ends, it puts everything back.
- `src/adapters/`: one file per site. Each adapter answers: where's the player, is an ad playing, where's the video, where's the Skip button. To add a site, add an adapter and its URL to `manifest.json`.
- No background script, no network requests, no tracking. Settings live in the browser's own storage.

## Test
```
pip install playwright && playwright install chromium
python test/e2e.py
```
This loads the real extension in Chromium against a mock YouTube player and checks shrink, mute, auto-skip and restore.

## Package for stores
`scripts/package.sh` builds `dist/adshrink-<version>.zip` for the Chrome Web Store, Opera Add-ons, Edge Add-ons and Firefox Add-ons.

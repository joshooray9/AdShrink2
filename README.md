# AdShrink2

**Your video keeps playing during ads.** The ad shrinks into a corner, muted, while your video carries on from exactly where you were. When the ad ends, the real player picks up from the same spot with a quick crossfade, so you never see or hear the switch.

Everything from AdShrink still works: shrink, mute (or calm music), and auto-skip as soon as YouTube allows it.

**Status:** v0.2, YouTube on the web. Measured on the test player: your video is back 0.02s after a mid-roll ad starts, and the handoff afterwards jumps less than 0.03s with no silence. See PROGRESS.md.

## How "Keep watching" works
1. On a watch page, AdShrink2 loads YouTube's own embedded player for the same video, hidden and paused.
2. Every 20 seconds it quietly buffers that hidden player near where you are (Instant start), so it can start instantly.
3. When an ad starts, the ad shrinks and mutes, and the hidden player starts playing from your spot, with sound, filling the screen.
4. When the ad ends, the real player is moved (muted, underneath) to the exact second the hidden player reached. Once it's playing in sync, the sound crossfades and the hidden player fades out.
5. If a video can't be embedded, it falls back to shrink, mute and skip.

## Install (developer mode, takes 1 minute)

**Opera / Opera GX**
1. Unzip this folder somewhere permanent (for example `Documents\adshrink`).
2. Go to `opera://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `adshrink2` folder (the one with `manifest.json`).
4. Pin AdShrink2 from the extensions (cube) icon, then play a YouTube video.

**Chrome / Edge / Brave:** same steps at `chrome://extensions`, `edge://extensions` or `brave://extensions`.

**Firefox:** go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and pick `manifest.json`. A permanent Firefox install needs a signed build from addons.mozilla.org.

## Settings (click the toolbar icon)
- Keep watching during ads (on by default)
- Instant start: keeps a few seconds buffered in the background (uses a little more data)
- Second player: YouTube (smoothest) or Privacy (youtube-nocookie, nothing added to watch history)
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
python test/e2e.py     # shrink, mute, auto-skip, restore
python test/e2e2.py    # Keep watching: measures cover delay, resume accuracy, handoff jump, silence
```
Both load the real extension in Chromium against a mock YouTube. `ADSHRINK_LATENCY=0.8 python test/e2e2.py` simulates a slow network.

## Package for stores
`scripts/package.sh` builds `dist/adshrink-<version>.zip` for the Chrome Web Store, Opera Add-ons, Edge Add-ons and Firefox Add-ons.

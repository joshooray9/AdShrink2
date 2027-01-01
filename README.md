# AdShrink2

**Your YouTube video keeps playing during ads.** The ad still plays, but tiny and muted in the corner, so it counts for the creator. Meanwhile your video carries on, with sound, from exactly where you were. When the ad ends, the real player takes over from the same spot. You never click anything.

**Status:** v0.7.0, YouTube on the web. Measured on real YouTube (Dec 31, 2026):
- The video was covered **24–42 ms** after a mid-roll ad started, on 3 of 3 ad breaks (one of the ads ran 14 minutes).
- The handoff back was **0.014 s** off (v0.4.3).

See PROGRESS.md for the full log.

## How it works
1. On a watch page, AdShrink2 keeps a hidden, silent copy of the page (the "twin") inside the player.
2. It reads YouTube's own list of when ad breaks happen. Before each break, the twin quietly plays through that break, muted and at 16× speed. YouTube allows ads to be sped up, though not skipped. The break is then out of the twin's way before you ever reach it.
3. When an ad starts on your player, the ad shrinks to the corner and mutes. The twin shows your video from your exact spot, with sound.
4. When the ad ends, the real player (hidden and muted) lines up with the twin by briefly playing a little slower or faster. Then the sound crossfades over.
5. **Opening another video:** when you hover a video's link (or press it), its twin starts loading right away. The new video's start-of-video ad is then covered almost at once (28 ms in the test, versus about 0.6 s without hovering).
6. **If the twin gets stuck in its own ad** (YouTube often gives it one when a video opens, and a long one can only be played about 10x faster), AdShrink2 loads one or two more copies right away and uses whichever is ready first. YouTube doesn't give every copy an ad.
7. If the twin can't help (no twin, a live stream it can't follow), it falls back to shrink + mute.

The ad you see is never skipped, sped up or blocked. It just plays small and muted. You can still click its **Skip** button yourself.

## Install / update in Opera GX (1 minute)
1. On GitHub, click **Code → Download ZIP**. Unzip it somewhere permanent, for example `Documents\AdShrink2`.
2. Go to `opera://extensions` and turn on **Developer mode** (top right).
3. **Remove the old AdShrink extension** (and any older AdShrink2 copy) so only AdShrink2 v0.7.0 runs. The old one fights AdShrink2; if it's still on, AdShrink2 shows a red warning on the video.
4. Click **Load unpacked** and pick the folder that has `manifest.json` in it.
5. To update later, replace the folder's files with the new ZIP, then click the **reload** arrow on AdShrink2's card. After that, reload any YouTube tab that's open.

**Chrome / Edge / Brave:** same steps at `chrome://extensions`, `edge://extensions` or `brave://extensions`.
**Firefox:** `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → pick `manifest.json`.

## Settings (toolbar icon)
- Keep watching during ads (on)
- Instant start: get the twin ready in the background (on)
- Show smoothness numbers: a short note after each ad says how fast the video was covered and how far off the handoff was (on; turn off once you trust it)
- Shrink size and corner
- Try YouTube's Skip button too (harmless; YouTube ignores clicks from extensions)

## Code
- `src/content.js`: the engine (site-agnostic).
- `src/continue.js`: the twin and the handoff.
- `src/page-bridge.js`: reads the ad break times from YouTube's player data.
- `src/adapters/youtube.js`: every YouTube-specific selector, with fallbacks.
- No background script. No analytics. No requests to any server of ours. Only the `storage` permission.

## Test
```
pip install playwright && playwright install chromium
python test/e2e.py     # shrink, mute, restore (v1 behavior)
python test/e2e2.py    # keep watching: cover delay, resume spot, handoff jump, silence, layout (8 scenarios)
```

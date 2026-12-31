# Testing AdShrink2 on real YouTube

The cloud test player can't show real YouTube ads (YouTube blocks cloud browsers), so this
part needs you. It takes about 10 minutes.

## Install
1. github.com/joshooray9/AdShrink2 → green **Code** button → **Download ZIP** → Extract All.
2. Opera GX: `opera://extensions` → turn off the old **AdShrink** (two at once will fight) →
   Developer mode on → **Load unpacked** → pick the folder that has `manifest.json`.
3. Pin AdShrink2. In its popup, leave **Keep watching**, **Instant start** and
   **Show smoothness numbers** on.

## What to try (and what "good" looks like)
| Try | Good result |
|---|---|
| A long video (20+ min) and wait for a mid-roll ad | Ad shrinks to the corner, muted; your video keeps playing with sound, same size and place. When the ad ends, nothing visible happens. A label shows e.g. "covered in 0.05s · handoff off by 0.02s". |
| Open a video that starts with an ad (pre-roll) | Your video starts playing behind the shrunk ad within about a second. |
| Pause (space or click) during the ad | Your video pauses; when the ad finishes it stays paused at the same spot. |
| Change the volume during the ad | Your video's volume follows. |
| Watch at 1.5x | Stays 1.5x through the ad. |
| Theater mode and fullscreen during an ad | The second player stays exactly over the video. |
| Click a different video while an ad plays | The new video starts normally (not at the old one's time). |

## Tell me
- Screenshot of anything that looks wrong, plus the smoothness label numbers after a few ads.
- If an ad plays full screen with sound, or your video never appears, say which video it was.

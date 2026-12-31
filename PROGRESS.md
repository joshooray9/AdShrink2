# AdShrink2 build log

All times Pacific. Numbers come from `python test/e2e2.py` against the mock YouTube
(watch page + embedded player with YouTube's postMessage API, 0.25s simulated network delay).

| Time | Milestone |
|---|---|
| 2026-12-31 03:21 | Started. Copied AdShrink 0.1.1 as the base. |
| 03:22 | Probed real YouTube from the cloud: embed iframes load inside youtube.com pages (no security-policy block), but playback is bot-blocked here, so tuning happens on the mock. |
| 03:26 | Design: a second player (YouTube's own embed of the same video, same origin) shows your video during the ad; the real player is moved to the embed's exact spot when the ad ends, then the two crossfade. |
| 03:28 | First working build. Mid-roll: video back in ~0.5s, handoff jump 0.03s, no silence. |
| 03:31 | Fixed: a pre-roll ad could be heard for up to 0.25s. Now reacts the instant the player's class changes (MutationObserver). |
| 03:33 | Added priming: the hidden second player is kept buffered near your spot, so the cover starts instantly. |
| 03:36 | Fixed: a primed (stale) frame could flash before the seek finished; now shows only once playing at the right spot. Tracks your spot every 50ms. |
| 03:40 | **Mid-roll: your video keeps playing within 0.02s of the ad starting, resumes within 0.001s of where you were, handoff jump 0.01s, 0ms of silence.** Pre-roll: ~0.9s to cover. Non-embeddable videos fall back to shrink+mute+skip. |

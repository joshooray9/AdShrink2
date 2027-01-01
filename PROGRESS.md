# AdShrink2 build log

All times Pacific. Numbers come from `python test/e2e2.py` against the mock YouTube
(watch page + embedded player with YouTube's postMessage API, 0.25s simulated network delay
per video request unless noted). Real-YouTube numbers still need a test on your PC.

| Time | Milestone |
|---|---|
| 2026-12-31 03:21 | Started. Copied AdShrink 0.1.1 as the base. |
| 03:22 | Probed real YouTube from the cloud: embedded players load inside youtube.com pages (no security-policy block), but playback is bot-blocked here, so tuning happens on the mock. |
| 03:24 | Design picked: a second player (YouTube's own embed of the same video, same origin as the page) shows your video during the ad; when the ad ends the real player is moved to the embed's exact spot, then they crossfade. |
| 03:28 | First working build. Mid-roll: video back in ~0.5s, handoff jump 0.03s, no silence. |
| 03:30 | Fixed: a pre-roll ad could be heard for up to 0.25s. Now reacts the instant the player's class changes. |
| 03:31 | Added priming: the hidden second player is kept buffered near your spot, so it starts instantly. |
| 03:33 | Fixed: a stale frame could flash before the seek finished. Now shows only once playing at the right spot. Tracks your spot every 50ms. |
| 03:34 | **Mid-roll: your video keeps going 0.02s after the ad starts, within 0.005s of where you were; handoff jump 0.01–0.03s; 0ms of silence.** |
| 03:35 | Pre-roll sped up from 0.9s to 0.1s (starts at page load and primes at the start of the video). |
| 03:36 | Embed showing its own ad: priming now plays the embed briefly (hidden, muted), so its ad gets skipped in the background before you need it. Cover time 3.2s → 0.07s. |
| 03:36 | Compared second players: YouTube embed (same origin) vs privacy embed (youtube-nocookie). Both work; YouTube embed's handoff is tighter (0.01s vs 0.05s) and autoplays with sound more reliably, so it's the default. A hidden second tab was ruled out: it can't be shown inside the page and needs extra permissions. |
| 03:37 | Slow network (0.8s per request): mid-roll unchanged (0.03s cover, 0.01s handoff). Pre-roll on a cold page slows to ~2s. |
| 03:38 | Popup: Keep watching, Instant start, and Second player settings. |
| 03:44 | Matches your playback speed (1.5x stays 1.5x through the ad), mirrors volume changes and pausing during the ad, handles live streams (plays at the live edge), skips covering ads after the video has ended. Clicks on your video go to it, never through to the ad. All 7 scenarios pass. |
| 03:46 | Found by recording a demo: the second player filled the whole player while YouTube's video sits letterboxed inside it, so the picture jumped in size at the start and ghosted during the crossfade. Now it copies YouTube's own layout for the video (also follows theater/fullscreen), so it sits exactly on top: 0px off. Demo frames: docs/demo-frames.png, recording: docs/demo-mock.mp4. |
| 03:47 | If you pause during the ad, the real player now lines up and stays paused at that exact spot. Added "Show smoothness numbers": after each ad, a small label shows how fast your video came back and how exact the handoff was, so real-YouTube results can be reported. |
| 03:49 | Opening a different video during an ad no longer carries the old video's spot over. 9 scenarios pass. Wrote TESTING.md: a 10-minute checklist for testing on real YouTube. |
| 05:09 | Check-in: Firefox's official checker (web-ext lint) reports 0 errors, so the same folder should load in Firefox too. Re-ran everything: all 9 Keep-watching scenarios and all 11 original checks pass. |
| 05:18 | **Your real-YouTube test failed: it behaved like AdShrink 1.** Live debugging on real YouTube (Claude's browser on your PC) found why: YouTube's embedded player refuses to play inside youtube.com (error 152), for every video, so the second player never started. My test player didn't imitate that. |
| 05:22 | Found what does work on real YouTube: a hidden copy of the watch page itself (the "twin") plays fine, can be controlled directly, buffers while paused, starts in ~0ms when primed, and the real player seeks in ~75ms. |
| 05:35 | Rebuilt Keep watching on the twin. Twin's own ads are burned through hidden and muted. "Scouting": every 15s the twin jumps 30s ahead so any ad break there hits the twin early, not when it covers for you. Pre-roll ≤1s, everything else must look seamless (<0.3s). All 8 scenarios pass on the updated test player (mid-roll 0.02–0.06s, pre-roll 0.7s, handoff ≤0.03s, 0ms silence). Next: verify on real YouTube. |
| 05:45 | **Twin verified on real YouTube** (Claude's browser on your PC, with a simulated ad break on a real video): your video kept going 0.02–0.03s after the "ad" started, picked up within 0.01s of where you were, and the real player took back over 0.002–0.07s off with no silence. Fixed two things only real YouTube showed: the shrunk ad was hidden under the twin (YouTube's video layer sits above it), and YouTube's loading spinner could show over the twin during the handoff. Test player now copies YouTube's layering. Next: catch a real ad break. |
| 05:48 | Real-YouTube run froze the page once while a real ad played. Likely cause: AdShrink reacted to its own class changes in a loop, and the twin pressed Skip with no limit. Both are now throttled. |
| 05:52 | Real-YouTube run on your PC, start-of-video ad: the twin was ready in ~1s, but the ad (already almost over when I connected) ended first, so it handed straight back. Found that a hidden or background browser tab slows timers to about once a second, which stalls AdShrink2's waiting steps. |
| 05:55 | Background-tab proofing: AdShrink2 now reacts to video events and player class changes (which background tabs still deliver instantly) instead of relying on timers. The twin silences itself the moment it starts playing, so no double audio even in a background tab. All tests pass. |
| 05:59 | Real-ad test running on your PC on a 42-minute video, waiting for a natural mid-roll ad. The twin is primed and parked right behind the playhead. |
| 06:32 | Stopped the real-ad hunt. Claude's browser on your PC (signed out) got no mid-roll in 33 minutes of a 42-minute video, and pre-rolls there are rare. Still needed: one real ad break in your Opera GX with the real extension. |

## Dec 31 evening (v0.4.x)
- 19:16 Found on real YouTube: an ad can't be jumped or skipped by script, but it **can be sped up** (playbackRate 16). A 31s ad finished in about 2s. The twin (hidden copy of your video) now burns through its own ads at 16x, so it's never stuck behind its own long ad. Ads on the page you see are never sped up: they play at normal speed, small and muted.
- 19:17 Twin reads YouTube's ad break times (page-bridge) and sits through each break early and silently, so when your real player hits the break the twin is already past it.
- 19:21 **First real mid-roll on real YouTube fully covered**: ad shrunk and muted in 26 ms, your video kept playing with sound through two ads (30s + 15s).
- 19:22 Handoff back took ~5s (the real player had to load after the ad, the twin kept playing meanwhile) and landed 1.35s off. Fixed: the real player is now held until the twin's clock catches up and re-measured, up to 4 times.
- 19:29 Removed music entirely. Removed ad-jumping. v1 tests updated (ads now play through, not skipped). Both test suites pass.
- 19:38 Second real mid-roll covered in 24 ms. It was a **14-minute ad**; your video kept playing the whole time from the twin, with sound.
- 19:38 New rare case handled: if the twin hits its *own* ad while on screen, you see a still frame of your video (about 1s) instead of its ad, then it continues. New test for it. Handoff now also re-seeks when the real player lands behind the twin (it used to wait out the whole 9s window). v0.4.2, all 8 scenarios + v1 tests pass.
- 19:55 Real-YouTube handoff lesson: pausing the real player to let the twin catch up **doesn't work**, because YouTube's player restarts the video right away (so the swap landed 1.1s off). Now the hidden, muted real player plays at 0.5x or 2x for a moment until the two line up, then goes back to your speed. The mock now copies YouTube's restart behavior so tests catch this. Fallback badge no longer says "skipping ad". v0.4.3.
- 20:20 **Real start-of-video ad covered in 1.0 s**, and that was counting from when the twin was first created, with nothing pre-loaded. Found a bug while doing it: signed in, YouTube resumes a video where you left off (e.g. 11:41), but the twin started at 0:00. Now it reads YouTube's own start point, so the twin starts at your resume spot. New test (preroll-resume). v0.4.4, 9 scenarios + v1 tests pass.
- 20:20 Backroom (fragrance app) v1.0 built: CSV invoice import, market pricing engine, review screen, price tags and tester sticker PDFs (Avery 5160), notes library, POS CSV, inventory. 31 unit tests plus a click-through UI test pass. Sent as a ZIP; a GitHub repo is needed to push it.
- 20:31 Tested clicking from one video to another on real YouTube. One start-of-video ad took 4.6 s to cover, because the twin only began loading after the click. New in v0.5.0: **hovering a video's link for a quarter second (or pressing it) loads that video's twin ahead of time**. In the test, a start-of-video ad after hover-then-click is covered in 28 ms, and 0.6 s with a straight click. Also fixed: right after a click, the old video's time could leak into the new one (the twin started 4 s in). 11 scenarios + v1 tests pass.

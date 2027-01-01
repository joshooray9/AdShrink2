# AdShrink2 roadmap

## v0.4: works on real YouTube (Dec 31, 2026)
- [x] Twin = hidden same-site copy of the watch page (YouTube blocks its embed player on youtube.com)
- [x] Reads ad break times; twin burns its own breaks early, muted, at 16x
- [x] Mid-roll covered in 24-42 ms on real YouTube (3 of 3); handoff 0.014 s off
- [x] Handoff syncs by briefly changing the hidden player's speed (YouTube undoes script pauses)
- [x] Still frame if the twin hits its own ad while on screen
- [ ] **You test in Opera GX** for a day of normal watching; send the smoothness note if anything looks off
- [ ] Pre-roll: create the twin at page start (before YouTube builds the player), fixed over the player with a cut-out for the corner ad, to win back ~0.5 s
- [ ] Theater mode, fullscreen, miniplayer, Shorts checks on the real site
- [ ] Same resolution in the twin as in your player

## Later: iPhone
- iOS apps can't change the YouTube app. The realistic route is a **Safari Web Extension** (same code, wrapped in an Xcode project, needs a Mac + Apple developer account to ship) so it works on youtube.com in Safari on iPhone.

# Earlier roadmap (from AdShrink)

## v0.2: harden YouTube
- [ ] Test on real youtube.com in Opera, Chrome and Firefox. Update selectors in `src/adapters/youtube.js` if needed.
- [ ] Handle overlay/banner ads and the "Ad 1 of 2" back-to-back case
- [ ] Keyboard shortcut to toggle AdShrink (`commands` in manifest)
- [ ] Options: music volume, size slider
- [ ] Channel allowlist: let ads play normally for creators the viewer wants to support

## v0.3: more sites
- [ ] Twitch adapter (mid-roll ads)
- [ ] Rumble adapter
- [ ] TikTok web (in-feed promoted videos: shrink/mute when a post is marked Sponsored)

## v1.0: ship
- [ ] Store listing: screenshots, promo tile, privacy statement ("collects no data")
- [ ] GitHub Actions running `test/e2e.py` on every push
- [ ] Submit to Chrome Web Store, Opera Add-ons, Edge Add-ons, Firefox Add-ons

## Later: AdShrink app (phone)
- On hold. iOS and Android apps can't change other apps' screens, so a phone version would most likely be a browser (Safari web extension on iPhone, Firefox or Kiwi on Android) or its own video player.

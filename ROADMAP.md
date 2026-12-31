# AdShrink roadmap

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

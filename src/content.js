// AdShrink2 engine: watches the page's player. While an ad plays it shrinks the ad into a
// corner, mutes it and clicks Skip when allowed, and (Keep watching) shows your video from
// where you were in a second player, then hands back to the real player when the ad ends.
(function () {
  if (window.__adshrinkLoaded) return;
  window.__adshrinkLoaded = true;

  const S = window.AdShrinkSettings;
  const adapter = (window.AdShrinkAdapters || []).find((a) => a.matches(location.hostname));
  if (!adapter || !S) return;

  const isTop = window.top === window;
  const ourEmbed = adapter.isOurEmbed && adapter.isOurEmbed();
  if (ourEmbed) {
    document.documentElement.classList.add("adshrink-standby");
    // The twin's page starts playing on its own, with sound. Silence it the instant any video
    // in it plays or changes volume, unless AdShrink2 has it covering for you right now
    // (events, unlike timers, aren't slowed down in background tabs).
    const hushNow = (e) => { const v = e.target; if (v && v.tagName === "VIDEO" && v.dataset.adshrinkCover !== "1" && !v.muted) v.muted = true; };
    for (const ev of ["play", "playing", "volumechange", "loadstart"]) document.addEventListener(ev, hushNow, true);
  }

  const SCALE = { small: 0.28, medium: 0.42 };
  // Where the shrunk ad sits: 16px from the side, and clear of the control bar at the bottom.
  const SIDE = "16px", TOP = "16px", BOTTOM = "72px";
  const CORNER = {
    "bottom-right": { left: "auto", right: SIDE, top: "auto", bottom: BOTTOM },
    "bottom-left": { left: SIDE, right: "auto", top: "auto", bottom: BOTTOM },
    "top-right": { left: "auto", right: SIDE, top: TOP, bottom: "auto" },
    "top-left": { left: SIDE, right: "auto", top: TOP, bottom: "auto" }
  };

  let cfg = Object.assign({}, S.DEFAULTS);
  let inAd = false, adStart = 0, skippedThisAd = false;
  let saved = null;      // the viewer's own mute/volume/speed, restored after the ad
  let player = null, badge = null, lastSkipTry = 0;
  let skipAskedAt = 0, adSrc = null; // per ad (resets for back-to-back ads like "2 of 2")
  let lastContent = null; // { id, t } where the viewer was in the real video
  let continuer = null, covering = false, adPausedByUser = false, coverId = null;

  // Keep watching only runs on the top page (never inside our own embed) on sites that support it.
  const canContinue = () => isTop && !ourEmbed && cfg.keepWatching && !!adapter.twinUrl && !!window.AdShrinkContinue;
  function getContinuer() {
    if (!continuer) continuer = new window.AdShrinkContinue(adapter, { debug: !!window.__adshrinkDebug });
    return continuer;
  }

  S.load().then((v) => { cfg = v; });
  S.onChange((changes) => {
    for (const k in changes) cfg[k] = changes[k].newValue;
    if (inAd) applyLook();
    if (!cfg.enabled && inAd) exitAd();
  });

  // Press a button the way a mouse does: pointer and mouse events, then click.
  function press(btn) {
    const r = btn.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    try { btn.dispatchEvent(new PointerEvent("pointerdown", o)); } catch (e) {}
    btn.dispatchEvent(new MouseEvent("mousedown", o));
    try { btn.dispatchEvent(new PointerEvent("pointerup", o)); } catch (e) {}
    btn.dispatchEvent(new MouseEvent("mouseup", o));
    btn.dispatchEvent(new MouseEvent("click", o));
  }

  function makeBadge() {
    const b = document.createElement("div");
    b.className = "adshrink-badge";
    b.setAttribute("role", "status");
    b.textContent = "AdShrink: ad shrunk";
    return b;
  }

  function applyLook() {
    if (!player) return;
    player.classList.toggle("adshrink-active", !!cfg.shrink);
    player.style.setProperty("--adshrink-scale", String(SCALE[cfg.size] || SCALE.small));
    const c = CORNER[cfg.corner] || CORNER["bottom-right"];
    for (const k in c) player.style.setProperty("--adshrink-" + k, c[k]);
    const v = adapter.getVideo(player);
    if (v) v.muted = !!(cfg.mute || cfg.music || covering);
    const music = cfg.music && !covering;
    if (music) window.AdShrinkMusic && window.AdShrinkMusic.start();
    else window.AdShrinkMusic && window.AdShrinkMusic.stop();
  }

  function enterAd() {
    inAd = true; adStart = Date.now(); skippedThisAd = false; skipAskedAt = 0; adSrc = null; adPausedByUser = false;
    const v = adapter.getVideo(player);
    // Only remember the viewer's settings once per ad break (back-to-back ads keep the original).
    if (!saved && v) saved = { muted: v.muted, rate: v.playbackRate || 1, volume: v.volume };
    if (!badge) badge = makeBadge();
    player.appendChild(badge);
    player.classList.add("adshrink-in-ad");

    covering = false;
    if (canContinue()) {
      const id = adapter.getVideoId();
      // Mid-roll: where the viewer was. Pre-roll: the start of the video (or the link's &t=).
      // (Pushed forward by the time since we last looked, if it was playing.)
      const t = lastContent && lastContent.id === id
        ? lastContent.t + (lastContent.playing ? Math.min(0.1, (performance.now() - lastContent.at) / 1000) * lastContent.rate : 0)
        : adapter.getStartTime();
      const live = !!(lastContent && lastContent.live);
      // Don't cover an ad that comes after the video has finished (nothing left to show).
      const atEnd = lastContent && lastContent.dur && t > lastContent.dur - 1.5;
      if (id && !atEnd) {
        covering = true; coverId = id;
        player.classList.add("adshrink-covering");
        getContinuer().place(adapter.videoRect && adapter.videoRect(player));
        getContinuer().begin(player, id, t, { muted: saved ? saved.muted : false, volume: saved ? saved.volume : 1, rate: saved ? saved.rate : 1, live })
          .then((ok) => {
            if (!ok && inAd) { covering = false; player && player.classList.remove("adshrink-covering"); applyLook(); }
          });
      }
    }
    applyLook();
  }

  // swapped: the page replaced its player (navigation), so there's nothing to hand back to.
  function exitAd(swapped) {
    inAd = false;
    const secs = Math.round((Date.now() - adStart) / 1000);
    let wasCovering = covering;
    // If you opened a different video during the ad, don't carry the old spot over to it.
    if (wasCovering && (swapped || adapter.getVideoId() !== coverId)) {
      continuer && continuer.abort();
      wasCovering = false;
    }
    covering = false;
    if (player) {
      player.classList.remove("adshrink-active", "adshrink-in-ad");
      const v = adapter.getVideo(player);
      if (v && saved) {
        v.playbackRate = saved.rate;
        // When the second player is showing, it hands the sound back itself after lining up.
        if (!wasCovering) v.muted = saved.muted;
      }
    }
    if (wasCovering && continuer) {
      const p = player;
      continuer.handoff(() => {
        const pl = adapter.getPlayer();
        return pl && !adapter.isAdPlaying(pl) ? adapter.getVideo(pl) : null;
      }).then(() => {
        p && p.classList.remove("adshrink-covering");
        // Test builds: briefly show how smooth it was, so you can report real-YouTube numbers.
        const r = continuer.last;
        if (cfg.showStats && p && r) {
          const toast = makeBadge();
          toast.classList.add("adshrink-stats");
          toast.textContent = r.why === "ok"
            ? `AdShrink2 · covered in ${(r.coverDelay / 1000).toFixed(2)}s · handoff off by ${Math.abs(r.drift || 0).toFixed(2)}s`
            : `AdShrink2 · ${r.why}`;
          p.appendChild(toast);
          setTimeout(() => toast.remove(), 4000);
        }
      });
    } else if (player) {
      player.classList.remove("adshrink-covering");
    }
    if (!wasCovering && player) { const v = adapter.getVideo(player); if (v && saved) v.muted = saved.muted; }
    saved = null;
    badge && badge.remove();
    window.AdShrinkMusic && window.AdShrinkMusic.stop();
    S.loadStats().then((st) => S.saveStats({
      adsShrunk: st.adsShrunk + 1,
      adsSkipped: st.adsSkipped + (skippedThisAd ? 1 : 0),
      secondsShrunk: st.secondsShrunk + secs
    }));
  }

  function duringAd() {
    const v = adapter.getVideo(player);
    // Sites sometimes unmute on their own; hold the mute while the ad runs.
    if (v && (cfg.mute || cfg.music || covering) && !v.muted) v.muted = true;

    // A new ad in the same break ("2 of 2") loads a new video source: start over for it.
    if (v && v.currentSrc && v.currentSrc !== adSrc) { adSrc = v.currentSrc; skipAskedAt = 0; }

    // If the viewer pauses or changes the volume during the ad, do the same to the second player.
    if (covering && continuer && v) {
      if (adapter.videoRect) continuer.place(adapter.videoRect(player)); // follows theater/fullscreen
      if (v.paused !== adPausedByUser) { adPausedByUser = v.paused; continuer.mirrorPause(v.paused); }
      if (saved && Math.abs(v.volume - saved.volume) > 0.01) { saved.volume = v.volume; continuer.mirrorVolume(v.volume); }
    }

    const now = Date.now();
    // Inside the twin, nobody watches its ads: get through them as fast as possible, even
    // unskippable ones, so the twin is ready to cover for you. (Never done on the real page.)
    if (ourEmbed && v) {
      v.muted = true;
      if (now - lastSkipTry < 300) return; // at most ~3 tries a second
      lastSkipTry = now;
      if (isFinite(v.duration) && v.duration > 0.3 && v.currentTime < v.duration - 0.3) v.currentTime = v.duration - 0.1;
      else if (v.playbackRate < 16) v.playbackRate = 16;
      const btn = adapter.findSkipButton(player);
      if (btn) press(btn);
      return;
    }
    if (cfg.autoSkip && now - lastSkipTry > 400) {
      lastSkipTry = now;
      const btn = adapter.findSkipButton(player);
      if (btn) {
        press(btn);
        if (!skipAskedAt) skipAskedAt = now;
        skippedThisAd = true;
        // Sites can ignore clicks that don't come from a real mouse. If the ad is still
        // playing shortly after Skip became available, jump the ad to its end instead.
        // Only while a Skip button is showing, so the real video is never touched.
        if (now - skipAskedAt > 600 && v && isFinite(v.duration) && v.duration > 0) {
          v.currentTime = Math.max(0, v.duration - 0.05);
        }
      }
    }
    if (v && cfg.fastForward && !skipAskedAt && v.playbackRate < 16) v.playbackRate = 16;

    if (badge) {
      const s = Math.round((now - adStart) / 1000);
      badge.textContent = covering ? "AdShrink2: ad shrunk · your video keeps playing"
        : skipAskedAt ? "AdShrink: skipping ad…"
        : `AdShrink: ad shrunk · ${s}s` + (cfg.autoSkip ? " · will skip when allowed" : "");
    }
  }

  function tick() {
    if (!cfg.enabled) return;
    const p = adapter.getPlayer();
    if (p !== player) {
      // The page swapped players (navigation in a single-page app).
      if (inAd) exitAd(true);
      player = p;
    }
    if (!player) return;
    const ad = adapter.isAdPlaying(player);
    if (ad && !inAd) enterAd();
    else if (!ad && inAd) exitAd();
    if (inAd) duringAd();
    else {
      // Remember where the viewer is, and keep a paused second player ready.
      const v = adapter.getVideo(player);
      if (continuer && adapter.videoRect) continuer.place(adapter.videoRect(player));
      const id = canContinue() && adapter.getVideoId();
      if (v && id && v.currentTime > 0 && (!continuer || continuer.state === "idle"))
        lastContent = { id, t: v.currentTime, at: performance.now(), playing: !v.paused, rate: v.playbackRate || 1 };
      if (id && cfg.warmStandby) {
        const c = getContinuer();
        c.standby(player, id, v ? v.currentTime : 0);
        if (cfg.prime) {
          if (v && !v.paused && v.currentTime > 2) c.prime(v.currentTime + 0.5);
          else if (!c.primedAt) c.prime(adapter.getStartTime()); // ready for a pre-roll ad too
          else if (v && v.paused) c.primedAt = c.primedAt; // paused: nothing new to buffer
        }
      }
    }
  }

  setInterval(tick, 250);
  // Track the viewer's spot in the real video closely (every 50ms), so a mid-roll ad
  // resumes them at the exact moment it interrupted.
  setInterval(() => {
    if (inAd || !player || !canContinue()) return;
    const v = adapter.getVideo(player), id = adapter.getVideoId();
    if (v && id && v.currentTime > 0 && !adapter.isAdPlaying(player) && (!continuer || continuer.state === "idle"))
      lastContent = { id, t: v.currentTime, at: performance.now(), playing: !v.paused && v.readyState >= 3, rate: v.playbackRate || 1,
        dur: isFinite(v.duration) ? v.duration : 0, live: v.duration === Infinity };
  }, 50);
  // React the instant an ad starts or ends (the class on the player changes), not on the next tick,
  // so not even a fraction of a second of the ad is heard.
  let watched = null;
  // Only act when the ad state actually flipped; anything else waits for the normal tick.
  // (Reacting to every class change could feed itself: our own changes are class changes too.)
  const mo = new MutationObserver(() => {
    const p = adapter.getPlayer();
    if (p && adapter.isAdPlaying(p) !== inAd) tick();
  });
  setInterval(() => {
    const p = adapter.getPlayer();
    if (p && p !== watched) { mo.disconnect(); mo.observe(p, { attributes: true, attributeFilter: ["class"] }); watched = p; tick(); }
  }, 100);
  window.__adshrinkTick = tick; // used by the test page
})();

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
    document.documentElement.classList.add("as2-standby");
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
  let continuer = null, covering = false, adPausedByUser = false, coverId = null, pauseTimer = null;

  // Keep watching only runs on the top page (never inside our own embed) on sites that support it.
  // Right after you open another video, the page's address changes before the player has
  // switched, so for a few seconds the player's time still belongs to the old video. Only
  // trust it once the player reports the new video.
  let seenId = null, seenIdAt = 0;
  function timeIsFor(id) {
    if (id !== seenId) { seenId = id; seenIdAt = performance.now(); if (lastContent && lastContent.id !== id) lastContent = null; }
    if (!adapter.loadedVideoId || performance.now() - seenIdAt > 15000) return true;
    const loaded = adapter.loadedVideoId();
    return !loaded || loaded === id;
  }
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
    b.className = "as2-badge";
    b.setAttribute("role", "status");
    b.textContent = "AdShrink: ad shrunk";
    return b;
  }

  function applyLook() {
    if (!player) return;
    player.classList.toggle("as2-active", !!cfg.shrink);
    player.style.setProperty("--as2-scale", String(SCALE[cfg.size] || SCALE.small));
    const c = CORNER[cfg.corner] || CORNER["bottom-right"];
    for (const k in c) player.style.setProperty("--as2-" + k, c[k]);
    const v = adapter.getVideo(player);
    if (v) v.muted = true; // the ad is always silent
  }

  function enterAd() {
    inAd = true; adStart = Date.now(); skippedThisAd = false; skipAskedAt = 0; adSrc = null; adPausedByUser = false;
    // Still handing back from the last ad, and the real player's jump set off another break:
    // keep the twin playing where it is (see Continuer.resumeCovering).
    if (continuer && continuer.state === "handing-off" && adapter.getVideoId() === coverId && continuer.resumeCovering()) {
      const vw = continuer.viewer || {};
      saved = { muted: !!vw.muted, rate: vw.rate || 1, volume: vw.volume == null ? 1 : vw.volume };
      if (!badge) badge = makeBadge();
      player.appendChild(badge);
      player.classList.add("as2-in-ad", "as2-covering");
      covering = true;
      applyLook();
      return;
    }
    const v = adapter.getVideo(player);
    // Only remember the viewer's settings once per ad break (back-to-back ads keep the original).
    if (!saved && v) saved = { muted: v.muted, rate: v.playbackRate || 1, volume: v.volume };
    if (!badge) badge = makeBadge();
    player.appendChild(badge);
    player.classList.add("as2-in-ad");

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
        player.classList.add("as2-covering");
        getContinuer().place(adapter.videoRect && adapter.videoRect(player));
        getContinuer().begin(player, id, t, { muted: saved ? saved.muted : false, volume: saved ? saved.volume : 1, rate: saved ? saved.rate : 1, live })
          .then((ok) => {
            if (!ok && inAd) { covering = false; player && player.classList.remove("as2-covering"); applyLook(); }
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
      player.classList.remove("as2-active", "as2-in-ad");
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
        if (continuer.state !== "idle") return; // covering again (another ad started meanwhile)
        p && p.classList.remove("as2-covering");
        // Test builds: briefly show how smooth it was, so you can report real-YouTube numbers.
        const r = continuer.last;
        if (cfg.showStats && p && r) {
          const toast = makeBadge();
          toast.classList.add("as2-stats");
          toast.textContent = r.why === "ok"
            ? `AdShrink2 · covered in ${(r.coverDelay / 1000).toFixed(2)}s · handoff off by ${Math.abs(r.drift || 0).toFixed(2)}s`
            : `AdShrink2 · ${r.why}`;
          p.appendChild(toast);
          setTimeout(() => toast.remove(), 4000);
        }
      });
    } else if (player) {
      player.classList.remove("as2-covering");
    }
    if (!wasCovering && player) { const v = adapter.getVideo(player); if (v && saved) v.muted = saved.muted; }
    saved = null;
    badge && badge.remove();
    S.loadStats().then((st) => S.saveStats({
      adsShrunk: st.adsShrunk + 1,
      adsSkipped: st.adsSkipped + (skippedThisAd ? 1 : 0),
      secondsShrunk: st.secondsShrunk + secs
    }));
  }

  function duringAd() {
    const v = adapter.getVideo(player);
    // Sites sometimes unmute on their own; hold the mute while the ad runs.
    if (v && !v.muted) v.muted = true; // sites sometimes unmute on their own

    // A new ad in the same break ("2 of 2") loads a new video source: start over for it.
    if (v && v.currentSrc && v.currentSrc !== adSrc) { adSrc = v.currentSrc; skipAskedAt = 0; }

    // If the viewer pauses or changes the volume during the ad, do the same to the second player.
    if (covering && continuer && v) {
      if (adapter.videoRect) continuer.place(adapter.videoRect(player)); // follows theater/fullscreen
      // Only a real pause by you (YouTube's "paused" state held for half a second), never the
      // moment between two ads, pauses your video too.
      const userPaused = adapter.isUserPaused ? adapter.isUserPaused(player) && v.paused : v.paused;
      if (userPaused !== adPausedByUser) {
        clearTimeout(pauseTimer);
        pauseTimer = setTimeout(() => {
          const still = adapter.isUserPaused ? adapter.isUserPaused(player) && v.paused : v.paused;
          if (inAd && covering && still === userPaused && still !== adPausedByUser) { adPausedByUser = still; continuer.mirrorPause(still); }
        }, 500);
      }
      if (saved && Math.abs(v.volume - saved.volume) > 0.01) { saved.volume = v.volume; continuer.mirrorVolume(v.volume); }
    }

    const now = Date.now();
    // Inside the twin, nobody sees its ads: play them muted at 16x. (YouTube resets jumps to an
    // ad's end, but allows speeding one up.) The real page's ads are never sped up: you see
    // them, small, in the corner.
    if (ourEmbed && v) { v.muted = true; if (v.playbackRate !== 16) v.playbackRate = 16; return; }
    if (cfg.autoSkip && now - lastSkipTry > 400) {
      lastSkipTry = now;
      const btn = adapter.findSkipButton(player);
      if (btn) {
        press(btn);
        if (!skipAskedAt) skipAskedAt = now;
        skippedThisAd = true;
        // (No jumping the ad to its end: YouTube now resets that, which restarts the ad.)
      }
    }

    if (badge) {
      const s = Math.round((now - adStart) / 1000);
      badge.textContent = covering ? "AdShrink2: ad shrunk · your video keeps playing"
        : `AdShrink2: ad shrunk · ${s}s`;
    }
  }

  // The old AdShrink extension (v1) fights this one: it jumps ads (YouTube restarts them) and its
  // look covers the twin. Seen on a real test in Opera GX, Jan 1. If it's on, say so plainly.
  let oldWarned = false;
  function warnIfOldAdShrink(p) {
    if (oldWarned || !isTop || ourEmbed || !p) return;
    const old = document.querySelector(".adshrink-badge") || p.classList.contains("adshrink-active") || p.classList.contains("adshrink-in-ad");
    if (!old) return;
    oldWarned = true;
    const w = document.createElement("div");
    w.className = "as2-badge as2-warning";
    w.setAttribute("role", "alert");
    w.textContent = "AdShrink2: the OLD AdShrink extension is also on and breaks this. Turn it off in your browser's extensions page, then reload.";
    p.appendChild(w);
    try { console.warn("[AdShrink2] old AdShrink extension detected"); } catch (e) {}
  }

  function tick() {
    if (!cfg.enabled) return;
    const p = adapter.getPlayer();
    warnIfOldAdShrink(p);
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
      const trusted = !!id && timeIsFor(id);
      if (v && id && trusted && v.currentTime > 0 && (!continuer || continuer.state === "idle"))
        lastContent = { id, t: v.currentTime, at: performance.now(), playing: !v.paused, rate: v.playbackRate || 1 };
      if (id && cfg.warmStandby) {
        const c = getContinuer();
        c.standby(player, id, v && trusted ? v.currentTime : adapter.getStartTime());
        if (cfg.prime) {
          const cueInfo = adapter.getAdCues ? adapter.getAdCues() : null;
          const mainT = () => { const vv = adapter.getVideo(player); return vv ? vv.currentTime : 0; };
          if (v && !v.paused && v.currentTime > 2) c.prepare(v.currentTime + 0.5, cueInfo, mainT);
          else if (!c.primedAt) c.prepare(adapter.getStartTime(), cueInfo, mainT);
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
    if (!id || !timeIsFor(id)) return;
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
  // About to open another video? Hovering a link for a moment, or pressing it, starts loading
  // that video's twin, so its start-of-video ad can be covered right away.
  if (isTop && !ourEmbed && adapter.linkVideoId) {
    let hoverTimer = null, hoverId = null;
    const want = (el) => {
      if (!cfg.enabled || !cfg.prime || !canContinue()) return null;
      const id = adapter.linkVideoId(el);
      return id && id !== adapter.getVideoId() ? id : null;
    };
    const go = (id) => { const p = adapter.getPlayer(); if (p) getContinuer().preload(p, id); };
    document.addEventListener("mouseover", (e) => {
      const id = want(e.target);
      if (id === hoverId) return;
      clearTimeout(hoverTimer); hoverId = id;
      if (id) hoverTimer = setTimeout(() => go(id), 250);
    }, { capture: true, passive: true });
    document.addEventListener("pointerdown", (e) => { const id = want(e.target); if (id) go(id); }, { capture: true, passive: true });
  }
  window.__adshrinkTick = tick; // used by the test page
})();

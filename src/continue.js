// AdShrink2 "Keep watching": while an ad plays, a second copy of the same video (the "twin")
// keeps playing from where you were, with sound, exactly on top of the real player. When the
// ad ends, the real player is moved to the exact spot the twin reached, and they crossfade.
//
// The twin is a hidden, same-origin copy of the site's own watch page, loaded in an iframe
// and kept paused and buffered near your spot, so it starts instantly when an ad hits.
// (YouTube's embeddable player refuses to play inside youtube.com: error 152. Found 2026-12-31
// on real YouTube. A same-origin watch page plays fine and can be controlled directly.)
//
// The site adapter supplies the twin's URL and where its video is, so this file stays site-agnostic.
(function () {
  const now = () => performance.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const TWIN_NAME = "adshrink-twin";

  class Twin {
    constructor(adapter, host) {
      this.adapter = adapter; this.host = host;
      this.videoId = null; this.frame = null; this.err = null;
      this.hush = this.hush.bind(this);
      this.keeper = setInterval(this.hush, 100);
      // React the instant the twin's ad starts (timers are slow in background tabs).
      this.mo = new MutationObserver(this.hush);
      this.watchIv = setInterval(() => { const p = this.player(); if (p && p !== this.watched) { this.mo.disconnect(); this.mo.observe(p, { attributes: true, attributeFilter: ["class"] }); this.watched = p; } }, 250);
    }
    load(videoId, t) {
      if (this.frame && this.videoId === videoId) return;
      this.destroyFrame();
      this.videoId = videoId; this.err = null; this.loadedAt = now();
      const f = document.createElement("iframe");
      f.className = "as2-embed";
      f.name = TWIN_NAME; // tells AdShrink inside the twin to show only the player
      f.allow = "autoplay; encrypted-media; picture-in-picture";
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.src = this.adapter.twinUrl(videoId, t === null ? null : t || 0);
      this.host.appendChild(f);
      this.frame = f;
      this.covering = false;
    }
    destroyFrame() { if (this.frame) this.frame.remove(); this.frame = null; if (this.canvas) this.canvas.remove(); this.canvas = null; this.hasSnap = false; this.frozen = false; }
    destroy() { clearInterval(this.keeper); clearInterval(this.watchIv); this.mo && this.mo.disconnect(); this.destroyFrame(); }
    doc() { try { return this.frame && this.frame.contentDocument; } catch (e) { return null; } }
    player() { const d = this.doc(); return d ? this.adapter.getPlayer(d) : null; }
    video() { const d = this.doc(); const v = d && this.adapter.twinVideo(d); return v || null; }
    // The twin's page plays on load with sound; keep it silent and paused while it's standing by.
    hush() {
      const v = this.video();
      if (!v) return;
      // The twin's own ad: nobody sees it, so play it silently at 16x to get it out of the way.
      // (YouTube resets any jump to an ad's end, but it does allow speeding one up: tested on
      // real YouTube 2026-12-31, a 31s ad finished in about 2s.)
      if (this.inAd()) {
        // If this happens while the twin is on screen covering for you, show its last frame of
        // your video instead of its ad (it's gone in a second or two at 16x).
        if (this.covering) {
          this.freeze(true); this.mutedForAd = true;
          // No still frame yet (it just started covering): hide it instead of showing its ad.
          if (!this.frozen && this.frame && !this.hiddenForAd) { this.hiddenForAd = true; this.frame.style.visibility = "hidden"; }
        }
        if (!v.muted) v.muted = true;
        if (v.playbackRate !== 16) v.playbackRate = 16;
        if (v.paused) { const p = v.play(); p && p.catch(() => {}); }
        return;
      }
      // Back on the video after its ad: normal speed again (YouTube can keep the 16x).
      if (v.playbackRate === 16) v.playbackRate = this.rate || 1;
      if (this.covering) {
        // Its ad is over: give your sound back (at the volume it had) and drop the still frame.
        // (Checked every time: AdShrink inside the twin restores its own "muted" after its ad.)
        if (this.hiddenForAd && v.readyState >= 3 && !v.paused) { this.hiddenForAd = false; if (this.frame) this.frame.style.visibility = ""; }
        if (this.mutedForAd || (this.vol > 0 && v.muted)) { this.mutedForAd = false; v.volume = this.vol == null ? 1 : this.vol; v.muted = this.vol === 0; }
        if (this.frozen && !v.paused && v.readyState >= 3) this.freeze(false);
        if (!this.frozen && now() - (this.snapAt || 0) > 250) this.snapshot(v);
        // YouTube's player in the twin can pause itself (seen on real YouTube: it froze for 10 s
        // while covering). Unless you paused, keep it playing.
        if (v.paused && !v.ended && !this.held) this.play();
        return;
      }
      this.freeze(false);
      if (!v.muted) v.muted = true;
      if (!this.primingNow && !v.paused) v.pause();
    }
    // Marks the twin's video as "covering for you" so AdShrink inside the twin lets it make sound.
    set covering(on) { this._covering = on; const v = this.video(); if (v) v.dataset.adshrinkCover = on ? "1" : ""; }
    get covering() { return this._covering; }
    inAd() { return this.adapter.isAdPlaying(this.player()); }
    get ready() { const v = this.video(); return !!(v && v.readyState >= 1 && isFinite(v.duration) && v.duration > 0 && !this.inAd()); }
    playing() { const v = this.video(); return !!(v && !v.paused && v.readyState >= 3 && !this.inAd()); }
    time() { const v = this.video(); if (v && !this.inAd()) this.lastTime = v.currentTime; return this.lastTime || 0; }
    seek(t) { const v = this.video(); if (v && !this.inAd()) v.currentTime = t; }
    play() { const v = this.video(); if (v) { const p = v.play(); p && p.catch(() => {}); } }
    pause() { const v = this.video(); if (v) v.pause(); }
    setRate(r) { this.rate = r; const v = this.video(); if (v && !this.inAd()) v.playbackRate = r; }
    setVolume(x) { x = Math.max(0, Math.min(1, x)); this.vol = x; const v = this.video(); if (v && !this.inAd()) { v.volume = x; v.muted = x === 0; } }
    show(on) {
      if (this.frame) { this.frame.classList.toggle("as2-embed-on", on); if (!on) { this.frame.style.visibility = ""; this.hiddenForAd = false; } }
      if (!on) this.freeze(false);
    }
    // A still of the twin's latest frame of your video, kept ready in case the twin hits its own ad.
    snapshot(v) {
      this.snapAt = now();
      if (!v.videoWidth) return;
      if (!this.canvas) {
        const c = document.createElement("canvas");
        c.className = "as2-freeze"; c.setAttribute("aria-hidden", "true");
        this.host.appendChild(c); this.canvas = c;
        if (this.rect) this.place(this.rect);
      }
      const c = this.canvas, w = Math.min(960, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth);
      if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
      try { c.getContext("2d").drawImage(v, 0, 0, w, h); this.hasSnap = true; } catch (e) {}
    }
    freeze(on) {
      if (on && !this.hasSnap) return;
      this.frozen = on;
      if (this.canvas) this.canvas.classList.toggle("as2-freeze-on", on);
    }
    fade(on) { if (this.frame) this.frame.classList.toggle("as2-embed-fading", !on); }
    // Sit exactly where the real video sits (same size, same place), so swapping is invisible.
    place(r) {
      if (!this.frame || !r) return;
      this.rect = r;
      for (const el of [this.frame, this.canvas]) {
        if (!el) continue;
        const st = el.style;
        st.left = r.left + "px"; st.top = r.top + "px"; st.width = r.width + "px"; st.height = r.height + "px";
      }
    }
  }

  class Continuer {
    constructor(adapter, opts) {
      this.adapter = adapter; this.opts = opts;
      this.twin = null; this.host = null; this.state = "idle";
      this.lead = opts.lead || 0.35; // seconds to aim ahead when seeking the real player
      this.stats = [];
    }
    get embed() { return this.twin; } // older name, used by tests
    log(m, x, y) { if (this.opts.debug) console.log("[AdShrink2]", m, x === undefined ? "" : x, y === undefined ? "" : y); }

    // Keep a hidden, paused twin of the video ready on watch pages.
    standby(player, videoId, t) {
      if (!videoId || !player) return;
      if (this.host !== player || !this.twin) {
        if (this.twin) this.twin.destroy();
        this.host = player;
        this.twin = new Twin(this.adapter, player);
      }
      // Opened the video we loaded ahead of time (you hovered or pressed its link): use that twin.
      if (this.twin.videoId !== videoId && this.spare && this.spare.videoId === videoId && this.spare.host === player && this.state === "idle") {
        this.twin.destroy();
        this.twin = this.spare; this.spare = null;
        this.primedAt = 0;
        this.log("using the twin loaded ahead of time for", videoId);
      }
      if (this.state === "idle") this.twin.load(videoId, t);
    }

    // You're about to open another video (hovering or pressing its link): start loading its twin
    // now, so a start-of-video ad is covered right away. At most one at a time, not while covering.
    preload(player, videoId) {
      if (!videoId || !player || this.state !== "idle") return;
      if ((this.twin && this.twin.videoId === videoId) || (this.spare && this.spare.videoId === videoId)) return;
      if (this.spareAt && now() - this.spareAt < 2000) return;
      this.spareAt = now();
      if (this.spare && this.spare.host !== player) { this.spare.destroy(); this.spare = null; }
      if (!this.spare) this.spare = new Twin(this.adapter, player);
      this.spare.load(videoId, null);
    }
    usable() { return this.twin && this.twin.frame && !this.twin.err; }
    place(r) { if (this.twin && r) this.twin.place(r); }

    // Getting the twin ready, while you watch (it stays hidden and silent the whole time):
    //  1. If YouTube has told us when this video's ad breaks are (it lists them ahead of time),
    //     take the twin through the NEXT break now, minutes before you reach it. YouTube won't let
    //     anything skip ads, but it does let them play faster, so the twin plays its copy muted
    //     at 16x. Once the twin has had that break, it won't get it again, so when YOUR ad starts
    //     there, the twin can play your video straight through it.
    //  2. Otherwise, park the twin paused right where you are, every 15s, so that part is
    //     already buffered and it can start instantly.
    async prepare(t, cueInfo, getMainT) {
      const tw = this.twin;
      if (this.state !== "idle" || this.preparing || !tw || !tw.video()) return;
      if (tw.inAd() || !tw.ready) return; // loading, or sitting through its own ad (silently)
      if (this.consumedFor !== tw.videoId) { this.consumed = new Set(); this.consumedFor = tw.videoId; }
      const cues = cueInfo && cueInfo.id === tw.videoId ? cueInfo.cues : null;
      const next = cues ? cues.find((c) => c > t + 4 && !this.consumed.has(c)) : undefined;
      const idle = () => this.state === "idle";
      if (next !== undefined && next - t < (this.opts.lookahead || 600)) {
        this.preparing = true; tw.primingNow = true;
        try {
          tw.setVolume(0);
          tw.seek(Math.max(0, next - 1.5)); tw.play();
          // Wait for the twin to reach the break; it either starts an ad or there isn't one.
          await waitFor(() => !idle() || tw.inAd() || tw.time() > next + 2, 8000, () => [tw.video(), tw.player()]);
          if (tw.inAd()) {
            this.log("twin sitting through the break at", next);
            await waitFor(() => !idle() || !tw.inAd(), 240000, () => [tw.video(), tw.player()]);
            // A break can be several ads in a row.
            while (idle()) {
              const more = await waitFor(() => !idle() || tw.inAd(), 1500, () => [tw.video(), tw.player()]);
              if (!more || !tw.inAd()) break;
              await waitFor(() => !idle() || !tw.inAd(), 240000, () => [tw.video(), tw.player()]);
            }
          }
          if (idle() && !tw.inAd()) this.consumed.add(next);
        } finally {
          tw.primingNow = false; this.preparing = false;
          if (idle() && tw.ready) { tw.pause(); tw.seek(getMainT ? getMainT() : t); this.primedAt = now(); }
        }
        return;
      }
      if (this.primedAt && now() - this.primedAt < (this.opts.primeEvery || 15000)) return;
      this.primedAt = now();
      if (idle()) { tw.pause(); tw.seek(t); }
    }
    // Older name, still used by the tests and the pre-roll path.
    prime(t) { return this.prepare(t, null); }

    // An ad started while the viewer was at `t` seconds of the video.
    async begin(player, videoId, t, viewer) {
      this.standby(player, videoId, t);
      if (!this.usable()) return false;
      this.state = "covering"; this.viewer = viewer; this.startAt = now(); this.userPaused = false; this.shown = false;
      const tw = this.twin;
      const t0 = now();
      // Twin still loading, or sitting through its own ad: keep waiting as long as your ad lasts,
      // and take over the moment it's free (late is better than not at all).
      // Also note where the wait went (loading vs. the twin's own ad), for the stats.
      //
      // If the twin is stuck in its own ad (YouTube often gives it one when a video opens, and a
      // long one can only be played about 10x faster), load one or two more copies right away and
      // use whichever can show your video first. YouTube doesn't give every copy an ad.
      let adMs = 0, lastAt = t0;
      const info = { loadedBefore: !!tw.video(), extra: 0 };
      const racers = [tw];
      const maxRacers = this.opts.racers || 3;
      const winner = () => racers.find((r) => r.ready) || null;
      // A twin that isn't ready when your ad starts (the start of a video) will most likely get its
      // own ad too, so start a 2nd copy at once instead of waiting to see it get stuck. Only one:
      // on real YouTube, 3 copies loading at once slowed every load (5.5 s to get ready).
      const fresh = info.fresh = !tw.ready;
      while (!winner() && this.state === "covering" && now() - t0 < 240000) {
        const early = fresh && racers.length < 2;
        const stuck = early || racers.every((r) => r.inAd() || (!r.ready && now() - (r.loadedAt || 0) > 2500));
        if (racers.length < maxRacers && (early || tw.inAd() || now() - t0 > 1500) && stuck && now() - (this.lastRacerAt || 0) > 250) {
          const r = new Twin(this.adapter, this.host);
          r.load(videoId, t);
          racers.push(r); this.lastRacerAt = now(); info.extra++;
          this.log("twin stuck in its own ad; trying another copy", racers.length);
        }
        await waitFor(() => !!winner() || this.state !== "covering", 300, () => racers.flatMap((r) => [r.video(), r.player()]));
        const n = now(); if (tw.inAd()) adMs += n - lastAt; lastAt = n;
      }
      const w = winner();
      for (const r of racers) if (r !== w && r !== tw) r.destroy();
      if (w && w !== tw) { if (tw.rect) w.place(tw.rect); tw.destroy(); this.twin = w; info.usedCopy = racers.indexOf(w) + 1; }
      info.readyMs = Math.round(now() - t0); info.twinAdMs = Math.round(adMs);
      if (this.state !== "covering") return false; // the ad already ended
      return this.cover(t, viewer, info);
    }

    async cover(t, viewer, info) {
      const tw = this.twin;
      if (this.state !== "covering") return false; // the ad already ended
      if (!tw.ready) { this.log("twin not ready"); this.abort(); return false; }
      tw.covering = true; tw.held = false;
      if (!viewer.live) tw.seek(t);
      tw.setRate(viewer.rate || 1);
      tw.setVolume(viewer.muted ? 0 : viewer.volume);
      tw.play();
      const atSpot = () => { const v = tw.video(); return tw.playing() && v && !v.seeking && (viewer.live || Math.abs(tw.time() - t) < 0.75); };
      // Seeks can be swallowed while the copy is still starting up: check, and ask again.
      for (let i = 0; i < 4 && this.state === "covering" && !atSpot(); i++) {
        await waitFor(() => atSpot() || tw.inAd() || this.state !== "covering", 2000, () => [tw.video(), tw.player()]);
        // Starting at your spot can set off the twin's own ad break there (seen on real YouTube at
        // 3:17 AM). It plays that muted at 16x; wait it out, then try again (doesn't use up a try).
        if (tw.inAd()) {
          const t1 = now();
          await waitFor(() => !tw.inAd() || this.state !== "covering", 120000, () => [tw.video(), tw.player()]);
          info.breakAtSpotMs = Math.round(now() - t1);
          i--;
        }
        if (!atSpot() && !viewer.live && this.state === "covering") { tw.seek(t); tw.play(); }
      }
      if (this.state === "covering" && !viewer.live && Math.abs(tw.time() - t) > 0.75) { this.log("twin couldn't reach your spot"); this.abort(); return false; }
      if (this.state !== "covering") return false;
      if (!tw.playing()) { this.abort(); return false; }
      tw.setVolume(viewer.muted ? 0 : viewer.volume);
      // Only show it once it's playing at the right spot, so a stale frame never flashes.
      tw.show(true); tw.fade(true); this.shown = true;
      this.coverDelay = now() - this.startAt;
      this.coverInfo = info;
      this.log("covering, delay ms", Math.round(this.coverDelay), info);
      return true;
    }

    setRate(r) { this.twin && this.twin.setRate(r); }
    mirrorVolume(vol) {
      if (this.state !== "covering" || !this.usable() || !this.viewer) return;
      this.viewer.volume = vol;
      if (!this.viewer.muted) this.twin.setVolume(vol);
    }
    mirrorPause(paused) {
      if (this.state !== "covering" || !this.usable()) return;
      this.userPaused = paused;
      this.twin.held = paused;
      paused ? this.twin.pause() : this.twin.play();
    }

    // The ad break ended: move the real player to where the twin is, then swap.
    async handoff(getMain) {
      if (this.state !== "covering" || !this.usable()) { this.abort(); return; }
      const tw = this.twin, viewer = this.viewer, hs = now();
      if (!this.shown) {
        // The ad ended before the twin was ready to show: just give you your sound back.
        this.abort();
        const m = getMain(); if (m) { m.muted = viewer.muted; m.volume = viewer.volume; }
        this.last = { why: "ad ended before the twin was ready" }; this.stats.push(this.last);
        return;
      }
      this.state = "handing-off";
      let m = null, tries = 0, holds = 0, seekAsked = 0, seekLatency = 0;
      const trace = [];
      // The twin can keep playing as long as it takes, so don't hurry the swap: after a very long
      // ad the real player can take 6+ s to load (seen on real YouTube), and swapping before
      // it's in sync would jump your video back. Give it up to 30 s.
      const deadline = hs + 30000;

      const mainReady = () => { m = getMain(); return !!(m && m.readyState >= 1 && (viewer.live || (isFinite(m.duration) && m.duration > 0))); };
      while (!mainReady() && now() < deadline) await waitFor(mainReady, 300, () => [getMain(), this.host]);
      if (!m) { this.finish(null, "no main video"); return; }
      m.muted = true;
      if (viewer.live) { if (m.paused) { try { await m.play(); } catch (x) {} } this.finish(m, "live"); return; }

      while (now() < deadline) {
        // Another ad started on the real player meanwhile (see resumeCovering): stop here.
        if (this.state !== "handing-off") return;
        if (this.userPaused) { m.pause(); if (Math.abs(m.currentTime - tw.time()) > 0.05) { m.currentTime = tw.time(); await waitFor(() => !m.seeking, 4000, [m]); } break; }
        if (!seekAsked || (tries < 5 && m.readyState >= 3 && !m.seeking && Math.abs(m.currentTime - tw.time()) > 3)) {
          tries++;
          const target = Math.min(tw.time() + this.lead, m.duration - 0.5);
          seekAsked = now();
          m.currentTime = target;
          await waitFor(() => !m.seeking && m.readyState >= 3, 6000, [m]);
          seekLatency = (now() - seekAsked) / 1000;
          trace.push(["seek", +target.toFixed(2), +seekLatency.toFixed(3), +(m.currentTime - tw.time()).toFixed(3)]);
          this.lead = Math.max(0.15, Math.min(2.5, 0.6 * this.lead + 0.4 * (seekLatency + 0.1)));
        }
        // Still loading or seeking: wait for it (the twin keeps you covered meanwhile).
        if (m.seeking || m.readyState < 3) { await waitFor(() => !m.seeking && m.readyState >= 3, 1000, [m]); continue; }
        if (m.paused && !m.ended) { try { await m.play(); } catch (x) {} }
        const d = m.currentTime - tw.time(); // >0: real player is ahead of the twin
        if (Math.abs(d) <= 0.08) break;
        if (Math.abs(d) < 3 && holds < 3) {
          // Close a small gap by briefly playing the (hidden, muted) real player slower or faster.
          // (Pausing it doesn't work on real YouTube: its player starts the video again at once.)
          // Slow down at 0.5x when ahead, speed up to 2x when behind, then back to your speed.
          holds++;
          const base = viewer.rate || 1, r = d > 0 ? base * 0.5 : base * 2;
          m.playbackRate = r;
          const until = now() + (Math.abs(d) / Math.abs(base - r)) * 1000 + 1500;
          let dd = d;
          while (now() < until) {
            await sleep(10);
            dd = m.currentTime - tw.time();
            if (d > 0 ? dd <= 0.015 : dd >= -0.015) break;
          }
          m.playbackRate = base;
          trace.push(["rate", +d.toFixed(3), r, +(m.currentTime - tw.time()).toFixed(3)]);
          continue;
        }
        if (tries >= 5 || holds >= 3) break;
        await sleep(30);
      }
      this.finish(m, "ok", { seekLatency, tries, holds, drift: +(m.currentTime - tw.time()).toFixed(3), trace });
    }

    async finish(m, why, extra) {
      const tw = this.twin, viewer = this.viewer || { muted: false, volume: 1 };
      if (m) {
        const target = viewer.volume;
        m.muted = viewer.muted;
        if (!viewer.muted) m.volume = 0;
        tw && tw.fade(false);
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
          const k = i / steps;
          if (!viewer.muted) m.volume = target * k;
          tw && tw.setVolume((viewer.muted ? 0 : target) * (1 - k));
          await sleep(25);
        }
        m.volume = target;
      }
      if (tw && tw.frame) {
        await sleep(200);
        tw.pause(); tw.setVolume(0); tw.covering = false;
        tw.show(false); tw.fade(true);
      }
      const rec = Object.assign({ why, coverDelay: Math.round(this.coverDelay || 0), cover: this.coverInfo || null, lead: +this.lead.toFixed(2) }, extra || {});
      this.stats.push(rec); this.last = rec;
      this.log("handoff", rec);
      this.primedAt = 0; // re-prime soon at the new spot
      this.state = "idle";
    }

    // Jumping the real player to your spot can set off an ad break it skipped earlier (YouTube
    // plays any break you jump past: seen on real YouTube at 8:32 AM after a 7-minute ad). Then
    // the twin simply keeps covering: no re-seek, no restart, and the handoff runs again after.
    resumeCovering() {
      if (this.state !== "handing-off" || !this.shown || !this.usable()) return false;
      this.state = "covering";
      this.log("real player got another ad while handing back; still covering");
      return true;
    }

    abort() {
      if (this.twin) { this.twin.covering = false; this.twin.pause(); this.twin.setVolume(0); this.twin.show(false); }
      this.state = "idle";
    }
  }

  // Wait until cond() is true (or ms pass). Checks on a short timer AND on every media event
  // from the given videos and every class change on the given players, because browsers slow
  // timers to about once a second in background tabs, but still deliver events right away.
  const MEDIA_EVENTS = ["playing", "play", "pause", "seeked", "seeking", "canplay", "timeupdate", "loadedmetadata", "waiting"];
  function waitFor(cond, ms, watch) {
    return new Promise((res) => {
      const t0 = now(); let done = false, mo = null, iv = null;
      const els = (typeof watch === "function" ? watch() : watch || []).filter(Boolean);
      const check = () => {
        if (done) return;
        let ok = false; try { ok = cond(); } catch (e) {}
        if (ok || now() - t0 > ms) {
          done = true; clearInterval(iv); mo && mo.disconnect();
          els.forEach((el) => MEDIA_EVENTS.forEach((ev) => el.removeEventListener(ev, check)));
          res(ok);
        }
      };
      els.forEach((el) => { if (el.tagName === "VIDEO") MEDIA_EVENTS.forEach((ev) => el.addEventListener(ev, check)); });
      const players = els.filter((el) => el.tagName !== "VIDEO");
      if (players.length) { mo = new MutationObserver(check); players.forEach((p) => mo.observe(p, { attributes: true, attributeFilter: ["class"] })); }
      iv = setInterval(check, 15);
      check();
    });
  }

  window.AdShrinkContinue = Continuer;
  window.AdShrinkTwinName = TWIN_NAME;
})();

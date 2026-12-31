// AdShrink2 "Keep watching": while an ad plays, a second player shows the same video
// from where you were, with sound. When the ad ends, the real player is moved to the exact
// spot the second player reached, and the two are swapped with a short crossfade.
//
// The site adapter supplies the second player (for YouTube: its own embedded player),
// so this file stays site-agnostic.
(function () {
  const now = () => performance.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- Second player, driven through the embed's postMessage API ----------------
  // Also reads the embed's <video> directly when it's on the same origin (more precise).
  class Embed {
    constructor(adapter, host, opts) {
      this.adapter = adapter; this.host = host; this.opts = opts;
      this.ready = false; this.err = null; this.info = { t: 0, at: 0, state: -1 };
      this.videoId = null; this.frame = null; this.msgId = Math.floor(Math.random() * 1e6);
      this.onMsg = this.onMsg.bind(this);
      window.addEventListener("message", this.onMsg);
    }
    load(videoId) {
      if (this.frame && this.videoId === videoId) return;
      this.destroyFrame();
      this.videoId = videoId; this.ready = false; this.err = null;
      const f = document.createElement("iframe");
      f.className = "adshrink-embed";
      f.allow = "autoplay; encrypted-media; picture-in-picture";
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.src = this.adapter.embedUrl(videoId, { source: this.opts.source, origin: location.origin });
      f.addEventListener("load", () => this.handshake());
      this.host.appendChild(f);
      this.frame = f;
    }
    destroyFrame() {
      clearInterval(this.hsTimer);
      if (this.frame) this.frame.remove();
      this.frame = null; this.ready = false;
    }
    destroy() { this.destroyFrame(); window.removeEventListener("message", this.onMsg); }
    handshake() {
      // Like YouTube's own iframe API: keep saying "listening" until the player answers.
      clearInterval(this.hsTimer);
      let n = 0;
      const send = () => {
        if (this.ready || !this.frame || ++n > 80) return clearInterval(this.hsTimer);
        this.post({ event: "listening", id: this.msgId, channel: "widget" });
      };
      send(); this.hsTimer = setInterval(send, 250);
    }
    post(obj) { try { this.frame && this.frame.contentWindow.postMessage(JSON.stringify(obj), "*"); } catch (e) {} }
    cmd(func, args) { this.post({ event: "command", func, args: args || [], id: this.msgId, channel: "widget" }); }
    onMsg(e) {
      if (!this.frame || e.source !== this.frame.contentWindow) return;
      let d = e.data;
      if (typeof d === "string") { try { d = JSON.parse(d); } catch (x) { return; } }
      if (!d || typeof d !== "object") return;
      if (d.event === "onReady" || d.event === "initialDelivery") this.ready = true;
      if (d.event === "onError") this.err = d.info;
      if (d.event === "onStateChange" && typeof d.info === "number") { this.info.state = d.info; }
      if (d.info && typeof d.info === "object") {
        if (typeof d.info.currentTime === "number") { this.info.t = d.info.currentTime; this.info.at = now(); }
        if (typeof d.info.playerState === "number") this.info.state = d.info.playerState;
      }
    }
    // The embed's <video>, if we can reach it (same origin). Null otherwise.
    video() {
      try {
        const doc = this.frame && this.frame.contentDocument;
        const v = doc && this.adapter.embedVideo(doc);
        return v && v.readyState > 0 ? v : null;
      } catch (e) { return null; }
    }
    // Is the embed itself showing an ad right now? (Only knowable on the same origin.)
    inAd() { try { return this.adapter.isAdPlaying(this.adapter.getPlayer(this.frame.contentDocument)); } catch (e) { return false; } }
    playing() { const v = this.video(); return v ? !v.paused && v.readyState >= 3 && !this.inAd() : this.info.state === 1; }
    time() {
      const v = this.video();
      if (v && !this.inAd()) return v.currentTime;
      const extra = this.info.state === 1 ? (now() - this.info.at) / 1000 : 0;
      return this.info.t + extra;
    }
    setVolume(x) { // 0..1
      const v = this.video();
      if (v) { v.volume = x; v.muted = x === 0; } else { this.cmd("setVolume", [Math.round(x * 100)]); this.cmd(x === 0 ? "mute" : "unMute"); }
    }
    // Sit exactly where the real video sits (same size, same place), so swapping is invisible.
    place(r) {
      if (!this.frame || !r) return;
      const st = this.frame.style;
      st.left = r.left + "px"; st.top = r.top + "px"; st.width = r.width + "px"; st.height = r.height + "px";
    }
    show(on) { if (this.frame) this.frame.classList.toggle("adshrink-embed-on", on); }
    fade(on) { if (this.frame) this.frame.classList.toggle("adshrink-embed-fading", !on); }
  }

  // ---- The coordinator ------------------------------------------------------------
  class Continuer {
    constructor(adapter, opts) {
      this.adapter = adapter; this.opts = opts;
      this.embed = null; this.host = null; this.state = "idle";
      this.lead = opts.lead || 0.35; // seconds to aim ahead when seeking the real player
      this.stats = [];
    }
    log(m, x) { if (this.opts.debug) console.log("[AdShrink2]", m, x === undefined ? "" : x); }

    // Keep a warm, paused second player ready on watch pages, so an ad doesn't wait on a load.
    standby(player, videoId) {
      if (!videoId || !player) return;
      if (this.host !== player || !this.embed) {
        if (this.embed) this.embed.destroy();
        this.host = player;
        this.embed = new Embed(this.adapter, player, this.opts);
      }
      if (this.state === "idle") this.embed.load(videoId);
    }

    usable() { return this.embed && this.embed.frame && !this.embed.err; }

    // Priming: every so often, quietly move the hidden second player to where the viewer is,
    // play it silently for a moment and pause it there. Its player then has that part of the
    // video buffered, so when an ad hits it starts almost instantly instead of loading.
    // Playing (not just seeking) also gets any ad of the embed's own out of the way now,
    // hidden and muted, instead of when you need it. Costs a few seconds of video data.
    async prime(t) {
      const e = this.embed;
      if (this.state !== "idle" || this.priming || !e || !e.ready || e.err) return;
      if (this.primedAt && performance.now() - this.primedAt < (this.opts.primeEvery || 20000)) return;
      this.priming = true; this.primedAt = performance.now();
      try {
        e.setVolume(0);
        e.cmd("seekTo", [t, true]);
        e.cmd("playVideo");
        const t0 = now();
        // Wait until it's playing the video itself (any embed ad was skipped by AdShrink inside it).
        while (this.state === "idle" && now() - t0 < 20000) {
          if (e.playing() && Math.abs(e.time() - t) < 3) break;
          if (e.inAd()) e.setVolume(0);
          await sleep(100);
        }
        if (this.state === "idle") { e.cmd("pauseVideo"); e.setVolume(0); }
      } finally { this.priming = false; }
    }

    // An ad started while the viewer was at `t` seconds of the video.
    async begin(player, videoId, t, viewer) {
      this.standby(player, videoId);
      if (!this.usable()) return false;
      this.state = "covering"; this.viewer = viewer; this.startAt = now(); this.from = t; this.userPaused = false;
      const e = this.embed;
      // Wait for the embed to be ready (it usually already is), then play from t with sound.
      const t0 = now();
      while (!e.ready && !e.err && now() - t0 < 6000) await sleep(40);
      if (e.err || !e.ready) { this.log("embed unavailable", e.err); this.abort(); return false; }
      e.setVolume(viewer.muted ? 0 : viewer.volume);
      // Live streams: just play at the live edge. Otherwise, from exactly where you were.
      if (!viewer.live) e.cmd("seekTo", [t, true]);
      e.cmd("playVideo");
      this.setRate(viewer.rate || 1);
      const t1 = now();
      const atSpot = () => { const v = e.video(); return e.playing() && (!v || !v.seeking) && (viewer.live || Math.abs(e.time() - t) < 0.75); };
      while (!atSpot() && !e.err && now() - t1 < 8000) await sleep(20);
      if (e.err) { this.abort(); return false; }
      e.setVolume(viewer.muted ? 0 : viewer.volume);
      this.setRate(viewer.rate || 1);
      // Only show it once it's playing at the right spot, so a stale frame never flashes.
      e.show(true); e.fade(true);
      this.coverDelay = now() - this.startAt;
      this.log("covering, delay ms", Math.round(this.coverDelay));
      return true;
    }

    // Where the real video is drawn inside the player (the site keeps sizing it during ads).
    place(r) { if (this.embed && r) this.embed.place(r); }

    // Match the viewer's playback speed (1.5x stays 1.5x).
    setRate(r) {
      const e = this.embed; if (!e) return;
      const v = e.video();
      if (v) v.playbackRate = r; else e.cmd("setPlaybackRate", [r]);
    }

    // Mirror the viewer changing the volume during the ad.
    mirrorVolume(vol) {
      if (this.state !== "covering" || !this.usable() || !this.viewer) return;
      this.viewer.volume = vol;
      if (!this.viewer.muted) this.embed.setVolume(vol);
    }

    // Mirror the viewer pausing or resuming during the ad.
    mirrorPause(paused) {
      if (this.state !== "covering" || !this.usable()) return;
      this.userPaused = paused;
      this.embed.cmd(paused ? "pauseVideo" : "playVideo");
    }

    // The ad break ended: move the real player to where the embed is, then swap.
    async handoff(getMain) {
      if (this.state !== "covering" || !this.usable()) { this.abort(); return; }
      this.state = "handing-off";
      const e = this.embed, viewer = this.viewer, hs = now();
      let m = null, tries = 0, seekAsked = 0, seekLatency = 0;
      const deadline = hs + 9000;

      // 1. Wait for the site to put the real video back (not an ad, has a duration).
      while (now() < deadline) {
        m = getMain();
        if (m && m.readyState >= 1 && isFinite(m.duration) && m.duration > 0) break;
        await sleep(30);
      }
      if (!m) { this.finish(null, "no main video"); return; }
      m.muted = true;
      if (viewer.live) { if (m.paused) { try { await m.play(); } catch (x) {} } this.finish(m, "live"); return; }

      // 2. Seek it a little ahead of the embed (to cover seek time), then line them up.
      while (now() < deadline) {
        if (!seekAsked || (tries < 3 && m.readyState >= 3 && !m.seeking && Math.abs(m.currentTime - e.time()) > 0.6)) {
          tries++;
          const target = Math.min(e.time() + this.lead, m.duration - 0.5);
          seekAsked = now();
          m.currentTime = target;
          await waitFor(() => !m.seeking && m.readyState >= 3, 6000);
          seekLatency = (now() - seekAsked) / 1000;
          // Learn: next time aim ahead by about how long this seek took.
          this.lead = Math.max(0.15, Math.min(2.5, 0.6 * this.lead + 0.4 * (seekLatency + 0.1)));
        }
        // You paused during the ad: line up and stay paused, exactly where you stopped.
        if (this.userPaused) { m.pause(); if (Math.abs(m.currentTime - e.time()) > 0.05) { m.currentTime = e.time(); await waitFor(() => !m.seeking, 4000); } break; }
        if (m.paused && !m.ended) { try { await m.play(); } catch (x) {} }
        const d = m.currentTime - e.time(); // >0: real player is ahead of the embed
        if (Math.abs(d) <= 0.08) break;
        if (d > 0 && d < 3) {
          // Real player is ahead: hold it until the embed catches up.
          m.pause();
          await sleep(d * 1000);
          try { await m.play(); } catch (x) {}
          await waitFor(() => !m.paused && m.readyState >= 3, 1500);
          break;
        }
        if (tries >= 3) break; // good enough; swap rather than keep the viewer waiting
        await sleep(30);
      }
      this.finish(m, "ok", { seekLatency, tries, drift: m.currentTime - e.time() });
    }

    // Crossfade: real player's sound up, embed's down, embed fades out, then park it.
    async finish(m, why, extra) {
      const e = this.embed, viewer = this.viewer || { muted: false, volume: 1 };
      if (m) {
        const target = viewer.volume;
        m.muted = viewer.muted;
        if (!viewer.muted) m.volume = 0;
        e && e.fade(false);
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
          const k = i / steps;
          if (!viewer.muted) m.volume = target * k;
          e && e.setVolume((viewer.muted ? 0 : target) * (1 - k));
          await sleep(25);
        }
        m.volume = target;
      }
      if (e && e.frame) {
        e.cmd("pauseVideo"); e.setVolume(0);
        await sleep(200);
        e.show(false); e.fade(true);
      }
      const rec = Object.assign({ why, coverDelay: Math.round(this.coverDelay || 0), lead: +this.lead.toFixed(2) }, extra || {});
      this.stats.push(rec); this.last = rec;
      this.log("handoff", rec);
      this.state = "idle";
    }

    abort() {
      if (this.embed) { this.embed.cmd("pauseVideo"); this.embed.setVolume(0); this.embed.show(false); }
      this.state = "idle";
    }
  }

  function waitFor(cond, ms) {
    return new Promise((res) => {
      const t0 = now();
      const iv = setInterval(() => { if (cond() || now() - t0 > ms) { clearInterval(iv); res(); } }, 20);
    });
  }

  window.AdShrinkContinue = Continuer;
})();

// Site adapter for YouTube (web, mobile web and embeds).
// Every adapter answers the same questions, so new sites (Rumble, Twitch...) can be added
// as one new file in src/adapters/ without touching the engine in content.js.
(function () {
  const SKIP_SELECTORS = [
    ".ytp-skip-ad-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-slot button",
    ".ytp-ad-skip-button-container",
    ".ytp-skip-ad button",
    "button[class*='skip-ad']",
    "button[id^='skip-button']"
  ];

  const youtube = {
    name: "YouTube",
    matches: (host) => /(^|\.)youtube(-nocookie)?\.com$/.test(host),

    // The element that wraps the video and gets the "ad-showing" class during ads.
    getPlayer: (doc) => {
      doc = doc || document;
      return doc.querySelector("#movie_player.html5-video-player") || doc.querySelector(".html5-video-player");
    },

    isAdPlaying: (player) =>
      !!player && (player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting")),

    getVideo: (player) => player && player.querySelector("video.html5-main-video, video"),

    findSkipButton: (player) => {
      const scope = player || document;
      for (const sel of SKIP_SELECTORS) {
        const b = scope.querySelector(sel);
        if (b && b.offsetParent !== null && !b.disabled) return b;
      }
      return null;
    },

    // ---- Keep watching (AdShrink2) ----
    // Which video is open, on a normal watch page (null elsewhere, e.g. the home feed).
    getVideoId: () => {
      try {
        const u = new URL(location.href);
        if (u.pathname === "/watch") return u.searchParams.get("v");
        const m = u.pathname.match(/^\/(?:live|shorts)\/([\w-]{6,})/);
        return m ? m[1] : null;
      } catch (e) { return null; }
    },
    // Where the video should start if an ad plays before it (the &t= in a shared link).
    getStartTime: (doc) => {
      try {
        // YouTube's own start point first: signed in, it resumes where you left off (e.g. 11:41)
        // even with no t= in the link, so the twin must start there too.
        const info = youtube.getAdCues(doc);
        const id = new URL(location.href).searchParams.get("v");
        if (info && info.id && info.id === id && typeof info.startAt === "number" && info.startAt >= 0) return info.startAt;
      } catch (e) {}
      try {
        const t = new URL(location.href).searchParams.get("t") || "0";
        const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
        return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : 0;
      } catch (e) { return 0; }
    },
    // The twin: a hidden copy of this same watch page, starting at t. (YouTube's embeddable
    // player shows error 152 when it's put inside youtube.com, so the full watch page is used.)
    // Always with &t=, or a signed-in YouTube starts the copy where you last left off.
    // t = null: let YouTube pick the start (your resume spot, or 0). Used when loading a twin
    // ahead of time for a video you're about to open.
    twinUrl: (id, t) => `/watch?v=${encodeURIComponent(id)}` + (t == null ? "" : `&t=${Math.max(0, Math.floor(t))}s`),
    // The video the player has actually loaded (from YouTube's player data), or null if unknown.
    loadedVideoId: (doc) => { const i = youtube.getAdCues(doc); return i && i.id ? i.id : null; },
    // The video a link on the page points to (thumbnails, titles, the sidebar, search results).
    linkVideoId: (el) => {
      const a = el && el.closest && el.closest('a[href*="/watch?v="]');
      if (!a) return null;
      try { return new URL(a.href, location.href).searchParams.get("v"); } catch (e) { return null; }
    },
    // YouTube marks the player "paused-mode" only when playback is really paused
    // (not while one ad hands over to the next).
    isUserPaused: (player) => !!player && player.classList.contains("paused-mode"),
    twinVideo: (doc) => doc.querySelector("#movie_player video.html5-main-video") || doc.querySelector("#movie_player video"),
    // Where the player draws the video, in px inside the player. YouTube keeps setting this
    // as inline style on the <video> (also during ads, under AdShrink's own CSS), so it's the
    // layout your video would have right now.
    videoRect: (player) => {
      const v = player && player.querySelector("video.html5-main-video, video");
      if (!v) return null;
      const px = (x) => (x && /px$/.test(x) ? parseFloat(x) : NaN);
      const r = { left: px(v.style.left), top: px(v.style.top), width: px(v.style.width), height: px(v.style.height) };
      if ([r.left, r.top, r.width, r.height].every(isFinite) && r.width > 0) return r;
      const pr = player.getBoundingClientRect();
      return { left: 0, top: 0, width: pr.width, height: pr.height };
    },
    // When this video's ad breaks are scheduled (seconds), from YouTube's own player data.
    // The page bridge (src/page-bridge.js) reads it in the page's world and leaves it on <html>.
    getAdCues: (doc) => {
      doc = doc || document;
      try {
        doc.dispatchEvent(new Event("adshrink:getcues"));
        const d = JSON.parse(doc.documentElement.dataset.adshrinkCues || "null");
        return d && Array.isArray(d.cues) ? d : null;
      } catch (e) { return null; }
    },
    // True inside the twin that AdShrink2 made (so it doesn't start a twin of its own).
    isOurEmbed: () => window.name === "adshrink-twin" && window.top !== window
  };

  (window.AdShrinkAdapters = window.AdShrinkAdapters || []).push(youtube);
})();

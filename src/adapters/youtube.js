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
  const EMBED_PARAMS = "enablejsapi=1&autoplay=0&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&rel=0&adshrink=standby";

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
    getStartTime: () => {
      try {
        const t = new URL(location.href).searchParams.get("t") || "0";
        const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
        return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : 0;
      } catch (e) { return 0; }
    },
    // YouTube's own embedded player for the same video, loaded paused and ready.
    // source "youtube": same origin as the page, so sound can autoplay and we can read
    // its exact time. "nocookie": the privacy embed (no watch history), API-only.
    embedUrl: (id, o) => {
      const host = o.source === "nocookie" ? "https://www.youtube-nocookie.com" : location.origin;
      return `${host}/embed/${encodeURIComponent(id)}?${EMBED_PARAMS}&origin=${encodeURIComponent(o.origin)}`;
    },
    embedVideo: (doc) => doc.querySelector("video.html5-main-video, video"),
    // True inside the standby embed that AdShrink2 made (so it doesn't start its own).
    isOurEmbed: () => /[?&]adshrink=standby\b/.test(location.search)
  };

  (window.AdShrinkAdapters = window.AdShrinkAdapters || []).push(youtube);
})();

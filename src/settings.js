// Shared settings for the content script and the popup.
// Works in Chrome, Opera, Edge, Brave (chrome.*) and Firefox (browser.* also exposes chrome.*).
(function (root) {
  const DEFAULTS = {
    enabled: true,
    shrink: true,
    size: "small",          // small | medium
    corner: "bottom-right", // bottom-right | bottom-left | top-right | top-left
    mute: true,
    music: false,
    autoSkip: true,
    fastForward: false,     // speed through ads that can't be skipped yet
    keepWatching: true,     // AdShrink2: keep your video playing during the ad
    warmStandby: true,
    prime: true,            // keep the second player buffered near where you are (instant start)      // keep a paused second player ready so ads don't wait on a load
    embedSource: "youtube", // youtube (same origin, best) | nocookie (privacy embed)
    showStats: true         // test builds: show cover time and handoff accuracy after each ad
  };
  const STATS = { adsShrunk: 0, adsSkipped: 0, secondsShrunk: 0 };
  const api = root.chrome || root.browser;

  function get(defaults, area) {
    return new Promise((resolve) => {
      try {
        api.storage[area].get(defaults, (v) => resolve(Object.assign({}, defaults, v || {})));
      } catch (e) {
        resolve(Object.assign({}, defaults));
      }
    });
  }

  root.AdShrinkSettings = {
    DEFAULTS,
    STATS,
    load: () => get(DEFAULTS, "sync"),
    save: (patch) => new Promise((r) => { try { api.storage.sync.set(patch, r); } catch (e) { r(); } }),
    loadStats: () => get(STATS, "local"),
    saveStats: (s) => new Promise((r) => { try { api.storage.local.set(s, r); } catch (e) { r(); } }),
    onChange: (fn) => { try { api.storage.onChanged.addListener((changes, area) => { if (area === "sync") fn(changes); }); } catch (e) {} }
  };
})(typeof window !== "undefined" ? window : self);

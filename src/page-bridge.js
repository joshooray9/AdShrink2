// Runs in the page's own JavaScript world (not the extension's), where YouTube's player
// lives. Its only job: tell AdShrink2 when this video's ad breaks are scheduled, and where
// the video will start (your resume spot).
// YouTube lists them ahead of time in the player response ("adPlacements"), e.g. 1:14, 3:55.
// AdShrink2 uses that to let its hidden twin get through each break well before you reach it.
// Nothing is sent anywhere: the answer is written onto the page's <html> element for the
// extension to read.
(function () {
  function cues() {
    let pr = null;
    try { const p = document.getElementById("movie_player"); pr = p && p.getPlayerResponse && p.getPlayerResponse(); } catch (e) {}
    if (!pr) pr = window.ytInitialPlayerResponse || null;
    const id = pr && pr.videoDetails && pr.videoDetails.videoId;
    const list = ((pr && pr.adPlacements) || [])
      .map((a) => a && a.adPlacementRenderer && a.adPlacementRenderer.config && a.adPlacementRenderer.config.adPlacementConfig)
      .filter((c) => c && c.kind === "AD_PLACEMENT_KIND_MILLISECONDS" && c.adTimeOffset)
      .map((c) => +c.adTimeOffset.offsetStartMilliseconds / 1000)
      .filter((x) => isFinite(x) && x > 0)
      .sort((a, b) => a - b);
    const hasStart = ((pr && pr.adPlacements) || []).some((a) => {
      const c = a && a.adPlacementRenderer && a.adPlacementRenderer.config && a.adPlacementRenderer.config.adPlacementConfig;
      return c && c.kind === "AD_PLACEMENT_KIND_START";
    });
    // Where YouTube will start this video: your saved "resume" spot when signed in, or the link's t=.
    let startAt = null;
    try {
      const ss = pr && pr.playerConfig && pr.playerConfig.playbackStartConfig && pr.playerConfig.playbackStartConfig.startSeconds;
      if (ss !== undefined && isFinite(+ss)) startAt = +ss;
    } catch (e) {}
    return { id: id || null, cues: list, start: hasStart, startAt };
  }
  // Inside AdShrink2's hidden twin only: while the twin sits through its OWN ad (played muted at
  // 16x so it's out of the way fast), ask for the lowest quality, so the ad downloads fast enough
  // to really play at 16x. (Nobody sees the twin's ad.) Normal quality comes back when it ends,
  // and the twin always jumps to your spot before it's shown, so it fetches your video fresh.
  if (window.name === "adshrink-twin" && window.top !== window) {
    let low = false;
    const check = () => {
      const p = document.getElementById("movie_player");
      if (!p || typeof p.setPlaybackQualityRange !== "function") return;
      const ad = p.classList.contains("ad-showing") || p.classList.contains("ad-interrupting");
      try {
        if (ad && !low) { p.setPlaybackQualityRange("tiny", "tiny"); low = true; }
        else if (!ad && low) { p.setPlaybackQualityRange("auto", "auto"); low = false; }
      } catch (e) {}
    };
    let watched = null;
    const mo = new MutationObserver(check);
    setInterval(() => {
      const p = document.getElementById("movie_player");
      if (p && p !== watched) { mo.disconnect(); mo.observe(p, { attributes: true, attributeFilter: ["class"] }); watched = p; }
      check();
    }, 250);
  }

  document.addEventListener("adshrink:getcues", () => {
    try { document.documentElement.dataset.adshrinkCues = JSON.stringify(cues()); } catch (e) {}
  });
})();

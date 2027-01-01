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
  document.addEventListener("adshrink:getcues", () => {
    try { document.documentElement.dataset.adshrinkCues = JSON.stringify(cues()); } catch (e) {}
  });
})();

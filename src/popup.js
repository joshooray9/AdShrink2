(function () {
  const S = window.AdShrinkSettings;
  const keys = Object.keys(S.DEFAULTS);
  const $ = (id) => document.getElementById(id);

  S.load().then((cfg) => {
    for (const k of keys) {
      const el = $(k);
      if (!el) continue;
      if (el.type === "checkbox") el.checked = !!cfg[k]; else el.value = cfg[k];
      el.addEventListener("change", () => {
        S.save({ [k]: el.type === "checkbox" ? el.checked : el.value });
        if (k === "enabled") document.body.classList.toggle("off", !el.checked);
      });
    }
    document.body.classList.toggle("off", !cfg.enabled);
  });

  S.loadStats().then((st) => {
    $("adsShrunk").textContent = st.adsShrunk;
    $("adsSkipped").textContent = st.adsSkipped;
    $("minutes").textContent = Math.round(st.secondsShrunk / 60);
  });
})();

// A soft, generated chord pad that plays while an ad is shrunk.
// Made with Web Audio, so there are no audio files to ship and nothing to license.
(function () {
  const CHORDS = [
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [220.0, 261.63, 329.63, 392.0],  // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [196.0, 246.94, 293.66, 392.0]   // G
  ];
  let ctx = null, master = null, timer = null, step = 0, voices = [];

  function playChord() {
    const now = ctx.currentTime;
    voices.forEach((v) => { v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, 0.6); v.o.stop(now + 3); });
    voices = CHORDS[step++ % CHORDS.length].map((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = i === 0 ? "sine" : "triangle";
      o.frequency.value = f / (i === 0 ? 2 : 1);
      o.detune.value = (Math.random() - 0.5) * 8;
      g.gain.value = 0;
      g.gain.setTargetAtTime(i === 0 ? 0.5 : 0.22, now, 0.8);
      o.connect(g).connect(master);
      o.start(now);
      return { o, g };
    });
  }

  window.AdShrinkMusic = {
    start() {
      if (timer) return;
      try {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === "suspended") ctx.resume();
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass"; lp.frequency.value = 900;
        master = ctx.createGain(); master.gain.value = 0.06;
        master.connect(lp).connect(ctx.destination);
        playChord();
        timer = setInterval(playChord, 4000);
      } catch (e) { /* audio not allowed yet: stay silent */ }
    },
    stop() {
      clearInterval(timer); timer = null;
      if (!ctx || !master) return;
      const now = ctx.currentTime, m = master;
      m.gain.setTargetAtTime(0, now, 0.3);
      voices.forEach((v) => v.o.stop(now + 1.5));
      voices = [];
      setTimeout(() => m.disconnect(), 1600);
    }
  };
})();

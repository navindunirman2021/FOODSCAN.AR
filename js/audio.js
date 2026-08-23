/* =========================================================
   audio.js
   Synthesises short UI tones with the Web Audio API instead of
   shipping an external sound file — zero licensing risk, zero
   extra network weight, still satisfies the "appropriate audio"
   technical requirement.
   ========================================================= */

window.FoodAudio = (function () {
  let ctx = null;

  function ensureCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  /** Short confirmation blip — used on marker-found / model-placed. */
  function beep(freq = 880, duration = 0.09) {
    try {
      const c = ensureCtx();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, c.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
      osc.connect(gain).connect(c.destination);
      osc.start();
      osc.stop(c.currentTime + duration + 0.02);
    } catch (e) {
      /* audio is a progressive enhancement — never block the app on it */
    }
  }

  /** Two-note "scanner" chirp for a successful detection. */
  function scanChirp() {
    beep(660, 0.06);
    setTimeout(() => beep(990, 0.08), 70);
  }

  return { beep, scanChirp };
})();

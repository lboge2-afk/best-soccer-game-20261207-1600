// WebAudio sound effects — oscillators and filtered noise only, no audio files.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let noiseBuf = null;

  function ensure() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq0, freq1, dur, type, gain) {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noise(dur, gain, freq) {
    const c = ensure();
    if (!c || muted) return;
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  return {
    ensure,
    setMuted(m) { muted = m; },
    isMuted() { return muted; },
    kick() { tone(160, 55, 0.09, 'sine', 0.5); },
    click() { tone(900, 700, 0.05, 'square', 0.12); },
    tackle() { noise(0.12, 0.2, 400); },
    save() { tone(300, 140, 0.12, 'triangle', 0.3); },
    cheer() { noise(1.6, 0.5, 900); tone(520, 780, 0.5, 'sine', 0.08); },
    whistle(long) {
      const c = ensure();
      if (!c || muted) return;
      const blast = (start, dur) => {
        const o = c.createOscillator();
        const g = c.createGain();
        const lfo = c.createOscillator();
        const lg = c.createGain();
        o.type = 'square';
        o.frequency.value = 2350;
        lfo.type = 'sine';
        lfo.frequency.value = 30;
        lg.gain.value = 120;
        lfo.connect(lg).connect(o.frequency);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
        g.gain.setValueAtTime(0.16, start + dur - 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        o.connect(g).connect(c.destination);
        o.start(start); lfo.start(start);
        o.stop(start + dur + 0.02); lfo.stop(start + dur + 0.02);
      };
      const t = c.currentTime;
      blast(t, 0.4);
      if (long) { blast(t + 0.5, 0.4); blast(t + 1.0, 0.7); }
    },
  };
}

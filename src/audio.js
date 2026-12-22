// Procedural Web Audio sound engine: interface sounds, combat, construction and ambient music.
// No external audio files are used; every sound is synthesised in the browser.
export class Sound {
  constructor() {
    this.ctx = null; this.master = null; this.sfxGain = null; this.musGain = null; this.ambGain = null;
    this.enabled = true; this.vol = 0.7; this.musicVol = 0.35; this.ambVol = 0.4;
    this.musicTimer = null; this.ambNodes = []; this.ambTheme = null; this.step = 0; this.lastPlay = {};
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.enabled ? this.vol : 0; this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 1; this.sfxGain.connect(this.master);
      this.musGain = this.ctx.createGain(); this.musGain.gain.value = this.musicVol; this.musGain.connect(this.master);
      this.ambGain = this.ctx.createGain(); this.ambGain.gain.value = 0; this.ambGain.connect(this.master);
      this.noiseBuf = this._makeNoise();
    } catch (e) { this.ctx = null; }
  }
  _makeNoise() {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  setVolumes(v, music, amb) {
    this.vol = v; this.musicVol = music; this.ambVol = amb;
    if (!this.ctx) return;
    this.master.gain.value = this.enabled ? this.vol : 0;
    this.musGain.gain.value = this.musicVol;
    this.ambGain.gain.value = this.ambTheme ? this.ambVol : 0;
  }
  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.value = on ? this.vol : 0; }

  // ---------- primitive voices ----------
  tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0, dest = null) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.03);
  }
  noise(dur, gain = 0.2, freq = 1200, q = 0.8, type = 'bandpass', slideTo = null, delay = 0, dest = null) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.sfxGain);
    s.start(t); s.stop(t + dur + 0.03);
  }

  // ---------- named sound effects ----------
  play(name) {
    if (!this.ctx || !this.enabled) return;
    const now = performance.now();
    if (this.lastPlay[name] && now - this.lastPlay[name] < (name === 'chop' || name === 'mine' || name === 'hit' ? 90 : 30)) return;
    this.lastPlay[name] = now;
    switch (name) {
      case 'click': this.tone(620, 0.05, 'triangle', 0.12, 420); break;
      case 'select': this.tone(520, 0.07, 'triangle', 0.12, 660); this.tone(780, 0.06, 'sine', 0.07, null, 0.04); break;
      case 'command': this.tone(440, 0.08, 'square', 0.06, 560); this.tone(660, 0.09, 'triangle', 0.09, null, 0.05); break;
      case 'error': this.tone(180, 0.16, 'sawtooth', 0.1, 120); break;
      case 'chop': this.noise(0.08, 0.16, 900, 1.4); this.tone(170, 0.07, 'square', 0.05, 90); break;
      case 'mine': this.tone(980, 0.07, 'triangle', 0.07, 760); this.noise(0.05, 0.07, 2600, 2); break;
      case 'build': this.tone(220, 0.08, 'square', 0.05, 180); this.noise(0.09, 0.12, 420, 1.2); break;
      case 'hit': this.noise(0.07, 0.1, 500, 1.2); this.tone(110, 0.08, 'square', 0.06, 70); break;
      case 'sword': this.noise(0.09, 0.13, 2400, 3.5, 'bandpass'); this.tone(1250, 0.07, 'triangle', 0.05, 800); break;
      case 'arrow': this.noise(0.11, 0.08, 1800, 2.4, 'highpass', 4200); break;
      case 'gather_food': this.tone(330, 0.06, 'sine', 0.08, 392); break;
      case 'gather_wood': this.noise(0.07, 0.1, 700, 1.2); break;
      case 'gather_gold': this.tone(1180, 0.06, 'sine', 0.07, 1320); break;
      case 'gather_stone': this.noise(0.07, 0.1, 300, 1.1); break;
      case 'drop': this.tone(500, 0.07, 'triangle', 0.08, 700); break;
      case 'train_done': this.tone(523, 0.12, 'triangle', 0.12); this.tone(659, 0.12, 'triangle', 0.12, null, 0.1); this.tone(784, 0.18, 'triangle', 0.12, null, 0.2); break;
      case 'research_done': this.tone(440, 0.14, 'sine', 0.12); this.tone(554, 0.14, 'sine', 0.12, null, 0.11); this.tone(659, 0.22, 'sine', 0.12, null, 0.22); break;
      case 'age_up': [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.13, null, i * 0.13)); break;
      case 'destroy': this.noise(0.5, 0.3, 320, 0.7, 'lowpass', 60); this.tone(90, 0.5, 'sawtooth', 0.16, 38); break;
      case 'alert': this.tone(740, 0.1, 'square', 0.09, 620); this.tone(740, 0.12, 'square', 0.09, 620, 0.14); break;
      case 'place': this.noise(0.09, 0.13, 500, 1.2); this.tone(196, 0.1, 'triangle', 0.1, 147); break;
      case 'horn': this.tone(196, 0.5, 'sawtooth', 0.07, 220); this.tone(294, 0.5, 'sawtooth', 0.05, 330, 0.05); break;
      case 'bell': this.tone(784, 0.55, 'sine', 0.16, 740); this.tone(1175, 0.45, 'triangle', 0.07, 1120, 0.01); this.tone(1568, 0.32, 'sine', 0.045, 1500, 0.02); break;
      case 'victory': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.13, null, i * 0.16)); break;
      case 'defeat': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.13, null, i * 0.2)); break;
      case 'diplo': this.tone(660, 0.1, 'sine', 0.1); this.tone(880, 0.14, 'sine', 0.1, null, 0.1); break;
    }
  }

  // ---------- ambient soundscape + music ----------
  startAmbient(theme = 'grass') {
    if (!this.ctx) return;
    this.stopAmbient();
    this.ambTheme = theme;
    const t = this.ctx.currentTime;
    // wind / forest noise bed
    const bed = this.ctx.createBufferSource(); bed.buffer = this.noiseBuf; bed.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = theme === 'water' ? 900 : 520; f.Q.value = 0.4;
    const g = this.ctx.createGain(); g.gain.value = theme === 'water' ? 0.22 : 0.14;
    bed.connect(f); f.connect(g); g.connect(this.ambGain);
    // slow swell
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lg = this.ctx.createGain(); lg.gain.value = 0.07; lfo.connect(lg); lg.connect(g.gain);
    bed.start(); lfo.start();
    this.ambNodes.push(bed, lfo);
    this.ambGain.gain.cancelScheduledValues(t);
    this.ambGain.gain.setValueAtTime(0, t); this.ambGain.gain.linearRampToValueAtTime(this.ambVol, t + 2.5);
    // sparse bird / water calls
    clearInterval(this.ambTimer);
    this.ambTimer = setInterval(() => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running' || !this.ambTheme) return;
      if (Math.random() < 0.55) {
        if (theme === 'water') { this.noise(0.5, 0.05, 700, 0.6, 'lowpass', 300, 0, this.ambGain); }
        else {
          const base = 1900 + Math.random() * 1400;
          this.tone(base, 0.09, 'sine', 0.035, base * 1.25, 0, this.ambGain);
          this.tone(base * 1.2, 0.08, 'sine', 0.028, base, 0.11, this.ambGain);
        }
      }
    }, 2600);
  }
  stopAmbient() {
    this.ambTheme = null;
    clearInterval(this.ambTimer);
    for (const n of this.ambNodes) { try { n.stop(); } catch (e) { /* already stopped */ } }
    this.ambNodes = [];
    if (this.ctx && this.ambGain) this.ambGain.gain.value = 0;
  }
  // Modal original soundtrack: a slow drifting pentatonic theme on plucked strings and a soft drone.
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
    const chords = [[110, 164.81, 220], [98, 146.83, 196], [130.81, 196, 261.63], [87.31, 130.81, 174.61]];
    this.musicTimer = setInterval(() => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime, step = this.step++;
      if (step % 8 === 0) {
        const ch = chords[Math.floor(step / 8) % chords.length];
        for (const fr of ch) {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = 'sine'; o.frequency.value = fr;
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 1.2);
          g.gain.linearRampToValueAtTime(0.035, t + 3.4); g.gain.linearRampToValueAtTime(0, t + 4.6);
          o.connect(g); g.connect(this.musGain); o.start(t); o.stop(t + 4.7);
        }
      }
      if (Math.random() < 0.72) {
        const f = scale[Math.floor(Math.random() * scale.length)];
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = 'triangle'; o.frequency.value = f * (Math.random() < 0.25 ? 2 : 1);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
        o.connect(g); g.connect(this.musGain); o.start(t); o.stop(t + 1.0);
      }
    }, 620);
  }
  stopMusic() { clearInterval(this.musicTimer); this.musicTimer = null; }
}

// All sound is synthesised: the clack of balls, and a small walking-bass band.
export class Sound {
  private ac: AudioContext | null = null;
  private out!: GainNode; private music!: GainNode; private noise!: AudioBuffer;
  private next = 0; private beat = 0; muted = false; heat = 0;

  start() {
    if (this.ac) { void this.ac.resume(); return; }
    const ac = (this.ac = new AudioContext());
    const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
    this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.8; this.out.connect(comp);
    this.music = ac.createGain(); this.music.gain.value = 0.32; this.music.connect(this.out);
    this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = ac.currentTime + 0.1;
    setInterval(() => this.band(), 60);
  }
  mute(m: boolean) { this.muted = m; if (this.ac) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ac.currentTime, 0.02); }

  private tone(f0: number, f1: number, len: number, vol: number, type: OscillatorType = "sine", at = 0, bus: GainNode = this.out) {
    if (!this.ac) return;
    const t = this.ac.currentTime + at, o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.02);
  }
  private hiss(freq: number, q: number, len: number, vol: number, type: BiquadFilterType = "bandpass", at = 0, bus: GainNode = this.out) {
    if (!this.ac) return;
    const t = this.ac.currentTime + at, s = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), g = this.ac.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * 0.5, len + 0.02);
  }

  clack(v: number) { const k = Math.min(1, v / 22); this.tone(2100 + k * 700, 1500, 0.05, 0.1 + k * 0.4, "triangle"); this.hiss(3800, 1.2, 0.035, 0.08 + k * 0.4); if (k > 0.6) this.tone(190, 60, 0.14, 0.35); }
  rail(v: number) { const k = Math.min(1, v / 25); this.tone(140, 70, 0.1, 0.08 + k * 0.28); this.hiss(500, 0.8, 0.05, k * 0.2); }
  bumper() { this.tone(520, 1050, 0.13, 0.28, "square"); this.tone(1040, 1600, 0.2, 0.12); }
  shot(p: number) { this.hiss(1800, 0.7, 0.05, 0.2 + p * 0.5); this.tone(320, 110, 0.08, 0.2 + p * 0.4, "triangle"); }
  sink(chain: number) {
    this.tone(210, 55, 0.35, 0.5); this.hiss(300, 0.7, 0.3, 0.3, "lowpass");
    const n = [523, 659, 784, 1047, 1319, 1568][Math.min(5, chain)]; [1, 1.5, 2].forEach((m, i) => this.tone(n * m, n * m, 0.3, 0.15, "triangle", 0.07 + i * 0.06));
  }
  scratch() { [330, 262, 208, 156].forEach((f, i) => this.tone(f, f * 0.94, 0.26, 0.24, "sawtooth", i * 0.12)); }
  boom() { this.tone(130, 26, 0.65, 0.95); this.hiss(420, 0.4, 0.55, 0.9, "lowpass"); this.hiss(2400, 0.5, 0.16, 0.3); }
  zap() { this.tone(2400, 280, 0.12, 0.18, "sawtooth"); this.hiss(5200, 2, 0.1, 0.2); }
  ko() { this.tone(520, 130, 0.2, 0.25, "square"); this.hiss(1400, 0.7, 0.14, 0.32); }
  hurt() { this.tone(240, 70, 0.4, 0.5, "sawtooth"); this.hiss(700, 0.7, 0.22, 0.45); }
  block() { this.tone(1500, 1350, 0.26, 0.24, "square"); this.tone(2250, 2100, 0.36, 0.14); }
  spit() { this.hiss(900, 0.8, 0.28, 0.4); this.tone(420, 150, 0.22, 0.16, "sawtooth"); }
  lunge() { this.tone(110, 320, 0.16, 0.28, "sawtooth"); }
  heal() { [523, 659, 988].forEach((f, i) => this.tone(f, f, 0.3, 0.15, "sine", i * 0.07)); }
  buy() { this.hiss(6200, 3, 0.05, 0.3); this.tone(1320, 1320, 0.1, 0.2, "square"); this.tone(1760, 1760, 0.28, 0.2, "square", 0.08); }
  again() { this.tone(660, 660, 0.1, 0.16, "triangle"); this.tone(880, 880, 0.22, 0.18, "triangle", 0.09); }
  win() { [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.42, 0.22, "triangle", i * 0.1)); }
  lose() { [311, 294, 277, 196].forEach((f, i) => this.tone(f, f * 0.98, 0.65, 0.24, "sawtooth", i * 0.28)); }
  click() { this.tone(900, 700, 0.04, 0.14, "triangle"); }

  /** A minor blues in swing time. Bosses push the tempo. */
  private band() {
    const ac = this.ac!; if (ac.state !== "running") { this.next = ac.currentTime + 0.1; return; }
    while (this.next < ac.currentTime + 0.18) {
      const len = 60 / (104 + this.heat * 22), at = Math.max(0, this.next - ac.currentTime), bar = Math.floor(this.beat / 4), q = this.beat % 4;
      const root = [0, 0, 0, 0, 5, 5, 0, 0, 8, 7, 0, 7][bar % 12], walk = [[0, 3, 7, 10], [12, 10, 7, 3], [0, 7, 6, 5], [0, 3, 5, 6]][bar % 4][q];
      const f = 55 * Math.pow(2, (root + walk) / 12);
      this.tone(f * 1.01, f, 0.34, 0.75, "triangle", at, this.music); this.tone(f * 2, f * 2, 0.12, 0.1, "sine", at, this.music);
      this.hiss(8200, 0.8, q % 2 ? 0.13 : 0.05, q % 2 ? 0.2 : 0.09, "highpass", at, this.music);
      if (q % 2) this.hiss(8200, 0.8, 0.04, 0.09, "highpass", at + len * 0.66, this.music);
      if ((bar % 2 === 0 && q === 1) || (bar % 4 === 3 && q === 2)) for (const n of [3, 7, 10]) this.tone(220 * Math.pow(2, (root + n) / 12), 220 * Math.pow(2, (root + n) / 12), 0.6, 0.085, "sine", at + len * 0.66, this.music);
      this.next += len; this.beat++;
    }
  }
}

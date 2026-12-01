import type { SpellId } from './Spells';

/** Synthesised Web Audio SFX + ambience. No external files. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private ambient: GainNode | null = null;
  private drone: OscillatorNode[] = [];
  private droneGain: GainNode | null = null;
  private shieldOsc: OscillatorNode | null = null;
  private shieldGain: GainNode | null = null;
  volume = 0.7;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    this.startAmbience();
  }

  private get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  private env(g: GainNode, t: number, a: number, peak: number, d: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private noiseBurst(t: number, dur: number, freq: number, q: number, peak: number, type: BiquadFilterType = 'bandpass', sweepTo?: number): void {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g, t, 0.005, peak, dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private tone(t: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number, attack = 0.005): void {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, attack, peak, dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + attack + 0.05);
  }

  cast(id: SpellId): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    switch (id) {
      case 'stupefy':
        this.tone(t, 'sawtooth', 900, 220, 0.16, 0.12);
        this.noiseBurst(t, 0.18, 2500, 1.5, 0.25, 'bandpass', 600);
        break;
      case 'incendio':
        this.noiseBurst(t, 0.45, 400, 0.8, 0.45, 'lowpass', 2400);
        this.tone(t, 'triangle', 160, 90, 0.35, 0.12);
        break;
      case 'glacius':
        this.tone(t, 'sine', 1800, 2600, 0.25, 0.08);
        this.tone(t + 0.02, 'sine', 2400, 3400, 0.2, 0.05);
        this.noiseBurst(t, 0.25, 6000, 3, 0.18, 'highpass');
        break;
      case 'bombarda':
        this.tone(t, 'sawtooth', 220, 60, 0.5, 0.18, 0.02);
        this.noiseBurst(t, 0.5, 800, 1, 0.3, 'bandpass', 200);
        break;
      default:
        this.tone(t, 'square', 300, 120, 0.2, 0.05);
        this.noiseBurst(t, 0.2, 1200, 2, 0.12);
    }
  }

  enemyCast(boss: boolean): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sawtooth', boss ? 140 : 320, boss ? 70 : 110, 0.3, boss ? 0.14 : 0.07);
    this.noiseBurst(t, 0.25, boss ? 500 : 1400, 2, 0.12);
  }

  impact(big: boolean): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (big) {
      this.tone(t, 'sine', 120, 30, 0.7, 0.5, 0.005);
      this.noiseBurst(t, 0.9, 1800, 0.5, 0.6, 'lowpass', 120);
    } else {
      this.noiseBurst(t, 0.12, 1800, 1, 0.2, 'bandpass', 500);
      this.tone(t, 'triangle', 300, 120, 0.1, 0.06);
    }
  }

  hitEnemy(crit: boolean): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'square', crit ? 1400 : 900, crit ? 1800 : 700, 0.06, 0.05);
  }

  enemyDie(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sawtooth', 260, 50, 0.6, 0.1);
    this.noiseBurst(t, 0.5, 900, 1, 0.15, 'lowpass', 200);
  }

  hurt(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 180, 70, 0.25, 0.35);
    this.noiseBurst(t, 0.15, 600, 1, 0.25, 'lowpass');
  }

  footstep(): void {
    if (!this.ready || !this.ctx) return;
    this.noiseBurst(this.ctx.currentTime, 0.07, 500 + Math.random() * 300, 1.2, 0.05, 'lowpass');
  }

  dash(): void {
    if (!this.ready || !this.ctx) return;
    this.noiseBurst(this.ctx.currentTime, 0.25, 600, 1, 0.2, 'bandpass', 2400);
  }

  parry(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 1200, 2400, 0.3, 0.2);
    this.tone(t + 0.04, 'sine', 1800, 3600, 0.3, 0.12);
  }

  block(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 600, 400, 0.18, 0.12);
    this.noiseBurst(t, 0.1, 3000, 2, 0.1);
  }

  setShield(on: boolean): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (on && !this.shieldOsc) {
      this.shieldOsc = this.ctx.createOscillator();
      this.shieldOsc.type = 'sine';
      this.shieldOsc.frequency.value = 220;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 6;
      const lfoG = this.ctx.createGain();
      lfoG.gain.value = 8;
      lfo.connect(lfoG).connect(this.shieldOsc.frequency);
      lfo.start();
      this.shieldGain = this.ctx.createGain();
      this.shieldGain.gain.setValueAtTime(0.0001, t);
      this.shieldGain.gain.exponentialRampToValueAtTime(0.06, t + 0.08);
      this.shieldOsc.connect(this.shieldGain).connect(this.master);
      this.shieldOsc.start();
      this.shieldOsc.onended = () => lfo.stop();
    } else if (!on && this.shieldOsc && this.shieldGain) {
      this.shieldGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      this.shieldOsc.stop(t + 0.12);
      this.shieldOsc = null;
      this.shieldGain = null;
    }
  }

  heal(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.07, 'sine', f, f * 1.01, 0.4, 0.07));
  }

  patronus(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(t + i * 0.05, 'triangle', f, f, 1.2, 0.08, 0.05));
    this.noiseBurst(t, 1.4, 4000, 0.7, 0.2, 'highpass');
  }

  levelUp(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(t + i * 0.09, 'triangle', f, f, 0.5, 0.09));
  }

  quest(): void {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    [440, 554, 659].forEach((f, i) => this.tone(t + i * 0.12, 'sine', f, f, 0.6, 0.08));
  }

  ui(): void {
    if (!this.ready || !this.ctx) return;
    this.tone(this.ctx.currentTime, 'sine', 880, 990, 0.06, 0.04);
  }

  private startAmbience(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // night wind
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 200;
    lfo.connect(lfoG).connect(f.frequency);
    this.ambient = this.ctx.createGain();
    this.ambient.gain.setValueAtTime(0.0001, t);
    this.ambient.gain.exponentialRampToValueAtTime(0.09, t + 3);
    src.connect(f).connect(this.ambient).connect(this.master);
    src.start();
    lfo.start();
    // minor drone pad (intensifies during combat / boss)
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.015;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    for (const fr of [55, 65.4, 82.4, 110.2]) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.detune.value = (Math.random() - 0.5) * 12;
      o.connect(lp);
      o.start();
      this.drone.push(o);
    }
    lp.connect(this.droneGain).connect(this.master);
  }

  setTension(v: number): void {
    if (!this.ctx || !this.droneGain) return;
    this.droneGain.gain.setTargetAtTime(0.012 + v * 0.05, this.ctx.currentTime, 0.8);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}

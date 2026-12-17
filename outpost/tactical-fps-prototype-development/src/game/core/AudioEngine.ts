import type { SkinRarity, WeaponId } from '../types';

/**
 * Tactical Web Audio synthesizer engineered for heavy, dry, realistic ballistics,
 * mechanical foley, brass shell drops, and grounded low-end impact cues.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private driveCurve: Float32Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.55;
  private muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 10;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;

      this.compressor.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.6);
      this.driveCurve = this.createSoftClipCurve(256, 2.8);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  private get outNode(): AudioNode | null {
    return this.compressor ?? this.master;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Subtle pink/brown weighting mixed with white transients for realistic ballistic grit
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.18 * white) / 1.18;
      data[i] = white * 0.72 + last * 0.48;
    }
    return buf;
  }

  private createSoftClipCurve(samples: number, amount: number): Float32Array<ArrayBuffer> {
    const buf = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
    const curve = new Float32Array(buf);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
    }
    return curve;
  }

  private playNoise(
    duration: number,
    gainPeak: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q = 1,
    delay = 0,
    saturated = false
  ): void {
    const out = this.outNode;
    if (!this.ctx || !out || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(35, freqEnd), now + duration);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    if (saturated && this.driveCurve) {
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.driveCurve;
      filter.connect(shaper);
      shaper.connect(gain);
    } else {
      filter.connect(gain);
    }
    gain.connect(out);
    src.start(now, Math.random() * 0.35, duration + 0.03);
  }

  private playTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    delay = 0,
    lowpassHz = 4500
  ): void {
    const out = this.outNode;
    if (!this.ctx || !out || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpassHz;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playShellCasing(delay: number, atten = 1, heavy = false): void {
    if (atten < 0.65) return;
    const base = heavy ? 2950 : 3550;
    const j = 0.9 + Math.random() * 0.22;
    this.playTone('sine', base * j, base * 0.88 * j, 0.018, 0.035 * atten, delay, 6000);
    this.playTone('triangle', base * 1.15 * j, base * 0.96 * j, 0.015, 0.025 * atten, delay + 0.075, 5500);
    this.playNoise(0.014, 0.03 * atten, 'highpass', 3200, 1800, 2.5, delay);
  }

  public playShot(weapon: WeaponId, distanceAtten = 1): void {
    const a = Math.max(0.04, Math.min(1, distanceAtten));
    if (a <= 0.04) return;
    const j = 0.95 + Math.random() * 0.1;

    switch (weapon) {
      case 'glock18':
        // Crisp 9mm dry pop + slide clack + casing
        this.playNoise(0.055, 0.42 * a, 'bandpass', 2100 * j, 720, 0.9, 0, true);
        this.playTone('triangle', 195 * j, 52, 0.075, 0.34 * a, 0, 900);
        this.playNoise(0.18, 0.14 * a, 'lowpass', 780, 170, 0.7, 0.012);
        this.playNoise(0.022, 0.09 * a, 'highpass', 2400, 1500, 1.8, 0.024); // Slide snap
        this.playShellCasing(0.24 + Math.random() * 0.08, a, false);
        break;

      case 'deagle':
        // Heavy .50 AE concussive bark + steel frame slam + canyon echo + heavy casing
        this.playNoise(0.11, 0.64 * a, 'lowpass', 3200 * j, 340, 0.75, 0, true);
        this.playTone('sawtooth', 160 * j, 36, 0.16, 0.48 * a, 0, 720);
        this.playNoise(0.45, 0.25 * a, 'bandpass', 640, 135, 0.6, 0.018);
        this.playNoise(0.03, 0.11 * a, 'bandpass', 2200, 1100, 2, 0.032);
        this.playShellCasing(0.32 + Math.random() * 0.09, a, true);
        break;

      case 'mp9':
        // Tight high-RPM submachine mechanical burst + crisp bolt chatter
        this.playNoise(0.048, 0.34 * a, 'bandpass', 2600 * j, 820, 1.05, 0, true);
        this.playTone('triangle', 235 * j, 74, 0.05, 0.26 * a, 0, 1100);
        this.playNoise(0.13, 0.11 * a, 'lowpass', 920, 220, 0.8, 0.01);
        this.playShellCasing(0.20 + Math.random() * 0.07, a * 0.85, false);
        break;

      case 'ak47':
        // Grounded 7.62x39 chest thump + sharp supersonic crack + steel carrier cycle + casing
        this.playNoise(0.085, 0.56 * a, 'bandpass', 1850 * j, 410, 0.72, 0, true);
        this.playTone('sawtooth', 148 * j, 38, 0.12, 0.44 * a, 0, 620);
        this.playNoise(0.34, 0.24 * a, 'lowpass', 980, 165, 0.6, 0.016);
        this.playNoise(0.025, 0.09 * a, 'highpass', 2400, 1400, 1.8, 0.03); // Steel bolt carrier
        this.playShellCasing(0.26 + Math.random() * 0.08, a, true);
        break;

      case 'awp':
        // Massive .338 Lapua concussion + echoing courtyard tail + deliberate bolt cycle + heavy casing
        this.playNoise(0.16, 0.78 * a, 'lowpass', 4200 * j, 210, 0.65, 0, true);
        this.playTone('sawtooth', 135 * j, 24, 0.24, 0.62 * a, 0, 520);
        this.playNoise(0.75, 0.34 * a, 'bandpass', 740, 120, 0.55, 0.024);
        if (a > 0.75) {
          this.playNoise(0.038, 0.13, 'bandpass', 2300, 1200, 2.2, 0.40);
          this.playTone('triangle', 420, 210, 0.035, 0.07, 0.41, 1400);
          this.playNoise(0.045, 0.14, 'bandpass', 1950, 980, 2.2, 0.62);
          this.playShellCasing(0.55, a, true);
        }
        break;
    }
  }

  public playKnifeSwing(): void {
    this.playNoise(0.09, 0.14, 'bandpass', 1100, 320, 0.9);
  }

  public playEmptyClick(): void {
    this.playNoise(0.018, 0.12, 'highpass', 2800, 1400, 2.6);
    this.playTone('triangle', 580, 240, 0.018, 0.06, 0, 1600);
  }

  public playScope(): void {
    // Tight damped turret click
    this.playNoise(0.02, 0.08, 'bandpass', 2100, 1100, 2.5);
    this.playTone('triangle', 460, 210, 0.024, 0.07, 0, 1400);
  }

  public playReload(duration: number): void {
    // Mag latch out -> mag tap -> steel charging handle rack
    this.playNoise(0.045, 0.14, 'bandpass', 1600, 720, 2.1, 0.1);
    this.playTone('triangle', 280, 110, 0.04, 0.09, 0.11, 900);
    this.playNoise(0.06, 0.17, 'bandpass', 1350, 580, 1.8, duration * 0.54);
    this.playTone('triangle', 190, 82, 0.055, 0.14, duration * 0.55, 650);
    this.playNoise(0.05, 0.16, 'bandpass', 2400, 1150, 2.2, duration * 0.85);
    this.playTone('triangle', 520, 240, 0.035, 0.08, duration * 0.86, 1800);
  }

  public playDraw(): void {
    this.playNoise(0.04, 0.09, 'bandpass', 1750, 820, 1.8);
    this.playNoise(0.03, 0.08, 'highpass', 2400, 1400, 2, 0.08);
  }

  public playFootstep(atten = 1): void {
    const a = Math.max(0.03, Math.min(1, atten));
    const j = 0.88 + Math.random() * 0.24;
    // Gritty boot sole & heel weight on concrete/sand
    this.playNoise(0.065, 0.14 * a, 'bandpass', 620 * j, 175, 0.9);
    this.playTone('sine', 96 * j, 40, 0.055, 0.12 * a, 0, 260);
  }

  public playLand(intensity: number): void {
    const a = Math.min(1, intensity / 10);
    this.playNoise(0.12, 0.25 * a, 'lowpass', 680, 125, 0.8);
    this.playTone('sine', 105, 36, 0.10, 0.22 * a, 0, 280);
  }

  public playHit(headshot: boolean, helmet: boolean, kill: boolean): void {
    if (headshot && helmet) {
      // Dry ballistic helmet crack + metallic deflection
      this.playNoise(0.048, 0.24, 'bandpass', 2100, 850, 2.2, 0, true);
      this.playTone('triangle', 1480, 640, 0.055, 0.20, 0, 2800);
      this.playTone('sine', 140, 52, 0.07, 0.18, 0, 420);
    } else if (headshot) {
      // Sharp heavy impact thud + bone crunch
      this.playNoise(0.055, 0.25, 'bandpass', 1550, 460, 1.4, 0, true);
      this.playTone('triangle', 420, 95, 0.07, 0.22, 0, 950);
    } else {
      // Ballistic Kevlar body thud
      this.playNoise(0.04, 0.15, 'lowpass', 880, 240, 1.0);
      this.playTone('sine', 210, 68, 0.055, 0.18, 0, 500);
    }
    if (kill) {
      // Serious grounded tactical kill confirmation: low chest thump + muted mechanical lock tick
      this.playTone('sine', 112, 42, 0.14, 0.24, 0.01, 320);
      this.playNoise(0.025, 0.11, 'bandpass', 1350, 720, 2.4, 0.035);
    }
  }

  public playPlayerHurt(): void {
    this.playTone('sawtooth', 145, 48, 0.13, 0.28, 0, 420);
    this.playNoise(0.09, 0.24, 'lowpass', 820, 190, 0.8);
  }

  public playBuy(): void {
    this.playNoise(0.03, 0.08, 'bandpass', 1900, 920, 2);
    this.playTone('triangle', 420, 220, 0.045, 0.1, 0, 1100);
  }

  public menuTick(): void {
    this.playNoise(0.026, 0.08, 'bandpass', 1650, 820, 1.6);
    this.playTone('sine', 420, 260, 0.03, 0.06, 0, 950);
  }

  public playCaseLatch(): void {
    // Heavy steel clasp release + pressurized seal hiss
    this.playNoise(0.045, 0.18, 'bandpass', 1800, 620, 2.0, 0, true);
    this.playTone('triangle', 310, 95, 0.07, 0.16, 0, 720);
    this.playNoise(0.16, 0.11, 'bandpass', 2400, 950, 0.8, 0.05);
  }

  public playCaseOpen(): void {
    // Mechanical lid swing + deep warm cinematic bass swell
    this.playNoise(0.28, 0.15, 'lowpass', 720, 180, 1.1);
    this.playTone('sawtooth', 68, 92, 0.65, 0.14, 0.04, 240);
    this.playTone('triangle', 110, 146.8, 0.65, 0.11, 0.06, 420);
  }

  public playCaseReveal(rarity: SkinRarity): void {
    const heavy = rarity === 'legendary' || rarity === 'mythic' || rarity === 'elite';
    const notes: Record<SkinRarity, number[]> = {
      default: [130.81, 196],
      common: [130.81, 164.81],
      super_rare: [146.83, 196, 246.94],
      rare: [164.81, 220, 293.66],
      epic: [196, 261.63, 329.63],
      legendary: [110, 164.81, 261.63],
      mythic: [110, 164.81, 220, 329.63],
      elite: [98, 146.83, 220, 329.63, 440],
    };
    const impact = rarity === 'common' ? 0.12 : heavy ? 0.34 : 0.2;
    this.playTone('sine', rarity === 'common' ? 120 : 92, 34, 0.26, impact, 0, 240);
    this.playNoise(0.14, rarity === 'common' ? 0.08 : heavy ? 0.24 : 0.15, 'lowpass', heavy ? 1600 : 1000, 210, 0.9);
    notes[rarity].forEach((hz, i) => {
      const type = rarity === 'mythic' || rarity === 'elite' ? 'sine' : 'triangle';
      this.playTone(type, hz, hz * (i === 0 ? 1.01 : 1), 0.72, heavy ? 0.13 : rarity === 'common' ? 0.055 : 0.085, i * 0.045, 880);
    });
  }

  public playBombBeep(urgent: boolean): void {
    // Gritty tactical C4 piezo pulse (damped mid-high pulse, not a toy beep)
    const hz = urgent ? 2050 : 1720;
    this.playTone('triangle', hz, hz * 0.96, 0.055, 0.18, 0, 2800);
    this.playTone('sine', hz * 0.5, hz * 0.5, 0.055, 0.08, 0, 1400);
    this.playNoise(0.015, 0.04, 'bandpass', 2400, 1400, 2.2);
  }

  public playBombPlanted(): void {
    this.playNoise(0.04, 0.12, 'bandpass', 1700, 750, 2);
    this.playTone('triangle', 540, 540, 0.07, 0.11, 0.02, 1400);
    this.playTone('triangle', 810, 810, 0.09, 0.12, 0.11, 1800);
  }

  public playBombDefused(): void {
    this.playNoise(0.04, 0.12, 'bandpass', 1600, 720, 2);
    this.playTone('triangle', 440, 440, 0.08, 0.14, 0.02, 1200);
    this.playTone('triangle', 659.25, 659.25, 0.16, 0.15, 0.11, 1500);
  }

  public playExplosion(): void {
    this.playNoise(1.3, 0.88, 'lowpass', 1600, 65, 0.55, 0, true);
    this.playTone('sawtooth', 84, 19, 1.05, 0.65, 0, 280);
  }

  public playRoundEnd(win: boolean): void {
    if (win) {
      this.playTone('triangle', 196, 196, 0.22, 0.13, 0, 620);
      this.playTone('triangle', 246.94, 246.94, 0.24, 0.13, 0.12, 680);
      this.playTone('triangle', 293.66, 293.66, 0.38, 0.15, 0.24, 740);
    } else {
      this.playTone('triangle', 196, 185, 0.24, 0.13, 0, 540);
      this.playTone('triangle', 146.83, 130.81, 0.42, 0.15, 0.16, 480);
    }
  }

  public dispose(): void {
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.noiseBuffer = null;
  }
}

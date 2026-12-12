class ArenaSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterVolume = 0.8;
  private effectsVolume = 0.85;
  private tensionVolume = 0.6;
  private reducedIntensity = false;

  private tensionOsc: OscillatorNode | null = null;
  private tensionSubOsc: OscillatorNode | null = null;
  private tensionFilter: BiquadFilterNode | null = null;
  private tensionGain: GainNode | null = null;

  public configure(opts: {
    muted?: boolean;
    masterVolume?: number;
    effectsVolume?: number;
    tensionVolume?: number;
    reducedIntensity?: boolean;
  }): void {
    if (typeof opts.muted === 'boolean') this.muted = opts.muted;
    if (typeof opts.masterVolume === 'number') this.masterVolume = opts.masterVolume;
    if (typeof opts.effectsVolume === 'number') this.effectsVolume = opts.effectsVolume;
    if (typeof opts.tensionVolume === 'number') this.tensionVolume = opts.tensionVolume;
    if (typeof opts.reducedIntensity === 'boolean') this.reducedIntensity = opts.reducedIntensity;

    if (this.muted || this.reducedIntensity) {
      this.stopTensionBed();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopTensionBed();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private effectiveVolume(base: number): number {
    const intensityScale = this.reducedIntensity ? 0.55 : 1;
    return Math.max(0.0001, base * this.masterVolume * this.effectsVolume * intensityScale);
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume = 0.08,
    delaySec = 0,
    endFreq?: number
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    }

    const peak = this.effectiveVolume(volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.03);
  }

  public playMenuSelect(): void {
    this.playTone(760, 0.055, 'sine', 0.035, 0, 520);
  }

  public playSearchStart(): void {
    this.playTone(110, 0.34, 'triangle', 0.11, 0, 72);
    this.playTone(220, 0.22, 'sine', 0.05, 0.04);
  }

  public playMatchFound(): void {
    this.playTone(293.66, 0.18, 'triangle', 0.08, 0);
    this.playTone(440, 0.28, 'triangle', 0.10, 0.11);
    this.playTone(587.33, 0.38, 'sine', 0.08, 0.22);
  }

  public playCountdownTick(): void {
    // Deep restrained impact rather than arcade beep
    this.playTone(135, 0.19, 'triangle', 0.12, 0, 62);
    this.playTone(270, 0.09, 'sine', 0.05, 0);
  }

  public playRoundStart(): void {
    // Sharp activation chord
    this.playTone(110, 0.32, 'triangle', 0.11, 0);
    this.playTone(440, 0.26, 'sine', 0.09, 0);
    this.playTone(659.25, 0.30, 'sine', 0.07, 0.02);
  }

  public startTensionBed(): void {
    const ctx = this.getContext();
    if (!ctx || this.reducedIntensity || this.tensionOsc) return;

    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(73.42, ctx.currentTime); // D2
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(110, ctx.currentTime); // A2 fifth

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, ctx.currentTime);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    const target = Math.max(0.0001, 0.025 * this.masterVolume * this.tensionVolume);
    gain.gain.exponentialRampToValueAtTime(target, ctx.currentTime + 1.2);

    osc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    subOsc.start();

    this.tensionOsc = osc;
    this.tensionSubOsc = subOsc;
    this.tensionFilter = filter;
    this.tensionGain = gain;
  }

  public updateTensionIntensity(intensity: number): void {
    if (!this.ctx || !this.tensionFilter || !this.tensionGain || this.muted || this.reducedIntensity) {
      return;
    }
    const safe = Math.max(0, Math.min(1, intensity));
    const now = this.ctx.currentTime;
    this.tensionFilter.frequency.setTargetAtTime(150 + safe * 320, now, 0.25);
    const target = Math.max(0.0001, (0.022 + safe * 0.032) * this.masterVolume * this.tensionVolume);
    this.tensionGain.gain.setTargetAtTime(target, now, 0.25);
  }

  public stopTensionBed(): void {
    if (this.tensionGain && this.ctx) {
      try {
        this.tensionGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      } catch {
        // ignore
      }
    }
    const osc = this.tensionOsc;
    const sub = this.tensionSubOsc;
    this.tensionOsc = null;
    this.tensionSubOsc = null;
    this.tensionFilter = null;
    this.tensionGain = null;

    if (osc) {
      window.setTimeout(() => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }, 150);
    }
    if (sub) {
      window.setTimeout(() => {
        try {
          sub.stop();
          sub.disconnect();
        } catch {
          // ignore
        }
      }, 150);
    }
  }

  public playRoundWin(): void {
    this.stopTensionBed();
    this.playTone(440, 0.16, 'triangle', 0.09, 0);
    this.playTone(659.25, 0.30, 'triangle', 0.11, 0.09);
  }

  public playRoundLoss(): void {
    this.stopTensionBed();
    // Crisp breaking impact
    this.playTone(190, 0.18, 'sawtooth', 0.08, 0, 75);
    this.playTone(95, 0.34, 'triangle', 0.11, 0.04, 48);
  }

  public playRoundDraw(): void {
    this.stopTensionBed();
    this.playTone(329.63, 0.16, 'sine', 0.07, 0);
    this.playTone(329.63, 0.16, 'sine', 0.07, 0.18);
  }

  public playMatchVictory(): void {
    this.stopTensionBed();
    // Deep cinematic impact + champagne harmonic resolution
    this.playTone(98, 0.45, 'triangle', 0.13, 0, 55);
    this.playTone(392, 0.22, 'triangle', 0.09, 0.05);
    this.playTone(493.88, 0.24, 'triangle', 0.09, 0.18);
    this.playTone(587.33, 0.28, 'triangle', 0.10, 0.31);
    this.playTone(783.99, 0.55, 'sine', 0.11, 0.44);
  }
}

export const soundEngine = new ArenaSoundEngine();

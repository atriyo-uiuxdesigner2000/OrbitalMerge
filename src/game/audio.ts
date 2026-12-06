const PENTATONIC_FREQS = [
  261.63, // C4 - Tier 1
  293.66, // D4 - Tier 2
  329.63, // E4 - Tier 3
  392.0,  // G4 - Tier 4
  440.0,  // A4 - Tier 5
  523.25, // C5 - Tier 6
  587.33, // D5 - Tier 7
  659.25, // E5 - Tier 8
  783.99, // G5 - Tier 9
  880.0,  // A5 - Tier 10
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;

  private getAudioNodes(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.masterGain) return null;
    return { ctx: this.ctx, out: this.masterGain };
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 1,
        this.ctx.currentTime,
        0.012
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Very soft muted "tick/pop" sound when an orb is dropped.
   */
  public playDrop(): void {
    const nodes = this.getAudioNodes();
    if (!nodes) return;
    const { ctx, out } = nodes;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(185, now + 0.026);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.052, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.045);

    osc.connect(gain);
    gain.connect(out);

    osc.start(now);
    osc.stop(now + 0.05);
  }

  /**
   * Gentle marimba-like harmonic chime on merge (pitch rises for larger tiers and quick combos).
   */
  public playMerge(tier: number, comboCount = 1): void {
    const nodes = this.getAudioNodes();
    if (!nodes) return;
    const { ctx, out } = nodes;

    const now = ctx.currentTime;
    const safeTier = Math.max(0, Math.min(tier, PENTATONIC_FREQS.length - 1));
    const comboSemitones = Math.min(Math.max(0, comboCount - 1), 6);
    const comboMultiplier = Math.pow(1.059463, comboSemitones);
    const freq = PENTATONIC_FREQS[safeTier] * comboMultiplier;

    // 1. Warm marimba fundamental body
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(freq * 0.985, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(freq, now + 0.014);

    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.09, now + 0.006);
    bodyGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.27);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(out);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.28);

    // 2. Soft octave warmth
    const octaveOsc = ctx.createOscillator();
    const octaveGain = ctx.createGain();
    octaveOsc.type = 'sine';
    octaveOsc.frequency.setValueAtTime(freq * 2, now);

    octaveGain.gain.setValueAtTime(0.001, now);
    octaveGain.gain.linearRampToValueAtTime(0.022, now + 0.005);
    octaveGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);

    octaveOsc.connect(octaveGain);
    octaveGain.connect(out);
    octaveOsc.start(now);
    octaveOsc.stop(now + 0.15);

    // 3. Brief marimba mallet transient (~4x harmonic)
    const malletOsc = ctx.createOscillator();
    const malletGain = ctx.createGain();
    malletOsc.type = 'sine';
    malletOsc.frequency.setValueAtTime(freq * 3.98, now);

    malletGain.gain.setValueAtTime(0.001, now);
    malletGain.gain.linearRampToValueAtTime(0.015, now + 0.003);
    malletGain.gain.exponentialRampToValueAtTime(0.0004, now + 0.06);

    malletOsc.connect(malletGain);
    malletGain.connect(out);
    malletOsc.start(now);
    malletOsc.stop(now + 0.065);

    // 4. Extra gentle shimmer on Tier 10 watermelon pop
    if (safeTier === PENTATONIC_FREQS.length - 1) {
      const sparkleStart = now + 0.06;
      const sparkleOsc = ctx.createOscillator();
      const sparkleGain = ctx.createGain();
      sparkleOsc.type = 'sine';
      sparkleOsc.frequency.setValueAtTime(freq * 1.5, sparkleStart);

      sparkleGain.gain.setValueAtTime(0.001, sparkleStart);
      sparkleGain.gain.linearRampToValueAtTime(0.065, sparkleStart + 0.01);
      sparkleGain.gain.exponentialRampToValueAtTime(0.0005, sparkleStart + 0.3);

      sparkleOsc.connect(sparkleGain);
      sparkleGain.connect(out);
      sparkleOsc.start(sparkleStart);
      sparkleOsc.stop(sparkleStart + 0.32);
    }
  }

  public playGameOver(): void {
    const nodes = this.getAudioNodes();
    if (!nodes) return;
    const { ctx, out } = nodes;

    const now = ctx.currentTime;
    [329.63, 261.63, 196.0].forEach((freq, idx) => {
      const start = now + idx * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.06, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.28);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }
}

export const soundEngine = new SoundEngine();

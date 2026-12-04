/**
 * Synthesised sound effects (Web Audio). No audio files: every sound is a short
 * oscillator sweep or a burst of filtered noise.
 */
export class Sfx {
  enabled = true;
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Create / resume the audio context. Browsers only allow this after a user gesture. */
  unlock(): void {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        const length = Math.floor(this.context.sampleRate * 0.25);
        this.noise = this.context.createBuffer(1, length, this.context.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.context.state === 'suspended') void this.context.resume();
    } catch {
      // Audio is optional; a browser without Web Audio just stays silent.
      this.context = null;
    }
  }

  dig(): void {
    this.burst(0.09, 900, 0.22);
  }

  place(): void {
    this.tone(170, 90, 0.08, 'triangle', 0.28);
    this.burst(0.04, 500, 0.1);
  }

  ui(): void {
    this.tone(520, 520, 0.05, 'square', 0.06);
  }

  tick(): void {
    this.tone(880, 880, 0.03, 'square', 0.04);
  }

  toggle(): void {
    this.tone(440, 660, 0.09, 'sine', 0.12);
  }

  private tone(from: number, to: number, duration: number, type: OscillatorType, gain: number): void {
    const ctx = this.context;
    if (!this.enabled || !ctx) return;
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const amp = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(amp).connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.01);
  }

  private burst(duration: number, frequency: number, gain: number): void {
    const ctx = this.context;
    if (!this.enabled || !ctx || !this.noise) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 0.8;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(amp).connect(ctx.destination);
    source.start(now);
    source.stop(now + duration + 0.01);
  }
}

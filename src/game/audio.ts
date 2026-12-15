/**
 * Tiny synthesized sound kit (WebAudio, no samples). Audio is created lazily
 * on the first user gesture so browsers never block autoplay.
 */
export class SoundRig {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!this.ctx) return;
    if (enabled) {
      void this.ctx.resume().catch(() => undefined);
    } else {
      void this.ctx.suspend().catch(() => undefined);
    }
  }

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.32;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
    delay = 0,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + duration);
    }
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private noise(duration: number, gain: number, filterHz: number, delay = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.25);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 0x1234567;
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterHz * 0.35), start + duration);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(Math.max(0.0002, gain), start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  click(): void {
    this.tone(640, 0.045, 'triangle', 0.16, 520);
  }

  toggleFly(enabled: boolean): void {
    if (enabled) {
      this.tone(392, 0.09, 'sine', 0.16, 660);
      this.tone(660, 0.12, 'sine', 0.12, 880, 0.06);
    } else {
      this.tone(660, 0.09, 'sine', 0.14, 392);
      this.tone(392, 0.12, 'sine', 0.1, 260, 0.06);
    }
  }

  breakBlock(blockId: number): void {
    const base = 210 + ((blockId * 53) % 130);
    this.noise(0.11, 0.3, 1400 + base * 2);
    this.tone(base * 0.6, 0.08, 'triangle', 0.14, base * 0.35);
  }

  placeBlock(): void {
    this.tone(150, 0.075, 'sine', 0.22, 105);
    this.noise(0.05, 0.12, 900);
  }

  denied(): void {
    this.tone(146, 0.11, 'square', 0.06, 130);
  }

  capture(): void {
    this.tone(880, 0.06, 'sine', 0.14, 1170);
    this.tone(1320, 0.08, 'sine', 0.1, 1320, 0.06);
  }
}

import { midiToFrequency } from './music';
import { DEMO_LENGTH_BEATS, DEMO_SCORE, beatsToSeconds, type DemoNote } from './demoScore';

/** How far ahead of the audio clock notes are scheduled, in seconds. */
const LOOKAHEAD = 0.25;
/** How often the scheduler wakes up, in milliseconds. */
const TICK_MS = 40;

/**
 * Plays {@link DEMO_SCORE} on a small Web Audio synthesiser, looping.
 *
 * Demo mode deliberately goes through the *same* analyser and feature pipeline
 * as the microphone, so it is an honest demonstration rather than a canned
 * animation. Scheduling uses the "lookahead" pattern: a coarse JS timer
 * queues notes slightly ahead on the sample-accurate audio clock, so timing
 * stays tight even when the main thread is busy rendering.
 */
export class DemoPerformer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private loopStart = 0;
  private nextIndex = 0;
  private readonly noise: AudioBuffer;
  private readonly active = new Set<AudioScheduledSourceNode>();

  constructor(
    private readonly context: BaseAudioContext,
    private readonly output: AudioNode,
  ) {
    this.noise = createNoiseBuffer(context, 2);
  }

  start(): void {
    this.stop();
    this.loopStart = this.context.currentTime + 0.1;
    this.nextIndex = 0;
    this.tick();
    this.timer = setInterval(() => {
      this.tick();
    }, TICK_MS);
  }

  /**
   * Schedule one pass of the score all at once, starting at `startTime`.
   * Used with an OfflineAudioContext, which has no real-time clock to tick.
   */
  scheduleOnce(startTime: number): void {
    for (const note of DEMO_SCORE) this.play(note, startTime + beatsToSeconds(note.start));
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    for (const node of this.active) {
      try {
        node.stop();
      } catch {
        // Already stopped: nothing to do.
      }
    }
    this.active.clear();
  }

  private tick(): void {
    const horizon = this.context.currentTime + LOOKAHEAD;
    for (;;) {
      if (this.nextIndex >= DEMO_SCORE.length) {
        this.loopStart += beatsToSeconds(DEMO_LENGTH_BEATS);
        this.nextIndex = 0;
      }
      const note = DEMO_SCORE[this.nextIndex]!;
      const when = this.loopStart + beatsToSeconds(note.start);
      if (when > horizon) return;
      this.play(note, Math.max(when, this.context.currentTime));
      this.nextIndex++;
    }
  }

  private play(note: DemoNote, when: number): void {
    const duration = beatsToSeconds(note.length);
    switch (note.voice) {
      case 'voice':
        this.sing(note, when, duration);
        break;
      case 'pluck':
        this.pluck(note, when, duration);
        break;
      case 'breath':
        this.breathe(note, when, duration);
        break;
    }
  }

  /** A soft, vocal-ish tone: detuned saws through a resonant low-pass. */
  private sing(note: DemoNote, when: number, duration: number): void {
    const ctx = this.context;
    const hz = midiToFrequency(note.midi);
    const env = ctx.createGain();
    const peak = 0.16 * note.velocity;
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(peak, when + 0.12);
    env.gain.setTargetAtTime(peak * 0.8, when + 0.12, 0.4);
    env.gain.setTargetAtTime(0, when + duration, 0.12);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 6;
    const cutoff = hz * (2 + note.brightness * 10);
    filter.frequency.setValueAtTime(cutoff * 0.6, when);
    filter.frequency.linearRampToValueAtTime(cutoff, when + 0.3);

    // Vibrato fades in after the attack, like a singer's would.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.4;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, when);
    depth.gain.linearRampToValueAtTime(note.vibrato * 28, when + Math.min(0.6, duration * 0.6));
    lfo.connect(depth);

    const end = when + duration + 0.8;
    for (const detune of [-6, 6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz;
      osc.detune.value = detune;
      depth.connect(osc.detune);
      osc.connect(filter);
      this.schedule(osc, when, end);
    }
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = hz;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.6;
    sub.connect(subGain).connect(filter);
    this.schedule(sub, when, end);
    this.schedule(lfo, when, end);

    filter.connect(env).connect(this.output);
  }

  /** A short plucked string: bright triangle with a fast exponential decay. */
  private pluck(note: DemoNote, when: number, duration: number): void {
    const ctx = this.context;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(0.24 * note.velocity, when + 0.004);
    env.gain.setTargetAtTime(0, when + 0.01, Math.max(0.05, duration * 0.35));
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = midiToFrequency(note.midi);
    const shimmer = ctx.createOscillator();
    shimmer.type = 'square';
    shimmer.frequency.value = midiToFrequency(note.midi);
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.25, when);
    shimmerGain.gain.setTargetAtTime(0, when, 0.04);
    shimmer.connect(shimmerGain).connect(env);
    osc.connect(env).connect(this.output);
    this.schedule(osc, when, when + duration + 0.6);
    this.schedule(shimmer, when, when + 0.3);
  }

  /** Filtered noise: an unpitched breath between phrases. */
  private breathe(note: DemoNote, when: number, duration: number): void {
    const ctx = this.context;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2500;
    band.Q.value = 0.7;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(0.5 * note.velocity, when + duration * 0.4);
    env.gain.linearRampToValueAtTime(0, when + duration);
    source.connect(band).connect(env).connect(this.output);
    this.schedule(source, when, when + duration + 0.05);
  }

  private schedule(node: AudioScheduledSourceNode, start: number, stop: number): void {
    this.active.add(node);
    node.onended = () => {
      this.active.delete(node);
      node.disconnect();
    };
    node.start(start);
    node.stop(stop);
  }
}

/** White noise, generated once and looped. */
function createNoiseBuffer(context: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

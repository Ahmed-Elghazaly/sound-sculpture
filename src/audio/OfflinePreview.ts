import { AUDIO } from '../config';
import { DemoPerformer } from './DemoPerformer';
import { DEMO_LENGTH_BEATS, beatsToSeconds } from './demoScore';
import { FeatureExtractor } from './FeatureExtractor';
import { SpectrumAnalyser } from './fft';
import type { AudioFrame } from './types';

/** Offline analysis runs at a lower rate: half the work, same pitch range. */
const PREVIEW_SAMPLE_RATE = 24000;

/**
 * Renders the demo piece silently with an OfflineAudioContext and analyses it
 * frame by frame, so the start screen can grow a real sculpture (made by real
 * audio through the real pipeline) before the visitor has pressed anything.
 *
 * Analysis is pulled in small batches by the render loop, which spreads the
 * work over many frames and doubles as the "growing" intro animation.
 */
export class OfflinePreview {
  private samples: Float32Array | null = null;
  private position = 0;
  private readonly hop: number;
  private readonly analyser = new SpectrumAnalyser(AUDIO.fftSize);
  private readonly spectrum = new Float32Array(AUDIO.fftSize / 2);
  private readonly extractor = new FeatureExtractor(PREVIEW_SAMPLE_RATE, AUDIO.fftSize / 2);

  constructor(private readonly framesPerSecond: number) {
    this.hop = Math.round(PREVIEW_SAMPLE_RATE / framesPerSecond);
  }

  static isSupported(): boolean {
    return typeof OfflineAudioContext === 'function';
  }

  /** Synthesise the demo piece offline. Resolves when audio is ready. */
  async render(): Promise<void> {
    const seconds = beatsToSeconds(DEMO_LENGTH_BEATS);
    const context = new OfflineAudioContext(1, Math.ceil(seconds * PREVIEW_SAMPLE_RATE), PREVIEW_SAMPLE_RATE);
    new DemoPerformer(context, context.destination).scheduleOnce(0);
    const buffer = await context.startRendering();
    this.samples = buffer.getChannelData(0);
    this.position = 0;
  }

  /** Total number of frames the rendered audio will produce. */
  get totalFrames(): number {
    return this.samples ? Math.max(0, Math.floor((this.samples.length - AUDIO.fftSize) / this.hop) + 1) : 0;
  }

  get done(): boolean {
    return this.samples !== null && this.position + AUDIO.fftSize > this.samples.length;
  }

  /** Analyse the next frame of the rendered audio, or `null` when finished. */
  next(): AudioFrame | null {
    if (!this.samples || this.done) return null;
    const block = this.samples.subarray(this.position, this.position + AUDIO.fftSize);
    this.analyser.analyse(block, this.spectrum);
    const frame = this.extractor.process(
      block,
      this.spectrum,
      this.position / PREVIEW_SAMPLE_RATE,
      1 / this.framesPerSecond,
    );
    this.position += this.hop;
    return frame;
  }
}

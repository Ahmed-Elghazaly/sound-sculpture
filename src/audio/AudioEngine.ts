import { AUDIO } from '../config';
import { DemoPerformer } from './DemoPerformer';
import { FeatureExtractor } from './FeatureExtractor';
import type { AudioFrame, SourceKind } from './types';

/** Largest audio file we'll decode in memory (decoded PCM is ~10× larger). */
export const MAX_FILE_BYTES = 80 * 1024 * 1024;

/** Raised for problems the user can act on; `code` drives the UI copy. */
export class AudioStartError extends Error {
  constructor(
    readonly code: 'file-too-large' | 'file-unreadable' | 'no-audio-support',
    message: string,
  ) {
    super(message);
    this.name = 'AudioStartError';
  }
}

type AudioContextConstructor = typeof AudioContext;

function audioContextClass(): AudioContextConstructor | undefined {
  // Typed loosely on purpose: this is feature detection, and older Safari
  // only has the prefixed constructor.
  const w = globalThis as { AudioContext?: AudioContextConstructor; webkitAudioContext?: AudioContextConstructor };
  return w.AudioContext ?? w.webkitAudioContext;
}

/**
 * Owns the Web Audio graph:
 *
 *   source (mic | demo synth | file) ─▶ input ─┬─▶ AnalyserNode ─▶ FeatureExtractor
 *                                              └─▶ monitor gain ─▶ speakers (demo/file only)
 *
 * The microphone is never routed to the speakers, which would cause feedback.
 * One AudioContext is created on the first user gesture and reused, because
 * browsers limit how many can exist and require a gesture to start audio.
 */
export class AudioEngine {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private input: GainNode | null = null;
  private monitor: GainNode | null = null;
  private extractor: FeatureExtractor | null = null;
  private timeData = new Float32Array(0);
  private freqData = new Float32Array(0);

  private stream: MediaStream | null = null;
  private micNode: MediaStreamAudioSourceNode | null = null;
  private demo: DemoPerformer | null = null;
  private fileNode: AudioBufferSourceNode | null = null;

  private startedAt = 0;
  private lastRead = 0;
  private muted = false;
  private kind: SourceKind | null = null;

  /** Called when a file finishes playing. */
  onEnded: (() => void) | null = null;

  static isSupported(): boolean {
    return audioContextClass() !== undefined;
  }

  get source(): SourceKind | null {
    return this.kind;
  }

  get sampleRate(): number {
    return this.context?.sampleRate ?? 0;
  }

  /** Ask for the microphone. Rejects with the browser's DOMException on failure. */
  async startMicrophone(): Promise<void> {
    const devices = (navigator as { mediaDevices?: Partial<MediaDevices> }).mediaDevices;
    if (typeof devices?.getUserMedia !== 'function') {
      throw new DOMException('getUserMedia is unavailable', 'NotSupportedError');
    }
    // Build the graph first, synchronously inside the click, so Safari and
    // Chrome let the AudioContext start. Voice processing is switched off:
    // echo cancellation and noise suppression are tuned for calls and would
    // erase sustained notes.
    const ctx = await this.prepare('microphone');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (error) {
      this.stop();
      throw error;
    }
    this.stream = stream;
    this.micNode = ctx.createMediaStreamSource(stream);
    this.micNode.connect(this.input!);
  }

  async startDemo(): Promise<void> {
    const ctx = await this.prepare('demo');
    this.demo = new DemoPerformer(ctx, this.input!);
    this.demo.start();
  }

  async startFile(file: File): Promise<void> {
    if (file.size > MAX_FILE_BYTES) {
      throw new AudioStartError('file-too-large', 'That file is over 80 MB.');
    }
    const ctx = await this.prepare('file');
    let buffer: AudioBuffer;
    try {
      buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    } catch {
      this.stop();
      throw new AudioStartError('file-unreadable', 'The browser could not decode that file.');
    }
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(this.input!);
    node.onended = () => {
      if (this.fileNode === node) this.onEnded?.();
    };
    node.start();
    this.fileNode = node;
  }

  /** Mute or unmute what you hear (analysis continues either way). */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.monitor && this.context) {
      this.monitor.gain.setTargetAtTime(this.monitorGain(), this.context.currentTime, 0.02);
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Analyse the latest audio. Call once per animation frame while running. */
  read(): AudioFrame | null {
    if (!this.context || !this.analyser || !this.extractor) return null;
    const now = this.context.currentTime;
    // Clamp dt so a backgrounded tab doesn't produce one giant step on return.
    const dt = Math.min(0.1, Math.max(0, now - this.lastRead));
    this.lastRead = now;
    this.analyser.getFloatTimeDomainData(this.timeData);
    this.analyser.getFloatFrequencyData(this.freqData);
    return this.extractor.process(this.timeData, this.freqData, now - this.startedAt, dt);
  }

  /** Stop the current source and release the microphone. The context is kept. */
  stop(): void {
    this.demo?.stop();
    this.demo = null;
    if (this.fileNode) {
      this.fileNode.onended = null;
      try {
        this.fileNode.stop();
      } catch {
        // Never started: ignore.
      }
      this.fileNode.disconnect();
      this.fileNode = null;
    }
    this.micNode?.disconnect();
    this.micNode = null;
    // Stopping the tracks is what turns off the browser's "recording" indicator.
    this.stream?.getTracks().forEach((track) => {
      track.stop();
    });
    this.stream = null;
    this.kind = null;
  }

  async dispose(): Promise<void> {
    this.stop();
    await this.context?.close();
    this.context = null;
  }

  private monitorGain(): number {
    return this.muted || this.kind === 'microphone' ? 0 : 1;
  }

  /** Create (once) or resume the context and reset per-session state. */
  private async prepare(kind: SourceKind): Promise<AudioContext> {
    this.stop();
    if (!this.context) {
      const Ctor = audioContextClass();
      if (!Ctor) throw new AudioStartError('no-audio-support', 'Web Audio is not supported.');
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = AUDIO.fftSize;
      // We smooth features ourselves with real time constants.
      analyser.smoothingTimeConstant = 0;
      analyser.minDecibels = -120;
      analyser.maxDecibels = 0;
      const input = ctx.createGain();
      const monitor = ctx.createGain();
      input.connect(analyser);
      input.connect(monitor).connect(ctx.destination);
      this.context = ctx;
      this.analyser = analyser;
      this.input = input;
      this.monitor = monitor;
      this.timeData = new Float32Array(analyser.fftSize);
      this.freqData = new Float32Array(analyser.frequencyBinCount);
      this.extractor = new FeatureExtractor(ctx.sampleRate, analyser.frequencyBinCount);
    }
    if (this.context.state !== 'running') await this.context.resume();
    this.kind = kind;
    this.monitor!.gain.value = this.monitorGain();
    this.extractor!.reset();
    this.startedAt = this.context.currentTime;
    this.lastRead = this.context.currentTime;
    return this.context;
  }
}

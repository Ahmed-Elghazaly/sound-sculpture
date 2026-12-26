import type { AudioFrame } from '../audio/types';
import { describeNote } from '../audio/music';
import { SCULPTURE } from '../config';
import { byId } from './dom';
import { centsToOffset, formatCents, formatHz, formatSeconds } from './format';

/** Text readouts change at most this often; bars and the spectrum every frame. */
const TEXT_INTERVAL = 1 / 12;

/**
 * The live readout panel and the progress bar. Meters are driven with CSS
 * transforms (no layout work); text is throttled so screen readers and the
 * layout engine aren't flooded 60 times a second.
 */
export class Hud {
  private readonly noteName = byId('note-name');
  private readonly noteOctave = byId('note-octave');
  private readonly needle = byId('cents-needle');
  private readonly detail = byId('pitch-detail');
  private readonly level = byId('meter-level');
  private readonly brightness = byId('meter-brightness');
  private readonly noise = byId('meter-noise');
  private readonly progressBar = byId('progress-bar');
  private readonly progressLabel = byId('progress-label');
  private readonly spectrum = byId('spectrum', HTMLCanvasElement);
  private readonly ctx = this.spectrum.getContext('2d');
  private sinceText = Infinity;
  private readonly maxSeconds = SCULPTURE.maxRings / SCULPTURE.ringsPerSecond;

  update(frame: AudioFrame, hue: number, dt: number): void {
    this.level.style.transform = `scaleX(${frame.level.toFixed(3)})`;
    this.brightness.style.transform = `scaleX(${frame.brightness.toFixed(3)})`;
    this.noise.style.transform = `scaleX(${frame.noisiness.toFixed(3)})`;
    this.drawSpectrum(frame.bands, hue);

    this.sinceText += dt;
    if (this.sinceText < TEXT_INTERVAL) return;
    this.sinceText = 0;
    if (frame.midi === null || frame.pitchHz === null) {
      this.noteName.textContent = '–';
      this.noteOctave.textContent = '';
      this.detail.textContent = 'No clear pitch';
      this.needle.style.transform = 'translateX(0)';
    } else {
      const note = describeNote(frame.midi);
      this.noteName.textContent = note.name;
      this.noteOctave.textContent = String(note.octave);
      this.detail.textContent = `${formatHz(frame.pitchHz)} · ${formatCents(note.cents)}`;
      const width = this.needle.parentElement?.clientWidth ?? 200;
      this.needle.style.transform = `translateX(${centsToOffset(note.cents, width).toFixed(1)}px)`;
    }
  }

  setProgress(seconds: number, progress: number): void {
    this.progressBar.style.transform = `scaleX(${Math.min(1, progress).toFixed(4)})`;
    this.progressLabel.textContent = `${formatSeconds(seconds)} of ${Math.round(this.maxSeconds)} s`;
  }

  private drawSpectrum(bands: Float32Array, hue: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const canvas = this.spectrum;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (width === 0 || height === 0) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    const gap = 2 * ratio;
    const barWidth = (width - gap * (bands.length - 1)) / bands.length;
    ctx.fillStyle = `hsl(${Math.round(hue * 360)} 75% 66%)`;
    for (let i = 0; i < bands.length; i++) {
      const h = Math.max(ratio, bands[i]! * height);
      ctx.fillRect(i * (barWidth + gap), height - h, barWidth, h);
    }
  }
}

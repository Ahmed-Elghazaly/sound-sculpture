/**
 * Small music-theory helpers: hertz ↔ MIDI, note names and colour.
 */

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;

/** Concert pitch: A4 = MIDI 69 = 440 Hz. */
export const A4_HZ = 440;
export const A4_MIDI = 69;

/** Fractional MIDI note number for a frequency. */
export function frequencyToMidi(hz: number): number {
  return A4_MIDI + 12 * Math.log2(hz / A4_HZ);
}

export function midiToFrequency(midi: number): number {
  return A4_HZ * 2 ** ((midi - A4_MIDI) / 12);
}

/** Pitch class 0..11 (C = 0) of the nearest semitone. */
export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

export interface NoteReading {
  /** e.g. "A", "C♯" */
  readonly name: string;
  /** Scientific pitch notation octave, e.g. 4 for A4. */
  readonly octave: number;
  /** Deviation from the nearest semitone, −50..+50 cents. */
  readonly cents: number;
}

/** Name the nearest equal-tempered note and how far off it is. */
export function describeNote(midi: number): NoteReading {
  const nearest = Math.round(midi);
  return {
    name: NOTE_NAMES[pitchClass(nearest)]!,
    octave: Math.floor(nearest / 12) - 1,
    cents: Math.round((midi - nearest) * 100),
  };
}

/**
 * Hue (0..1) for a pitch, arranged around the **circle of fifths** rather than
 * chromatically. Notes a fifth apart (C→G→D…) sound related, so they get
 * neighbouring hues: a melody in one key paints a harmonious band of colour,
 * and a key change visibly shifts the palette. Fractional MIDI values blend
 * smoothly between neighbours so vibrato shimmers instead of flickering.
 */
export function pitchHue(midi: number): number {
  const semitone = ((midi % 12) + 12) % 12;
  const lower = Math.floor(semitone);
  const t = semitone - lower;
  const hueLow = ((lower * 7) % 12) / 12;
  const hueHigh = ((((lower + 1) % 12) * 7) % 12) / 12;
  return lerpHue(hueLow, hueHigh, t);
}

/** Interpolate between two hues the short way round the colour wheel. */
export function lerpHue(a: number, b: number, t: number): number {
  let delta = b - a;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  return (((a + delta * t) % 1) + 1) % 1;
}

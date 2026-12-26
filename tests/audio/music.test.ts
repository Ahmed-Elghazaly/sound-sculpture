import { describe, expect, it } from 'vitest';
import { describeNote, frequencyToMidi, lerpHue, midiToFrequency, pitchClass, pitchHue } from '../../src/audio/music';

describe('frequency ↔ MIDI', () => {
  it('maps concert A and middle C', () => {
    expect(frequencyToMidi(440)).toBeCloseTo(69, 10);
    expect(frequencyToMidi(261.6256)).toBeCloseTo(60, 4);
  });

  it('round-trips', () => {
    for (const midi of [21, 48.5, 60, 69, 108]) expect(frequencyToMidi(midiToFrequency(midi))).toBeCloseTo(midi, 10);
  });

  it('an octave is 12 semitones', () => {
    expect(frequencyToMidi(880) - frequencyToMidi(440)).toBeCloseTo(12, 10);
  });
});

describe('describeNote', () => {
  it('names notes with scientific octave numbers', () => {
    expect(describeNote(69)).toEqual({ name: 'A', octave: 4, cents: 0 });
    expect(describeNote(60)).toEqual({ name: 'C', octave: 4, cents: 0 });
    expect(describeNote(59)).toEqual({ name: 'B', octave: 3, cents: 0 });
  });

  it('reports cents off the nearest note', () => {
    expect(describeNote(69.3)).toEqual({ name: 'A', octave: 4, cents: 30 });
    expect(describeNote(60.6)).toEqual({ name: 'C♯', octave: 4, cents: -40 });
  });
});

describe('pitchClass', () => {
  it('wraps into 0..11, including negative numbers', () => {
    expect(pitchClass(60)).toBe(0);
    expect(pitchClass(71)).toBe(11);
    expect(pitchClass(-1)).toBe(11);
  });
});

describe('pitchHue (circle of fifths)', () => {
  const step = (a: number, b: number): number => {
    const d = Math.abs(a - b);
    return Math.min(d, 1 - d);
  };

  it('puts notes a fifth apart next to each other on the colour wheel', () => {
    expect(step(pitchHue(60), pitchHue(67))).toBeCloseTo(1 / 12, 10); // C → G
    expect(step(pitchHue(67), pitchHue(62))).toBeCloseTo(1 / 12, 10); // G → D
  });

  it('puts a semitone far apart (they are distant in harmony)', () => {
    expect(step(pitchHue(60), pitchHue(61))).toBeCloseTo(5 / 12, 10);
  });

  it('gives the same hue to the same note in every octave', () => {
    expect(pitchHue(57)).toBeCloseTo(pitchHue(69), 10);
  });

  it('is continuous between semitones, so vibrato shimmers rather than flickers', () => {
    expect(step(pitchHue(60.999), pitchHue(61))).toBeLessThan(0.002);
    expect(step(pitchHue(60.5), pitchHue(60))).toBeGreaterThan(0);
  });

  it('always stays in 0..1', () => {
    for (let m = -24; m < 140; m += 0.37) {
      const h = pitchHue(m);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });
});

describe('lerpHue', () => {
  it('takes the short way round', () => {
    expect(lerpHue(0.9, 0.1, 0.5)).toBeCloseTo(0, 10);
    expect(lerpHue(0.1, 0.9, 0.5)).toBeCloseTo(0, 10);
    expect(lerpHue(0.2, 0.4, 0.5)).toBeCloseTo(0.3, 10);
  });
});

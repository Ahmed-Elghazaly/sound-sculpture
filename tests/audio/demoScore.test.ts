import { describe, expect, it } from 'vitest';
import { AUDIO, SCULPTURE } from '../../src/config';
import { DEMO_LENGTH_BEATS, DEMO_SCORE, beatsToSeconds } from '../../src/audio/demoScore';
import { midiToFrequency } from '../../src/audio/music';

describe('demo score', () => {
  it('is in order and every note is well formed', () => {
    for (let i = 1; i < DEMO_SCORE.length; i++)
      expect(DEMO_SCORE[i]!.start).toBeGreaterThanOrEqual(DEMO_SCORE[i - 1]!.start);
    for (const note of DEMO_SCORE) {
      expect(note.length).toBeGreaterThan(0);
      for (const v of [note.velocity, note.brightness, note.vibrato]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('only uses pitches the detector can hear', () => {
    for (const note of DEMO_SCORE.filter((n) => n.voice !== 'breath')) {
      const hz = midiToFrequency(note.midi);
      expect(hz).toBeGreaterThan(AUDIO.minPitchHz);
      expect(hz).toBeLessThan(AUDIO.maxPitchHz);
    }
  });

  it('shows off every voice', () => {
    expect(new Set(DEMO_SCORE.map((n) => n.voice))).toEqual(new Set(['voice', 'pluck', 'breath']));
  });

  it('fits inside one sculpture, so the intro is a whole piece', () => {
    const seconds = beatsToSeconds(DEMO_LENGTH_BEATS);
    expect(seconds).toBeLessThan(SCULPTURE.maxRings / SCULPTURE.ringsPerSecond);
    expect(beatsToSeconds(4, 120)).toBe(2);
  });
});

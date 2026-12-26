import { describe, expect, it } from 'vitest';
import { centsToOffset, formatCents, formatHz, formatSeconds } from '../../src/ui/format';
import { MAPPING } from '../../src/ui/content';

describe('formatting', () => {
  it('formats readouts', () => {
    expect(formatSeconds(12.345)).toBe('12.3 s');
    expect(formatSeconds(-1)).toBe('0.0 s');
    expect(formatHz(440.4)).toBe('440 Hz');
    expect(formatHz(1318.5)).toBe('1.32 kHz');
    expect(formatCents(0)).toBe('in tune');
    expect(formatCents(12)).toBe('+12 cents');
    expect(formatCents(-7)).toBe('−7 cents');
  });

  it('places the tuning needle and clamps it to the meter', () => {
    expect(centsToOffset(0, 200)).toBe(0);
    expect(centsToOffset(25, 200)).toBe(50);
    expect(centsToOffset(-80, 200)).toBe(-100);
  });

  it('explains every sound-to-form mapping', () => {
    expect(MAPPING.map((m) => m.sound)).toEqual([
      'Loudness',
      'Pitch',
      'Brightness',
      'Spectrum',
      'Noisiness',
      'Attacks',
    ]);
  });
});

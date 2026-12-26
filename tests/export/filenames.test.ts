import { describe, expect, it } from 'vitest';
import { exportFilename } from '../../src/export/filenames';

describe('exportFilename', () => {
  it('stamps the local date and time and normalises the extension', () => {
    const date = new Date(2026, 0, 5, 9, 7);
    expect(exportFilename('png', date)).toBe('sound-sculpture-2026-01-05-0907.png');
    expect(exportFilename('.stl', date)).toBe('sound-sculpture-2026-01-05-0907.stl');
  });

  it('defaults to now', () => {
    expect(exportFilename('glb')).toMatch(/^sound-sculpture-\d{4}-\d{2}-\d{2}-\d{4}\.glb$/);
  });
});

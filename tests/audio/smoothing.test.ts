import { describe, expect, it } from 'vitest';
import { EnvelopeFollower, PitchStabiliser, median, smoothingAlpha } from '../../src/audio/smoothing';

describe('smoothingAlpha', () => {
  it('gives the same result at any frame rate', () => {
    const run = (fps: number): number => {
      let value = 0;
      for (let i = 0; i < fps; i++) value += (1 - value) * smoothingAlpha(1 / fps, 0.25);
      return value;
    };
    expect(run(30)).toBeCloseTo(run(60), 10);
    expect(run(144)).toBeCloseTo(run(60), 10);
    expect(run(60)).toBeCloseTo(1 - Math.exp(-4), 10);
  });

  it('handles the edge cases', () => {
    expect(smoothingAlpha(0.016, 0)).toBe(1);
    expect(smoothingAlpha(0, 0.1)).toBe(0);
  });
});

describe('EnvelopeFollower', () => {
  it('rises with the attack time and falls with the release time', () => {
    const follower = new EnvelopeFollower(0.01, 0.5);
    follower.update(1, 0.02);
    const risen = follower.value;
    expect(risen).toBeGreaterThan(0.8);
    follower.update(0, 0.02);
    expect(follower.value).toBeGreaterThan(risen * 0.9);
    follower.reset();
    expect(follower.value).toBe(0);
  });
});

describe('median', () => {
  it('handles odd, even and empty lists without mutating them', () => {
    const values = [5, 1, 3];
    expect(median(values)).toBe(3);
    expect(values).toEqual([5, 1, 3]);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});

describe('PitchStabiliser', () => {
  const dt = 1 / 60;

  it('ignores a single-frame octave error', () => {
    const stabiliser = new PitchStabiliser(5, 0.25, 0.05);
    for (let i = 0; i < 5; i++) stabiliser.update(57, dt);
    expect(stabiliser.update(69, dt)).toBeCloseTo(57, 6);
  });

  it('holds the last pitch through a short unvoiced gap, then lets go', () => {
    const stabiliser = new PitchStabiliser(5, 0.25, 0.05);
    for (let i = 0; i < 5; i++) stabiliser.update(60, dt);
    expect(stabiliser.update(null, 0.1)).toBeCloseTo(60, 6);
    expect(stabiliser.update(null, 0.2)).toBeNull();
  });

  it('snaps to a new note but glides through small changes', () => {
    const stabiliser = new PitchStabiliser(1, 0.25, 0.05);
    stabiliser.update(60, dt);
    expect(stabiliser.update(67, dt)).toBe(67);
    const glided = stabiliser.update(67.4, dt)!;
    expect(glided).toBeGreaterThan(67);
    expect(glided).toBeLessThan(67.4);
  });

  it('treats NaN as unvoiced', () => {
    const stabiliser = new PitchStabiliser(3, 0.25, 0.05);
    expect(stabiliser.update(Number.NaN, dt)).toBeNull();
  });
});

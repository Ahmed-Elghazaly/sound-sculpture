import { describe, expect, it } from 'vitest';
import { frameSculpture } from '../../src/render/framing';

describe('frameSculpture', () => {
  it('aims at the middle of the sculpture', () => {
    expect(frameSculpture(4, 1, 38, 1.6).targetY).toBe(2);
  });

  it('backs off as the sculpture grows', () => {
    expect(frameSculpture(6, 1, 38, 1.6).distance).toBeGreaterThan(frameSculpture(3, 1, 38, 1.6).distance);
    expect(frameSculpture(3, 2, 38, 1.6).distance).toBeGreaterThan(frameSculpture(3, 1, 38, 1.6).distance);
  });

  it('backs off further on a tall, narrow phone screen', () => {
    expect(frameSculpture(3, 1.5, 38, 0.5).distance).toBeGreaterThan(frameSculpture(3, 1.5, 38, 1.6).distance);
  });

  it('backs off to fit the space left free by panels', () => {
    // On a wide screen height is the limit, so halving the free height doubles the distance.
    const full = frameSculpture(3, 1, 38, 2).distance;
    expect(frameSculpture(3, 1, 38, 2, 1, 0.5).distance).toBeCloseTo(full * 2, 6);
    expect(frameSculpture(3, 1, 38, 2, 0.5, 1).distance).toBeGreaterThan(frameSculpture(3, 1, 38, 2).distance);
  });

  it('never frames tighter than an empty stage', () => {
    expect(frameSculpture(0, 0, 38, 1.6).distance).toBe(frameSculpture(0.5, 0.5, 38, 1.6).distance);
  });
});

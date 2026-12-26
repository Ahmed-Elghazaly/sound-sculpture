// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { detectCapabilities, readEnvironment, type Environment } from '../../src/app/capabilities';

const ok: Environment = {
  isSecureContext: true,
  hasGetUserMedia: true,
  hasAudioContext: true,
  policyAllowsMicrophone: true,
  canCreateWebGL: true,
  prefersReducedMotion: false,
};

describe('detectCapabilities', () => {
  it('reports a fully capable browser', () => {
    expect(detectCapabilities(ok)).toEqual({
      webgl: true,
      webAudio: true,
      microphone: 'available',
      reducedMotion: false,
    });
  });

  it.each([
    [{ isSecureContext: false }, 'insecure-context'],
    [{ hasGetUserMedia: false }, 'unsupported'],
    [{ policyAllowsMicrophone: false }, 'blocked-by-embed'],
    [{ policyAllowsMicrophone: undefined }, 'available'],
  ] as const)('microphone: %o → %s', (patch, expected) => {
    expect(detectCapabilities({ ...ok, ...patch }).microphone).toBe(expected);
  });

  it('passes WebGL, Web Audio and motion preferences through', () => {
    expect(
      detectCapabilities({ ...ok, canCreateWebGL: false, hasAudioContext: false, prefersReducedMotion: true }),
    ).toMatchObject({
      webgl: false,
      webAudio: false,
      reducedMotion: true,
    });
  });
});

describe('readEnvironment', () => {
  it('reads the real browser without throwing', () => {
    const env = readEnvironment(window);
    expect(typeof env.isSecureContext).toBe('boolean');
    expect(env.canCreateWebGL).toBe(false); // jsdom has no WebGL
  });

  it('respects a permissions policy that forbids the microphone', () => {
    Object.defineProperty(document, 'permissionsPolicy', {
      configurable: true,
      value: { allowsFeature: (feature: string) => feature !== 'microphone' },
    });
    expect(readEnvironment(window).policyAllowsMicrophone).toBe(false);
    Object.defineProperty(document, 'permissionsPolicy', {
      configurable: true,
      value: {
        allowsFeature: () => {
          throw new Error('unsupported');
        },
      },
    });
    expect(readEnvironment(window).policyAllowsMicrophone).toBeUndefined();
  });
});

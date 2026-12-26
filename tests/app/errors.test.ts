import { describe, expect, it } from 'vitest';
import { AudioStartError } from '../../src/audio/AudioEngine';
import { explainMicrophoneSupport, explainStartError } from '../../src/app/errors';

describe('explainMicrophoneSupport', () => {
  it('says nothing when the microphone can be used', () => {
    expect(explainMicrophoneSupport('available')).toBeNull();
  });

  it.each(['insecure-context', 'blocked-by-embed', 'unsupported'] as const)(
    'explains %s and offers the demo',
    (support) => {
      const message = explainMicrophoneSupport(support)!;
      expect(message.title.length).toBeGreaterThan(0);
      expect(message.offerDemo).toBe(true);
    },
  );
});

describe('explainStartError', () => {
  it.each([
    ['NotAllowedError', /declined/],
    ['PermissionDeniedError', /declined/],
    ['NotFoundError', /No microphone/],
    ['NotReadableError', /busy/],
    ['SecurityError', /blocked/],
    ['NotSupportedError', /can't use the microphone/],
  ])('explains %s', (name, title) => {
    const error = Object.assign(new Error('x'), { name });
    expect(explainStartError(error).title).toMatch(title);
  });

  it('blames the embedding frame, not the person, when the page is embedded', () => {
    const denied = Object.assign(new Error('x'), { name: 'NotAllowedError' });
    expect(explainStartError(denied, true).title).toMatch(/isn't available in this view/);
    expect(explainStartError(denied, false).title).toMatch(/declined/);
  });

  it('explains file problems without offering the demo', () => {
    expect(explainStartError(new AudioStartError('file-too-large', 'big'))).toMatchObject({
      offerDemo: false,
      title: /too large/,
    });
    expect(explainStartError(new AudioStartError('file-unreadable', 'bad')).title).toMatch(/couldn't be played/);
    expect(explainStartError(new AudioStartError('no-audio-support', 'no')).title).toMatch(/can't process audio/);
  });

  it('has a kind fallback for anything else', () => {
    expect(explainStartError('weird').title).toMatch(/went wrong/);
    expect(explainStartError(null).offerDemo).toBe(true);
  });
});

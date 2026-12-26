import type { MicrophoneSupport } from './capabilities';

/** A problem explained in plain words, with what the person can do next. */
export interface FriendlyError {
  readonly title: string;
  readonly detail: string;
  /** Whether to point the person at demo mode as an alternative. */
  readonly offerDemo: boolean;
}

/** Why the microphone can't be used, before anyone clicks. `null` = it can. */
export function explainMicrophoneSupport(support: MicrophoneSupport): FriendlyError | null {
  switch (support) {
    case 'available':
      return null;
    case 'insecure-context':
      return {
        title: 'The microphone needs a secure page',
        detail: 'Browsers only allow the microphone on https:// or localhost. Open the app from a secure address.',
        offerDemo: true,
      };
    case 'blocked-by-embed':
      return {
        title: 'The microphone is switched off in this view',
        detail:
          'This page is embedded somewhere that does not allow microphone access. The demo and your own audio files work here; open the app on its own to sing.',
        offerDemo: true,
      };
    case 'unsupported':
      return {
        title: "This browser can't use the microphone",
        detail: 'Try a current version of Chrome, Edge, Firefox or Safari.',
        offerDemo: true,
      };
  }
}

/**
 * Turn whatever `getUserMedia` or decoding threw into something readable.
 * `embedded` says whether the page runs inside another page's frame, where a
 * "not allowed" usually means the frame forbids the microphone rather than
 * that the person said no.
 */
export function explainStartError(error: unknown, embedded = false): FriendlyError {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  switch (code || name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      if (embedded) {
        return {
          title: "The microphone isn't available in this view",
          detail:
            'This page is shown inside another page, which may not allow microphone access. The demo and your own audio files work here; open the app on its own to sing.',
          offerDemo: true,
        };
      }
      return {
        title: 'Microphone access was declined',
        detail: 'To sing into the sculpture, allow the microphone from the icon in your address bar, then try again.',
        offerDemo: true,
      };
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return {
        title: 'No microphone found',
        detail: 'Plug in or switch on a microphone, then try again.',
        offerDemo: true,
      };
    case 'NotReadableError':
    case 'TrackStartError':
      return {
        title: 'The microphone is busy',
        detail: 'Another app or tab may be using it. Close it and try again.',
        offerDemo: true,
      };
    case 'SecurityError':
      return {
        title: 'The microphone is blocked here',
        detail: 'The browser or this page’s settings forbid microphone access.',
        offerDemo: true,
      };
    case 'NotSupportedError':
      return {
        title: "This browser can't use the microphone",
        detail: 'Try a current version of Chrome, Edge, Firefox or Safari.',
        offerDemo: true,
      };
    case 'file-too-large':
      return { title: 'That file is too large', detail: 'Pick an audio file under 80 MB.', offerDemo: false };
    case 'file-unreadable':
      return {
        title: "That file couldn't be played",
        detail: 'Use a common audio format such as MP3, WAV, OGG or M4A.',
        offerDemo: false,
      };
    case 'no-audio-support':
      return {
        title: "This browser can't process audio",
        detail: 'Try a current version of Chrome, Edge, Firefox or Safari.',
        offerDemo: false,
      };
    default:
      return {
        title: 'Something went wrong starting the sound',
        detail: 'Please try again. If it keeps happening, try the demo.',
        offerDemo: true,
      };
  }
}

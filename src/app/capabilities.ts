/**
 * Feature detection, done once at start-up so the UI can explain up front what
 * will and won't work, instead of failing after a click.
 */

export type MicrophoneSupport =
  /** getUserMedia exists and nothing forbids it. The user may still say no. */
  | 'available'
  /** Page is served over plain http: browsers only expose the mic on https/localhost. */
  | 'insecure-context'
  /** The page is embedded in a frame whose permissions policy forbids the mic. */
  | 'blocked-by-embed'
  /** The browser has no getUserMedia at all. */
  | 'unsupported';

export interface Capabilities {
  readonly webgl: boolean;
  readonly webAudio: boolean;
  readonly microphone: MicrophoneSupport;
  readonly reducedMotion: boolean;
}

/** The slice of the browser environment detection depends on (injectable for tests). */
export interface Environment {
  readonly isSecureContext: boolean;
  readonly hasGetUserMedia: boolean;
  readonly hasAudioContext: boolean;
  /** `undefined` when the browser has no permissions/feature-policy API. */
  readonly policyAllowsMicrophone: boolean | undefined;
  readonly canCreateWebGL: boolean;
  readonly prefersReducedMotion: boolean;
}

export function detectCapabilities(env: Environment): Capabilities {
  return {
    webgl: env.canCreateWebGL,
    webAudio: env.hasAudioContext,
    microphone: microphoneSupport(env),
    reducedMotion: env.prefersReducedMotion,
  };
}

function microphoneSupport(env: Environment): MicrophoneSupport {
  if (!env.isSecureContext) return 'insecure-context';
  if (!env.hasGetUserMedia) return 'unsupported';
  if (env.policyAllowsMicrophone === false) return 'blocked-by-embed';
  return 'available';
}

interface PolicyApi {
  allowsFeature(feature: string): boolean;
}

/** Read the real browser environment. */
export function readEnvironment(win: Window = window): Environment {
  const doc = win.document as Document & { permissionsPolicy?: PolicyApi; featurePolicy?: PolicyApi };
  const policy = doc.permissionsPolicy ?? doc.featurePolicy;
  let policyAllowsMicrophone: boolean | undefined;
  try {
    policyAllowsMicrophone = policy?.allowsFeature('microphone');
  } catch {
    policyAllowsMicrophone = undefined;
  }
  // Loosely typed on purpose: the DOM typings promise these always exist,
  // but checking whether they really do is the whole point here.
  const loose = win as unknown as {
    isSecureContext?: boolean;
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
    matchMedia?: (query: string) => MediaQueryList;
    navigator: { mediaDevices?: { getUserMedia?: unknown } };
  };
  return {
    isSecureContext: loose.isSecureContext ?? false,
    hasGetUserMedia: typeof loose.navigator.mediaDevices?.getUserMedia === 'function',
    hasAudioContext: typeof loose.AudioContext === 'function' || typeof loose.webkitAudioContext === 'function',
    policyAllowsMicrophone,
    canCreateWebGL: canCreateWebGL(doc),
    prefersReducedMotion: loose.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };
}

function canCreateWebGL(doc: Document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

import type { SourceKind } from '../audio/types';

/**
 * The app's session lifecycle as a small, pure state machine.
 *
 *   idle ──start──▶ starting ──started──▶ live ◀──toggle-freeze──▶ frozen
 *    ▲                 │                   │  └──complete──▶ frozen (finished)
 *    └──start-failed───┘                   │
 *    └────────────────────stop─────────────┘
 *
 * Keeping transitions in a reducer means every UI control simply dispatches
 * an intent, and impossible states (e.g. "frozen" with no sound source) can't
 * be reached. The reducer is exhaustively unit-tested.
 */
export type Phase = 'idle' | 'starting' | 'live' | 'frozen';

export interface AppState {
  readonly phase: Phase;
  readonly source: SourceKind | null;
  /** The sculpture reached its maximum size. */
  readonly finished: boolean;
  readonly muted: boolean;
  readonly interfaceHidden: boolean;
}

export type Intent =
  | { readonly type: 'start'; readonly source: SourceKind }
  | { readonly type: 'started' }
  | { readonly type: 'start-failed' }
  | { readonly type: 'toggle-freeze' }
  | { readonly type: 'complete' }
  | { readonly type: 'new-sculpture' }
  | { readonly type: 'stop' }
  | { readonly type: 'toggle-mute' }
  | { readonly type: 'toggle-interface' };

export const initialState: AppState = {
  phase: 'idle',
  source: null,
  finished: false,
  muted: false,
  interfaceHidden: false,
};

export function reduce(state: AppState, intent: Intent): AppState {
  switch (intent.type) {
    case 'start':
      if (state.phase === 'starting') return state;
      return { ...state, phase: 'starting', source: intent.source, finished: false };
    case 'started':
      return state.phase === 'starting' ? { ...state, phase: 'live' } : state;
    case 'start-failed':
      return state.phase === 'starting' ? { ...state, phase: 'idle', source: null } : state;
    case 'toggle-freeze':
      if (state.finished) return state;
      if (state.phase === 'live') return { ...state, phase: 'frozen' };
      if (state.phase === 'frozen') return { ...state, phase: 'live' };
      return state;
    case 'complete':
      return state.phase === 'live' ? { ...state, phase: 'frozen', finished: true } : state;
    case 'new-sculpture':
      if (state.phase === 'live' || state.phase === 'frozen') return { ...state, phase: 'live', finished: false };
      return state;
    case 'stop':
      return { ...state, phase: 'idle', source: null, finished: false };
    case 'toggle-mute':
      return { ...state, muted: !state.muted };
    case 'toggle-interface':
      return { ...state, interfaceHidden: !state.interfaceHidden };
  }
}

/** Is the sculpture currently accepting new rings? */
export const isGrowing = (state: AppState): boolean => state.phase === 'live';

/** Is a sound source running (live or frozen)? */
export const hasSession = (state: AppState): boolean => state.phase === 'live' || state.phase === 'frozen';

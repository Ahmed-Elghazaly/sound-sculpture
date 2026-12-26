/**
 * Keyboard shortcuts, as a pure mapping from a key event to an action so the
 * bindings are documented and testable in one place.
 */
export type ShortcutAction = 'freeze' | 'new' | 'mute' | 'snapshot' | 'toggle-interface' | 'help' | 'close';

export interface KeyLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  /** The element that has focus, if any. */
  readonly target?: { readonly tagName?: string; readonly isContentEditable?: boolean } | null;
}

export const SHORTCUTS: ReadonlyArray<{
  readonly keys: string;
  readonly action: ShortcutAction;
  readonly label: string;
}> = [
  { keys: 'Space', action: 'freeze', label: 'Freeze or resume growing' },
  { keys: 'N', action: 'new', label: 'Start a new sculpture' },
  { keys: 'M', action: 'mute', label: 'Mute or unmute playback' },
  { keys: 'S', action: 'snapshot', label: 'Save a picture' },
  { keys: 'H', action: 'toggle-interface', label: 'Hide or show the interface' },
  { keys: '?', action: 'help', label: 'How it works' },
];

const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export function shortcutFor(event: KeyLike): ShortcutAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (event.key === 'Escape') return 'close';
  const tag = event.target?.tagName?.toUpperCase();
  if (event.target?.isContentEditable || (tag && TYPING.has(tag))) return null;
  // Space on a focused button should press that button, not freeze.
  if (event.key === ' ' && tag === 'BUTTON') return null;
  switch (event.key.toLowerCase()) {
    case ' ':
      return 'freeze';
    case 'n':
      return 'new';
    case 'm':
      return 'mute';
    case 's':
      return 'snapshot';
    case 'h':
      return 'toggle-interface';
    case '?':
      return 'help';
    default:
      return null;
  }
}

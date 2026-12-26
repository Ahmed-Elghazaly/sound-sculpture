import { describe, expect, it } from 'vitest';
import { hasSession, initialState, isGrowing, reduce, type AppState, type Intent } from '../../src/app/state';

const play = (...intents: Intent[]): AppState => intents.reduce(reduce, initialState);
const start: Intent = { type: 'start', source: 'demo' };

describe('app state machine', () => {
  it('starts idle with nothing running', () => {
    expect(initialState.phase).toBe('idle');
    expect(hasSession(initialState)).toBe(false);
    expect(isGrowing(initialState)).toBe(false);
  });

  it('goes idle → starting → live', () => {
    expect(play(start).phase).toBe('starting');
    const live = play(start, { type: 'started' });
    expect(live).toMatchObject({ phase: 'live', source: 'demo' });
    expect(isGrowing(live)).toBe(true);
  });

  it('returns to idle if starting fails', () => {
    expect(play(start, { type: 'start-failed' })).toMatchObject({ phase: 'idle', source: null });
  });

  it('ignores a second start while one is in progress', () => {
    const starting = play(start);
    expect(reduce(starting, { type: 'start', source: 'microphone' })).toBe(starting);
  });

  it('freezes and resumes', () => {
    const frozen = play(start, { type: 'started' }, { type: 'toggle-freeze' });
    expect(frozen.phase).toBe('frozen');
    expect(hasSession(frozen)).toBe(true);
    expect(isGrowing(frozen)).toBe(false);
    expect(reduce(frozen, { type: 'toggle-freeze' }).phase).toBe('live');
  });

  it('cannot freeze, finish or renew without a session', () => {
    for (const type of ['toggle-freeze', 'complete', 'new-sculpture', 'started', 'start-failed'] as const) {
      expect(reduce(initialState, { type })).toBe(initialState);
    }
  });

  it('finishes into a frozen state that only a new sculpture leaves', () => {
    const finished = play(start, { type: 'started' }, { type: 'complete' });
    expect(finished).toMatchObject({ phase: 'frozen', finished: true });
    expect(reduce(finished, { type: 'toggle-freeze' })).toBe(finished);
    expect(reduce(finished, { type: 'complete' })).toBe(finished);
    expect(reduce(finished, { type: 'new-sculpture' })).toMatchObject({ phase: 'live', finished: false });
  });

  it('stops back to idle from anywhere', () => {
    expect(play(start, { type: 'started' }, { type: 'stop' })).toMatchObject({ phase: 'idle', source: null });
  });

  it('toggles mute and the interface independently of the phase', () => {
    const state = play({ type: 'toggle-mute' }, { type: 'toggle-interface' });
    expect(state).toMatchObject({ muted: true, interfaceHidden: true, phase: 'idle' });
  });
});

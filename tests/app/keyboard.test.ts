import { describe, expect, it } from 'vitest';
import { SHORTCUTS, shortcutFor } from '../../src/app/keyboard';

describe('shortcutFor', () => {
  it.each([
    [' ', 'freeze'],
    ['n', 'new'],
    ['N', 'new'],
    ['m', 'mute'],
    ['s', 'snapshot'],
    ['h', 'toggle-interface'],
    ['?', 'help'],
    ['Escape', 'close'],
  ])('maps %j to %s', (key, action) => {
    expect(shortcutFor({ key })).toBe(action);
  });

  it('leaves browser and OS shortcuts alone', () => {
    expect(shortcutFor({ key: 's', ctrlKey: true })).toBeNull();
    expect(shortcutFor({ key: 's', metaKey: true })).toBeNull();
    expect(shortcutFor({ key: 'n', altKey: true })).toBeNull();
  });

  it('does not steal keys while typing', () => {
    expect(shortcutFor({ key: 'n', target: { tagName: 'input' } })).toBeNull();
    expect(shortcutFor({ key: 'n', target: { tagName: 'DIV', isContentEditable: true } })).toBeNull();
  });

  it('lets Space press a focused button', () => {
    expect(shortcutFor({ key: ' ', target: { tagName: 'BUTTON' } })).toBeNull();
    expect(shortcutFor({ key: 'n', target: { tagName: 'BUTTON' } })).toBe('new');
  });

  it('ignores other keys', () => {
    expect(shortcutFor({ key: 'x' })).toBeNull();
  });

  it('documents every action it handles', () => {
    expect(new Set(SHORTCUTS.map((s) => s.action))).toEqual(
      new Set(['freeze', 'new', 'mute', 'snapshot', 'toggle-interface', 'help']),
    );
  });
});

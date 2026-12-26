// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { byId, el } from '../../src/ui/dom';

describe('dom helpers', () => {
  it('finds typed elements and fails loudly when one is missing or the wrong kind', () => {
    document.body.innerHTML = '<button id="go">Go</button><div id="box"></div>';
    expect(byId('go', HTMLButtonElement).textContent).toBe('Go');
    expect(byId('box')).toBeInstanceOf(HTMLElement);
    expect(() => byId('nope')).toThrow(/#nope/);
    expect(() => byId('box', HTMLButtonElement)).toThrow(/HTMLButtonElement/);
  });

  it('creates elements with text, never parsing it as HTML', () => {
    const node = el('p', '<b>hi</b>', 'note');
    expect(node.textContent).toBe('<b>hi</b>');
    expect(node.querySelector('b')).toBeNull();
    expect(node.className).toBe('note');
    expect(el('li').textContent).toBe('');
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBrowserSaver, createHostSaver, resolveSaver, type HostDownloads } from '../../src/export/savers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('createBrowserSaver', () => {
  it('clicks a temporary download link, then tidies up', async () => {
    vi.useFakeTimers();
    const created = vi.fn(() => 'blob:fake');
    const revoked = vi.fn();
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('shape.stl');
      expect(this.href).toBe('blob:fake');
    });
    const saver = createBrowserSaver();
    expect(saver.formats.has('glb')).toBe(true);
    await expect(saver.save('shape.stl', new Blob(['x']))).resolves.toBe('saved');
    expect(click).toHaveBeenCalledOnce();
    expect(document.querySelector('a')).toBeNull();
    vi.runAllTimers();
    expect(revoked).toHaveBeenCalledWith('blob:fake');
  });
});

describe('createHostSaver', () => {
  const host = (save: HostDownloads['save']): HostDownloads => ({ save });

  it('saves through the host and offers only the formats it accepts', async () => {
    const save = vi.fn(() => Promise.resolve({ status: 'saved' }));
    const saver = createHostSaver(host(save));
    expect([...saver.formats]).toEqual(['png', 'stl']);
    await expect(saver.save('a.png', new Blob(['x']))).resolves.toBe('saved');
    expect(save).toHaveBeenCalledWith({ filename: 'a.png', data: expect.any(Blob) as Blob });
  });

  it('treats the viewer saying no as an outcome, not an error', async () => {
    const saver = createHostSaver(host(() => Promise.reject(Object.assign(new Error('no'), { code: 'declined' }))));
    await expect(saver.save('a.png', new Blob(['x']))).resolves.toBe('declined');
  });

  it('passes other failures on', async () => {
    const saver = createHostSaver(host(() => Promise.reject(new Error('boom'))));
    await expect(saver.save('a.png', new Blob(['x']))).rejects.toThrow('boom');
  });
});

describe('resolveSaver', () => {
  const windowWith = (claude: unknown): Window => ({ claude, document }) as unknown as Window;

  it('uses a normal download outside an artifact', async () => {
    expect((await resolveSaver(windowWith(undefined)))?.formats.has('glb')).toBe(true);
  });

  it('uses the host inside an artifact', async () => {
    const saver = await resolveSaver(
      windowWith({ use: () => Promise.resolve({ save: () => Promise.resolve({ status: 'saved' }) }) }),
    );
    expect(saver?.formats.has('glb')).toBe(false);
  });

  it('gives up cleanly when the host offers no downloads or fails', async () => {
    expect(await resolveSaver(windowWith({ use: () => Promise.resolve(null) }))).toBeNull();
    expect(await resolveSaver(windowWith({ use: () => Promise.reject(new Error('nope')) }))).toBeNull();
  });
});

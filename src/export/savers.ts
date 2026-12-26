/**
 * Where exported files go. The app runs in two very different places:
 *
 *  - a normal web page, where an `<a download>` click saves the file, and
 *  - a sandboxed Claude artifact, where page-started downloads are blocked and
 *    files are offered through the host's `downloads` capability instead
 *    (which accepts PNG and STL but not GLB).
 *
 * Both sit behind one small interface (a "port"), so the export code never
 * needs to know which one it is talking to.
 */

export type ExportFormat = 'png' | 'stl' | 'glb';

export type SaveOutcome = 'saved' | 'declined';

export interface FileSaver {
  /** Formats this saver can deliver. */
  readonly formats: ReadonlySet<ExportFormat>;
  save(filename: string, data: Blob): Promise<SaveOutcome>;
}

/** Saves by clicking a temporary `<a download>` link. */
export function createBrowserSaver(doc: Document = document): FileSaver {
  return {
    formats: new Set<ExportFormat>(['png', 'stl', 'glb']),
    save(filename, data) {
      const url = URL.createObjectURL(data);
      try {
        const link = doc.createElement('a');
        link.href = url;
        link.download = filename;
        link.rel = 'noopener';
        doc.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        // Revoke on the next tick: some browsers start the download lazily.
        setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 1000);
      }
      return Promise.resolve('saved');
    },
  };
}

/** The subset of the artifact host's `downloads` namespace we rely on. */
export interface HostDownloads {
  save(request: { filename: string; data: Blob }): Promise<{ status: string }>;
}

/** Saves through the Claude artifact host. */
export function createHostSaver(host: HostDownloads): FileSaver {
  return {
    formats: new Set<ExportFormat>(['png', 'stl']),
    async save(filename, data) {
      try {
        await host.save({ filename, data });
        return 'saved';
      } catch (error) {
        const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
        if (code === 'declined') return 'declined';
        throw error;
      }
    },
  };
}

interface ClaudeHost {
  use(name: string): Promise<unknown>;
}

/**
 * Pick the right saver for where the app is running. Resolves `null` when
 * saving isn't possible here at all (the export menu is then hidden).
 */
export async function resolveSaver(win: Window = window): Promise<FileSaver | null> {
  const host = (win as Window & { claude?: ClaudeHost }).claude;
  if (host && typeof host.use === 'function') {
    try {
      const downloads = (await host.use('downloads')) as HostDownloads | null;
      return downloads && typeof downloads.save === 'function' ? createHostSaver(downloads) : null;
    } catch {
      return null;
    }
  }
  return createBrowserSaver(win.document);
}

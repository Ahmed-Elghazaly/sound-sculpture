import { AudioEngine } from '../audio/AudioEngine';
import { pitchHue } from '../audio/music';
import { OfflinePreview } from '../audio/OfflinePreview';
import type { AudioFrame, SourceKind } from '../audio/types';
import { RENDER, SCULPTURE } from '../config';
import { exportGlb, exportStl } from '../export/exporters';
import { exportFilename } from '../export/filenames';
import { resolveSaver, type ExportFormat, type FileSaver } from '../export/savers';
import { Stage, createSculptureMaterial } from '../render/Stage';
import { Sculpture } from '../sculpture/Sculpture';
import { Sparks } from '../sculpture/Sparks';
import { MAPPING } from '../ui/content';
import { byId, el } from '../ui/dom';
import { Hud } from '../ui/Hud';
import { Toasts } from '../ui/Toasts';
import type { Capabilities } from './capabilities';
import { explainMicrophoneSupport, explainStartError, type FriendlyError } from './errors';
import { SHORTCUTS, shortcutFor, type ShortcutAction } from './keyboard';
import { hasSession, initialState, isGrowing, reduce, type AppState, type Intent } from './state';

/** Onset strength that throws a burst of sparks (on the rising edge). */
const SPARK_THRESHOLD = 0.5;
/** How long the intro sculpture takes to grow, whatever the frame rate. */
const PREVIEW_SECONDS = 4;

/**
 * The composition root: creates every part, wires DOM events to state
 * intents, and runs the single animation loop that pulls audio features,
 * grows the sculpture and renders.
 */
export class App {
  private state: AppState = initialState;
  private readonly engine = new AudioEngine();
  private readonly stage: Stage;
  private readonly sculpture: Sculpture;
  private readonly sparks: Sparks;
  private readonly hud = new Hud();
  private readonly toasts = new Toasts();
  private preview: OfflinePreview | null = null;
  /** `undefined` while we are still finding out how files can be saved here. */
  private saver: FileSaver | null | undefined = undefined;
  private lastTime = performance.now();
  private previousOnset = 0;
  private hue = 0.52;
  private madeOwnSculpture = false;

  private readonly ui = {
    start: byId('start'),
    lede: document.querySelector<HTMLElement>('.lede'),
    note: byId('start-note'),
    mic: byId('btn-mic', HTMLButtonElement),
    demo: byId('btn-demo', HTMLButtonElement),
    fileInput: byId('file-input', HTMLInputElement),
    hud: byId('hud'),
    dock: byId('dock'),
    freeze: byId('btn-freeze', HTMLButtonElement),
    newSculpture: byId('btn-new', HTMLButtonElement),
    mute: byId('btn-mute', HTMLButtonElement),
    exportButton: byId('btn-export', HTMLButtonElement),
    exportMenu: byId('export-menu'),
    source: byId('btn-source', HTMLButtonElement),
    help: byId('btn-help', HTMLButtonElement),
    helpStart: byId('btn-help-start', HTMLButtonElement),
    dialog: byId('help', HTMLDialogElement),
    drop: byId('drop-overlay'),
  };

  constructor(private readonly capabilities: Capabilities) {
    this.stage = new Stage(byId('stage'), capabilities.reducedMotion);
    this.sculpture = new Sculpture(createSculptureMaterial());
    this.sparks = new Sparks(capabilities.reducedMotion ? 300 : RENDER.maxSparks);
    this.sparks.setPixelRatio(this.stage.pixelRatio);
    this.stage.add(this.sculpture.object, this.sparks.object);
    this.engine.onEnded = () => {
      this.onFileEnded();
    };
    this.stage.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.showFatal(
        'The graphics card reset',
        'Reload the page to carry on. Your current sculpture could not be kept.',
      );
    });
  }

  mount(): void {
    this.fillHelp();
    this.bindEvents();
    this.explainMicrophone();
    void this.startPreview();
    void resolveSaver().then((saver) => {
      this.saver = saver;
      this.render();
    });
    this.render();
    window.addEventListener('resize', () => {
      this.render();
    });
    requestAnimationFrame(this.tick);
  }

  // ---- State ---------------------------------------------------------------

  private dispatch(intent: Intent): void {
    const next = reduce(this.state, intent);
    if (next === this.state) return;
    this.state = next;
    this.render();
  }

  /** Reflect state in the DOM. Cheap and idempotent: safe to call any time. */
  private render(): void {
    const { phase, source, muted, finished, interfaceHidden } = this.state;
    const session = hasSession(this.state);
    this.ui.start.hidden = session;
    this.ui.helpStart.hidden = session;
    this.ui.hud.hidden = !session;
    this.ui.dock.hidden = !session;
    document.body.classList.toggle('interface-hidden', interfaceHidden && session);

    const busy = phase === 'starting';
    for (const button of [this.ui.mic, this.ui.demo]) button.setAttribute('aria-busy', String(busy));

    const frozen = phase === 'frozen';
    this.ui.freeze.setAttribute('aria-pressed', String(frozen));
    this.ui.freeze.disabled = finished;
    this.setLabel(this.ui.freeze, frozen ? 'Resume' : 'Freeze');

    const monitorable = source === 'demo' || source === 'file';
    this.ui.mute.hidden = !monitorable;
    this.ui.mute.setAttribute('aria-pressed', String(muted));
    this.setLabel(this.ui.mute, muted ? 'Unmute' : 'Mute');

    const saver = this.saver;
    this.ui.exportButton.hidden = saver === null;
    this.ui.exportButton.disabled = saver === undefined;
    this.ui.exportButton.title = saver === undefined ? 'Getting ready to save…' : 'Save your sculpture';
    for (const item of this.ui.exportMenu.querySelectorAll<HTMLButtonElement>('[data-format]')) {
      item.hidden = !saver?.formats.has(item.dataset.format as ExportFormat);
    }
    this.stage.setAutoRotate(!this.capabilities.reducedMotion);
    this.frameFreeSpace(session);
  }

  // ---- Sessions ------------------------------------------------------------

  private async startSource(kind: SourceKind, file?: File): Promise<void> {
    if (this.state.phase === 'starting') return;
    this.closeMenu();
    this.dispatch({ type: 'start', source: kind });
    this.setNote(null);
    try {
      if (kind === 'microphone') await this.engine.startMicrophone();
      else if (kind === 'demo') await this.engine.startDemo();
      else if (file) await this.engine.startFile(file);
      this.engine.setMuted(this.state.muted);
    } catch (error) {
      this.dispatch({ type: 'start-failed' });
      this.setNote(explainStartError(error, window.self !== window.top));
      return;
    }
    this.preview = null;
    this.clearSculpture();
    this.madeOwnSculpture = true;
    this.dispatch({ type: 'started' });
    this.toasts.show(
      kind === 'microphone'
        ? 'Listening. Hum, sing or play to grow your sculpture. Silence pauses it.'
        : kind === 'demo'
          ? 'Playing the demo. Watch each phrase take shape.'
          : `Playing ${file?.name ?? 'your file'}.`,
    );
  }

  private stopSession(): void {
    this.engine.stop();
    this.closeMenu();
    this.dispatch({ type: 'stop' });
    if (this.ui.lede && this.madeOwnSculpture) {
      this.ui.lede.textContent =
        'Your last sculpture is still behind this card. Pick a sound to grow a new one: loud is wide, pitch is colour and sway, timbre carves petals and grain.';
    }
    this.ui.demo.focus();
  }

  private newSculpture(): void {
    if (!hasSession(this.state)) return;
    this.clearSculpture();
    this.dispatch({ type: 'new-sculpture' });
    this.toasts.show('Fresh start. Make a sound to begin.');
  }

  private clearSculpture(): void {
    this.sculpture.reset();
    this.sparks.clear();
    this.stage.resetView();
    this.previousOnset = 0;
  }

  private onFileEnded(): void {
    if (this.state.phase === 'live') this.dispatch({ type: 'toggle-freeze' });
    this.toasts.show('The file has finished. Save your sculpture, or pick another sound.', 6);
  }

  // ---- Frame loop ----------------------------------------------------------

  private readonly tick = (now: number): void => {
    requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (hasSession(this.state)) {
      const frame = this.engine.read();
      if (frame) this.handleFrame(frame, isGrowing(this.state), dt, true);
    } else if (this.state.phase === 'idle' && this.preview) {
      this.advancePreview(dt);
    }

    this.sparks.update(dt);
    this.stage.follow(this.sculpture.height, this.sculpture.maxExtent, dt);
    this.stage.render();
  };

  private handleFrame(frame: AudioFrame, growing: boolean, dt: number, live: boolean): void {
    this.sculpture.feed(frame, growing);
    if (frame.midi !== null) this.hue = pitchHue(frame.midi);

    const tip = this.sculpture.tip;
    if (tip && growing && frame.onset > SPARK_THRESHOLD && this.previousOnset <= SPARK_THRESHOLD) {
      this.sparks.burst(Math.round(18 + frame.onset * 60), tip.y, tip.radius, tip.color, tip.centerX, tip.centerZ);
    }
    this.previousOnset = frame.onset;

    const light = this.stage.tipLight;
    if (tip) {
      light.position.set(tip.centerX, tip.y + 0.25, tip.centerZ);
      light.color.copy(tip.color);
    }
    light.intensity += ((growing ? frame.level * 2.5 : 0) - light.intensity) * 0.15;

    if (!live) return;
    this.hud.update(frame, this.hue, dt);
    this.hud.setProgress(this.sculpture.seconds, this.sculpture.progress);
    if (this.sculpture.isComplete && this.state.phase === 'live') {
      this.dispatch({ type: 'complete' });
      this.toasts.show(
        `Finished: ${Math.round(SCULPTURE.maxRings / SCULPTURE.ringsPerSecond)} seconds of sound. Save it, or start a new one.`,
        7,
      );
    }
  }

  private async startPreview(): Promise<void> {
    if (!OfflinePreview.isSupported() || !this.capabilities.webAudio) return;
    const preview = new OfflinePreview(SCULPTURE.ringsPerSecond);
    try {
      await preview.render();
    } catch {
      return; // The preview is decoration: fail quietly.
    }
    if (this.state.phase === 'idle' && !this.madeOwnSculpture) this.preview = preview;
  }

  private advancePreview(dt: number): void {
    const preview = this.preview!;
    // With reduced motion the finished preview appears at once, no growth.
    const batch = this.capabilities.reducedMotion
      ? Infinity
      : Math.max(1, Math.ceil((preview.totalFrames * dt) / PREVIEW_SECONDS));
    for (let i = 0; i < batch; i++) {
      const frame = preview.next();
      if (!frame) {
        this.preview = null;
        return;
      }
      this.handleFrame(frame, true, dt / Math.min(batch, 60), false);
    }
  }

  // ---- Export --------------------------------------------------------------

  private async save(format: ExportFormat): Promise<void> {
    this.closeMenu();
    const saver = this.saver;
    if (!saver || !saver.formats.has(format)) return;
    if (format !== 'png' && this.sculpture.rings < 2) {
      this.toasts.show('Make some sound first, so there is something to save.');
      return;
    }
    try {
      let blob: Blob;
      if (format === 'png') {
        blob = await this.stage.capture();
      } else {
        const mesh = this.sculpture.toClosedMesh()!;
        blob = format === 'stl' ? exportStl(mesh) : await exportGlb(mesh);
      }
      const outcome = await saver.save(exportFilename(format), blob);
      if (outcome === 'saved') {
        this.toasts.show(
          format === 'stl'
            ? 'Saved a 3D-printable STL, 120 mm tall.'
            : format === 'glb'
              ? 'Saved a 3D model with colour.'
              : 'Saved a picture.',
        );
      }
    } catch {
      this.toasts.show('That file could not be saved. Please try again.');
    }
  }

  // ---- Events --------------------------------------------------------------

  private bindEvents(): void {
    const ui = this.ui;
    ui.mic.addEventListener('click', () => {
      const blocked = explainMicrophoneSupport(this.capabilities.microphone);
      if (blocked) {
        this.setNote(blocked);
        return;
      }
      void this.startSource('microphone');
    });
    ui.demo.addEventListener('click', () => void this.startSource('demo'));
    ui.fileInput.addEventListener('change', () => {
      const file = ui.fileInput.files?.[0];
      ui.fileInput.value = '';
      if (file) void this.startSource('file', file);
    });

    ui.freeze.addEventListener('click', () => {
      this.dispatch({ type: 'toggle-freeze' });
    });
    ui.newSculpture.addEventListener('click', () => {
      this.newSculpture();
    });
    ui.mute.addEventListener('click', () => {
      this.toggleMute();
    });
    ui.source.addEventListener('click', () => {
      this.stopSession();
    });
    ui.help.addEventListener('click', () => {
      this.openHelp();
    });
    ui.helpStart.addEventListener('click', () => {
      this.openHelp();
    });

    ui.exportButton.addEventListener('click', () => {
      if (ui.exportMenu.hidden) this.openMenu();
      else this.closeMenu();
    });
    ui.exportMenu.addEventListener('click', (event) => {
      const format = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-format]')?.dataset.format;
      if (format) void this.save(format as ExportFormat);
    });
    document.addEventListener('pointerdown', (event) => {
      if (!(event.target as HTMLElement).closest('.menu')) this.closeMenu();
    });

    window.addEventListener('keydown', (event) => {
      const action = shortcutFor({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        target: event.target instanceof HTMLElement ? event.target : null,
      });
      if (action && this.runShortcut(action)) event.preventDefault();
    });

    this.bindDragAndDrop();
  }

  /** Returns whether the shortcut did something (to decide on preventDefault). */
  private runShortcut(action: ShortcutAction): boolean {
    const session = hasSession(this.state);
    switch (action) {
      case 'freeze':
        if (!session) return false;
        this.dispatch({ type: 'toggle-freeze' });
        return true;
      case 'new':
        if (!session) return false;
        this.newSculpture();
        return true;
      case 'mute':
        if (!session) return false;
        this.toggleMute();
        return true;
      case 'snapshot':
        if (!this.saver) return false;
        void this.save('png');
        return true;
      case 'toggle-interface':
        if (!session) return false;
        this.dispatch({ type: 'toggle-interface' });
        return true;
      case 'help':
        this.openHelp();
        return true;
      case 'close':
        if (this.ui.exportMenu.hidden) return false;
        this.closeMenu();
        this.ui.exportButton.focus();
        return true;
    }
  }

  private bindDragAndDrop(): void {
    let depth = 0;
    const hasFiles = (event: DragEvent): boolean => Boolean(event.dataTransfer?.types.includes('Files'));
    window.addEventListener('dragenter', (event) => {
      if (!hasFiles(event)) return;
      depth++;
      this.ui.drop.hidden = false;
    });
    window.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) this.ui.drop.hidden = true;
    });
    window.addEventListener('dragover', (event) => {
      if (hasFiles(event)) event.preventDefault();
    });
    window.addEventListener('drop', (event) => {
      event.preventDefault();
      depth = 0;
      this.ui.drop.hidden = true;
      const file = event.dataTransfer?.files[0];
      if (!file) return;
      if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus)$/i.test(file.name)) {
        this.toasts.show('That doesn’t look like an audio file.');
        return;
      }
      if (hasSession(this.state)) this.engine.stop();
      void this.startSource('file', file);
    });
  }

  private toggleMute(): void {
    this.dispatch({ type: 'toggle-mute' });
    this.engine.setMuted(this.state.muted);
  }

  // ---- Small UI helpers ----------------------------------------------------

  private explainMicrophone(): void {
    const problem = explainMicrophoneSupport(this.capabilities.microphone);
    if (!problem) return;
    this.ui.mic.setAttribute('aria-disabled', 'true');
    this.setNote(problem);
  }

  private setNote(error: FriendlyError | null): void {
    const note = this.ui.note;
    note.replaceChildren();
    note.hidden = error === null;
    if (!error) return;
    note.append(el('strong', error.title), document.createTextNode(error.detail));
    // Point to the demo, unless the explanation already does.
    if (error.offerDemo && !/demo/i.test(error.detail)) {
      note.append(document.createTextNode(' The demo works without a microphone.'));
    }
  }

  /**
   * Tell the stage which part of the screen the panels cover, so the
   * sculpture is centred and sized in the space that is left: beside the
   * start card on a wide screen, above the panels on a phone.
   */
  private frameFreeSpace(session: boolean): void {
    const narrow = window.innerWidth <= 760;
    const top = (element: HTMLElement): number => window.innerHeight - element.getBoundingClientRect().top;
    if (!session) {
      const card = this.ui.start.getBoundingClientRect();
      this.stage.setInsets(narrow ? 0 : card.right, narrow ? top(this.ui.start) : 0);
    } else {
      this.stage.setInsets(0, narrow ? top(this.ui.hud) : top(this.ui.dock));
    }
  }

  private setLabel(button: HTMLButtonElement, text: string): void {
    const span = button.querySelector('span');
    if (span && span.textContent !== text) span.textContent = text;
  }

  private openMenu(): void {
    this.ui.exportMenu.hidden = false;
    this.ui.exportButton.setAttribute('aria-expanded', 'true');
    this.ui.exportMenu.querySelector<HTMLButtonElement>('[data-format]:not([hidden])')?.focus();
  }

  private closeMenu(): void {
    this.ui.exportMenu.hidden = true;
    this.ui.exportButton.setAttribute('aria-expanded', 'false');
  }

  private openHelp(): void {
    if (!this.ui.dialog.open) this.ui.dialog.showModal();
  }

  private fillHelp(): void {
    byId('mapping-list').replaceChildren(
      ...MAPPING.map(({ sound, form }) => {
        const item = el('li');
        item.append(el('strong', sound), el('span', form));
        return item;
      }),
    );
    byId('shortcut-list').replaceChildren(
      ...SHORTCUTS.map(({ keys, label }) => {
        const item = el('li');
        item.append(el('kbd', keys), el('span', label));
        return item;
      }),
    );
  }

  private showFatal(title: string, detail: string): void {
    byId('fatal-title').textContent = title;
    byId('fatal-detail').textContent = detail;
    byId('fatal').hidden = false;
  }
}

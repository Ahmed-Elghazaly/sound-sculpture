import './styles.css';
import { App } from './app/App';
import { detectCapabilities, readEnvironment } from './app/capabilities';

/**
 * Entry point: detect what the browser can do, then either start the app or
 * explain, in plain words, why it can't run here.
 */
function boot(): void {
  const capabilities = detectCapabilities(readEnvironment());
  const fatal = document.getElementById('fatal');
  if (!capabilities.webgl) {
    if (fatal) fatal.hidden = false;
    document.getElementById('start')?.setAttribute('hidden', '');
    return;
  }
  if (!capabilities.webAudio) {
    document.getElementById('fatal-title')!.textContent = "This browser can't process audio";
    document.getElementById('fatal-detail')!.textContent =
      'Sound you can see needs the Web Audio API. Try a current version of Chrome, Edge, Firefox or Safari.';
    if (fatal) fatal.hidden = false;
    document.getElementById('start')?.setAttribute('hidden', '');
    return;
  }
  try {
    const app = new App(capabilities);
    app.mount();
    // Handy for poking at the running app from the console during development.
    if (import.meta.env.DEV) Object.assign(window, { app });
  } catch (error) {
    console.error(error);
    if (fatal) fatal.hidden = false;
  }
}

boot();

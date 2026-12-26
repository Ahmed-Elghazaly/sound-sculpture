import { byId, el } from './dom';

/** Short, polite status messages announced to screen readers. */
export class Toasts {
  private readonly root = byId('toasts');

  show(message: string, seconds = 4): void {
    const toast = el('div', message, 'toast');
    this.root.appendChild(toast);
    while (this.root.children.length > 3) this.root.firstElementChild?.remove();
    setTimeout(() => {
      toast.remove();
    }, seconds * 1000);
  }
}

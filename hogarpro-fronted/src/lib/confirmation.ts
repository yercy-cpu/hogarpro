import { tx, getLanguage } from '../i18n/messages';
import { emitFeedback, prepareFeedback, stopFeedback } from './multimodal';
// A single controller serves the Astro slot in React and the standalone demo.
class Confirmation extends HTMLElement {
  private cleanup?: () => void;
  connectedCallback() {
    // Astro slots may connect before their children have been inserted.
    queueMicrotask(() => { if (this.isConnected) this.initialize(); });
  }
  disconnectedCallback() { this.cleanup?.(); }
  private initialize() {
    this.cleanup?.();
    const button = this.querySelector<HTMLButtonElement>('[data-confirm]')!;
    if (!button) return;
    let locked = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const state = (value: string) => {
      if (value === 'processing' && locked) return;
      if (value === 'success' && this.dataset.state !== 'processing') return;
      this.dataset.state = value;
      locked = value === 'processing' || value === 'success';
      button.disabled = locked;
      button.setAttribute('aria-busy', String(value === 'processing'));
      const message = value === 'processing' ? tx("Procesando solicitud...") : value === 'success' ? tx("Solicitud confirmada correctamente") : value === 'error' ? tx("No se pudo confirmar la solicitud. Inténtalo nuevamente") : '';
      this.querySelector('[data-label]')!.textContent = locked ? message : tx("Confirmar solicitud");
      this.querySelector('[data-symbol]')!.textContent = value === 'processing' ? '' : value === 'error' ? '!' : '✓';
      this.querySelector('[data-status]')!.textContent = value === 'error' ? '' : message;
      this.querySelector('[data-error]')!.textContent = value === 'error' ? message : '';
      if (value === 'processing') { prepareFeedback(); emitFeedback('progress'); }
      if (value === 'success') emitFeedback('success');
      if (value === 'error') emitFeedback('error');
      if (value === 'idle') stopFeedback();
    };
    const onState = (event: Event) => {
      const value = (event as CustomEvent<string>).detail;
      if (['processing', 'success', 'error'].includes(value)) {
        state(value);
      }
    };
    const form = this.closest('form');
    const demo = this.dataset.demo === 'true';
    const onSubmit = (event: Event) => {
      if (!demo) return;
      event.preventDefault();
      if (locked) return;
      state('processing');
      timer = setTimeout(() => state(form?.querySelector<HTMLInputElement>('[data-demo-error]')?.checked ? 'error' : 'success'), 650);
    };
    const reset = () => {
      clearTimeout(timer);
      state('idle');
    };
    this.addEventListener('confirmation-state', onState);
    form?.addEventListener('submit', onSubmit);
    form?.addEventListener('reset', reset);
    const translateVisible = () => this.querySelectorAll('[data-label],[data-status],[data-error]').forEach(element => { element.textContent = tx(element.textContent || ''); });
    window.addEventListener('hogarpro:language', translateVisible);
    this.cleanup = () => {
      clearTimeout(timer);
      this.removeEventListener('confirmation-state', onState);
      form?.removeEventListener('submit', onSubmit);
      form?.removeEventListener('reset', reset);
      window.removeEventListener('hogarpro:language', translateVisible);
      // Let a short result earcon finish if validation moves to another step.
    };
  }
}
if (!customElements.get('hp-confirmation')) customElements.define('hp-confirmation', Confirmation);

import { emitFeedback } from './multimodal';

// Native constraint validation runs before onSubmit and can report many fields.
// Emit only one error signature for that validation pass; preserve browser hints.
const pending = new WeakSet<HTMLFormElement>();
document.addEventListener('invalid', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement || input instanceof HTMLSelectElement || input instanceof HTMLTextAreaElement)) return;
  const form = input.form;
  if (!form || pending.has(form)) return;
  pending.add(form);
  emitFeedback('error');
  queueMicrotask(() => pending.delete(form));
}, true);

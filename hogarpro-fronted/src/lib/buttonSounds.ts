import { playActionSound } from './actionSound';

// Capture runs before React handlers, including handlers that open a dialog.
// Delegation also covers buttons rendered later by React and keyboard clicks.
document.addEventListener('click', (event: MouseEvent) => {
  if (event.button !== 0 || !(event.target instanceof Element)) return;
  const button = event.target.closest(
    'button, input[type="button"], input[type="submit"], input[type="reset"], a.btn, [role="button"], [role="switch"]'
  );
  if (!button || button.matches(':disabled, [aria-disabled="true"]') ||
      button.closest('[inert], [aria-disabled="true"], [data-no-button-sound]')) return;
  playActionSound();
}, { capture: true });

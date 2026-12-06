import { tx, getLanguage } from '../i18n/messages';
import { emitFeedback, prepareFeedback } from './multimodal';

export function voiceDecision(typed: string, spoken: string, changed: boolean, confidence: number) {
  if (!spoken.trim() || (confidence > 0 && confidence < .6)) return 'fallback';
  return changed && typed.trim().toLocaleLowerCase() !== spoken.trim().toLocaleLowerCase() ? 'conflict' : 'accept';
}

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  start(): void; abort(): void;
  onresult: ((event: any) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
const mounted = new WeakSet<HTMLElement>();
export function setupVoiceSearch(root: HTMLElement) {
  if (mounted.has(root) || !root.closest('form')) return;
  mounted.add(root);
  const input = root.querySelector('input')!;
  const dictate = root.querySelector<HTMLButtonElement>('[data-dictate]')!;
  const keyboard = root.querySelector<HTMLButtonElement>('[data-keyboard]')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  const dialog = root.querySelector('dialog')!;
  const typedChoice = root.querySelector<HTMLButtonElement>('[data-choose-typed]')!;
  const voiceChoice = root.querySelector<HTMLButtonElement>('[data-choose-voice]')!;
  const host = window as typeof window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const Engine = host.SpeechRecognition || host.webkitSpeechRecognition;
  let recognition: Recognition | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let session = 0, changed = false, spoken = '', active = false;
  input.value = new URLSearchParams(location.search).get('q') || '';
  function announce(text: string, error = false) { status.textContent = text; root.dataset.error = String(error); emitFeedback(error ? 'error' : 'success'); }
  function stop() {
    session++; active = false; clearTimeout(timer);
    root.dataset.listening = 'false'; dictate.ariaPressed = 'false';
    const previous = recognition; recognition = undefined;
    dictate.disabled = !Engine || getLanguage() === 'qu';
    try { previous?.abort(); } catch {}
  }
  function fallback(message: string) { stop(); announce(message + tx(" Sigue escribiendo; conservamos tu texto."), true); input.focus(); }
  function apply(value: string) {
    input.value = value.slice(0, 100);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    announce(tx("Búsqueda lista. Revisa el texto y pulsa Buscar."));
  }
  input.addEventListener('input', () => { if (active) changed = true; });
  keyboard.addEventListener('click', () => { prepareFeedback(); fallback(tx("Teclado activado.")); });
  if (!Engine) { dictate.disabled = true; status.textContent = tx("Este navegador no admite dictado. Puedes completar la búsqueda escribiendo."); }
  dictate.addEventListener('click', () => {
    if (!Engine || getLanguage() === 'qu') return;
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      prepareFeedback();
      fallback(tx("El dictado por voz requiere una conexión segura (HTTPS) y permisos de micrófono."));
      return;
    }
    prepareFeedback(); stop(); const token = session;
    changed = false; active = true;
    try {
      recognition = new Engine(); recognition.lang = getLanguage() === 'en' ? 'en-US' : 'es-PE'; recognition.interimResults = false; recognition.continuous = false;
      recognition.onresult = event => {
        if (token !== session) return;
        const result = event.results[event.resultIndex || 0][0];
        spoken = String(result.transcript || '').trim().slice(0, 100);
        const decision = voiceDecision(input.value, spoken, changed, result.confidence);
        stop();
        if (decision === 'fallback') return fallback(tx("No entendimos la voz con suficiente claridad."));
        if (decision === 'conflict') {
          typedChoice.textContent = tx("Usar teclado: ") + (input.value || tx("(vacío)"));
          voiceChoice.textContent = tx("Usar voz: ") + spoken;
          announce(tx("Hay dos textos diferentes. Confirma cuál deseas usar.")); dialog.showModal(); typedChoice.focus();
        } else apply(spoken);
      };
      recognition.onerror = event => {
        if (token !== session) return;
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        const reasons: Record<string, string> = {
          'not-allowed': tx("No se permitió usar el micrófono."),
          'service-not-allowed': tx("El navegador bloqueó el reconocimiento de voz. Revisa los permisos o usa el teclado."),
          'audio-capture': tx("No encontramos un micrófono disponible."),
          'no-speech': tx("No detectamos voz."),
          network: offline
            ? tx("No tienes conexión a internet para usar el dictado por voz.")
            : tx("Tu navegador no puede activar el servicio de dictado por voz en este momento. Verifica los permisos o escribe tu búsqueda."),
        };
        fallback(reasons[event.error] || tx("El dictado no pudo continuar."));
      };
      recognition.onend = () => { if (token === session) fallback(tx("El dictado terminó sin un texto válido.")); };
      dictate.disabled = true;
      root.dataset.listening = 'true'; dictate.ariaPressed = 'true';
      announce(tx("Escuchando… di el servicio o nombre del profesional."));
      timer = setTimeout(() => { if (token === session) fallback(tx("Se agotó el tiempo de escucha.")); }, 12000);
      recognition.start();
    } catch { fallback(tx("No pudimos iniciar el micrófono.")); }
  });
  typedChoice.addEventListener('click', () => { dialog.close(); apply(input.value); input.focus(); });
  voiceChoice.addEventListener('click', () => { dialog.close(); apply(spoken); input.focus(); });
  dialog.addEventListener('cancel', () => { announce(tx("Se conservó el texto escrito.")); input.focus(); });
  // Submitting while listening could navigate before a conflicting result arrives.
  root.closest('form')?.addEventListener('submit', event => {
    if (active || dialog.open) { event.preventDefault(); event.stopImmediatePropagation(); fallback(tx("Detuvimos el dictado. Revisa el texto y pulsa Buscar de nuevo.")); }
    else { prepareFeedback(); announce(tx("Buscando profesionales.")); }
  }, true);
  window.addEventListener('pagehide', stop);
  const changeLanguage = () => {
    stop();
    if (dialog.open) {
      typedChoice.textContent = tx('Usar teclado: ') + (input.value || tx('(vacío)'));
      voiceChoice.textContent = tx('Usar voz: ') + spoken;
    }
    status.textContent = tx(getLanguage() === 'qu'
      ? 'Para buscar en quechua, escribe en el campo. El reconocimiento de voz del navegador no garantiza soporte para este idioma.'
      : Engine ? 'Escribe o usa el micrófono para buscar.' : 'Este navegador no admite dictado. Puedes completar la búsqueda escribiendo.');
  };
  window.addEventListener('hogarpro:language', changeLanguage);
  changeLanguage();
}

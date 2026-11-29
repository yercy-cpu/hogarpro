import { tx, getLanguage } from '../i18n/messages';
import { emitFeedback, stopFeedback, getFeedbackPreferences, setFeedbackPreferences, states, labels, signatures, type FeedbackState } from './multimodal';
import { trialOrder, summarize, type Trial } from './discrimination';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const sound = byId<HTMLInputElement>('lab-sound');
const haptic = byId<HTMLInputElement>('lab-haptic');
const supported = typeof navigator.vibrate === 'function';
sound.checked = getFeedbackPreferences().sound;
haptic.checked = supported && getFeedbackPreferences().haptic;
haptic.disabled = !supported;
byId('lab-support').textContent = supported
  ? tx("API de vibración disponible; comprueba físicamente que el dispositivo vibre. La disponibilidad de la API no garantiza hardware ni permisos.")
  : tx("Este navegador no admite vibración. Puedes realizar la evaluación auditiva y documentar esta limitación.");
const updatePreferences = () => setFeedbackPreferences({ sound: sound.checked, haptic: haptic.checked });
sound.addEventListener('change', updatePreferences);
haptic.addEventListener('change', updatePreferences);
byId('lab-stop').addEventListener('click', () => {
  stopFeedback();
  clearTimeout(readyTimer);
  byId('lab-visual').textContent = tx("Señales detenidas.");
  if (pending) {
    pending = null; answers.disabled = true; participant.disabled = false; next.disabled = false;
    sound.disabled = false; haptic.disabled = !supported;
    document.querySelectorAll<HTMLButtonElement>('[data-play]').forEach(b => b.disabled = false);
    status.textContent = tx("Ensayo interrumpido; no se registró. Reproduce el mismo ensayo nuevamente.");
  }
});
document.querySelectorAll<HTMLButtonElement>('[data-play]').forEach(button => button.addEventListener('click', () => {
  const state = button.dataset.play as FeedbackState;
  lastPlayed = state;
  byId('lab-visual').textContent = tx("{0} {1} (simulación): {2}",{0:signatures[state].symbol,1:tx(labels[state]),2:tx(signatures[state].description)});
  emitFeedback(state);
}));
const trials: Trial[] = [];
let lastPlayed: FeedbackState | undefined;
const orders = new Map<string, FeedbackState[]>();
const participant = byId<HTMLSelectElement>('lab-participant');
const next = byId<HTMLButtonElement>('lab-next');
const answers = byId<HTMLFieldSetElement>('lab-answers');
const status = byId('lab-trial-status');
const exportButton = byId<HTMLButtonElement>('lab-export');
let pending: { expected: FeedbackState; participant: string; round: number; sound: boolean; haptic: boolean } | null = null;
let readyTimer: ReturnType<typeof setTimeout> | undefined;
function renderScore() {
 const summary=summarize(trials);
 if(!summary.total){byId('lab-score').textContent=tx('Pendiente: todavía no hay respuestas de participantes.');return;}
 const result=tx(summary.complete<2?'Evaluación incompleta: se necesitan al menos dos personas con 12 ensayos.':summary.targetMet?'Se alcanzó el objetivo de 90% en esta sesión.':'No se alcanzó el 90%: revisar las confusiones y repetir la evaluación.');
 byId('lab-score').textContent=tx('{0}/{1} aciertos ({2}%). Personas con 12 ensayos: {3}. {4}',{0:summary.correct,1:summary.total,2:summary.percent!.toFixed(1),3:summary.complete,4:result});
}
next.addEventListener('click', () => {
  if (pending) return;
  if (!sound.checked && !haptic.checked) { status.textContent = tx("Activa al menos un canal sensorial antes de evaluar."); return; }
  const id = participant.value;
  const completed = trials.filter(t => t.participant === id).length;
  if (completed === 12) { status.textContent = tx("Esta persona completó los 12 ensayos. Selecciona otra participante."); return; }
  if (!orders.has(id)) orders.set(id, trialOrder());
  pending = { expected: orders.get(id)![completed], participant: id, round: completed + 1, sound: sound.checked, haptic: haptic.checked };
  next.disabled = true; participant.disabled = true;
  sound.disabled = true; haptic.disabled = true;
  document.querySelectorAll<HTMLButtonElement>('[data-play]').forEach(b => b.disabled = true);
  status.textContent = tx("{0}: estímulo {1} de 12. Espera y registra la respuesta verbal sin revelar el estado emitido.",{0:id,1:completed + 1});
  emitFeedback(pending.expected);
  readyTimer = setTimeout(() => {
    if (!pending) return;
    answers.disabled = false;
    answers.querySelector<HTMLButtonElement>('button')?.focus();
  }, 1000);
});
document.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach(button => button.addEventListener('click', () => {
  if (!pending || answers.disabled) return;
  trials.push({ ...pending, answer: button.dataset.answer as FeedbackState, timestamp: new Date().toISOString() });
  pending = null; answers.disabled = true; participant.disabled = false; next.disabled = false;
  sound.disabled = false; haptic.disabled = !supported;
  document.querySelectorAll<HTMLButtonElement>('[data-play]').forEach(b => b.disabled = false);
  status.textContent = tx("Respuesta registrada. Reproduce el siguiente estímulo o cambia de participante.");
  const summary = summarize(trials);
  byId('lab-matrix').querySelectorAll('tr').forEach((row, i) => row.querySelectorAll('td').forEach((cell, j) => cell.textContent = String(summary.matrix[i][j])));
  renderScore();
  exportButton.disabled = false; next.focus();
}));
exportButton.addEventListener('click', () => {
  const quote = (value: unknown) => `"${String(value).replaceAll('"', '""')}"`;
  const summary = summarize(trials);
  const rows: unknown[][] = [
    [tx("Participante"), tx("Ensayo"), tx("Emitido"), tx("Percibido"), tx("Acierto"), tx("Sonido habilitado"), tx("Vibración habilitada"), tx("Fecha UTC")],
    ...trials.map(t => [t.participant, t.round, tx(labels[t.expected]), tx(labels[t.answer]), t.expected === t.answer ? 1 : 0, t.sound, t.haptic, t.timestamp]),
    [], [tx("Matriz: filas emitidas / columnas percibidas"), ...states.map(s => tx(labels[s]))],
    ...states.map((s, i) => [tx(labels[s]), ...summary.matrix[i]]),
    [], [tx("Acierto (%)"), summary.percent?.toFixed(2) ?? tx("Pendiente")], [tx("Personas con 12 ensayos"), summary.complete],
    [tx("Conclusiones y ajustes"), byId<HTMLTextAreaElement>('lab-notes').value],
    [tx("Nota"), tx("Los canales habilitados no prueban que el hardware haya emitido la señal. Documentar la comprobación física.")]
  ];
  const blob = new Blob(['\uFEFF' + rows.map(r => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = 'HogarPro_Prueba_Ciegas.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
window.addEventListener('pagehide', () => { clearTimeout(readyTimer); stopFeedback(); });

window.addEventListener('hogarpro:language',()=>{
 byId('lab-support').textContent=tx(byId('lab-support').textContent||'');
 renderScore();
 status.textContent=pending?tx('{0}: estímulo {1} de 12. Espera y registra la respuesta verbal sin revelar el estado emitido.',{0:pending.participant,1:pending.round}):tx(status.textContent||'');
 if(lastPlayed)byId('lab-visual').textContent=tx('{0} {1} (simulación): {2}',{0:signatures[lastPlayed].symbol,1:tx(labels[lastPlayed]),2:tx(signatures[lastPlayed].description)});
});

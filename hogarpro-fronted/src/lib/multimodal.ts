export const states = ['success', 'error', 'cancelled', 'progress'] as const;
export type FeedbackState = typeof states[number];
export const labels: Record<FeedbackState, string> = {
  success: 'Éxito', error: 'Error', cancelled: 'Cancelación', progress: 'Progreso'
};
export const signatures = {
  success: { notes: [784, 1047], interval: .16, duration: .24, volume: .22, timbre: 'sine', vibration: [60, 40, 60], symbol: '✓', description: 'Ding-dín agudo y ascendente: operación completada; dos pulsos cortos.' },
  error: { notes: [330, 262, 196], interval: .22, duration: .22, volume: .24, timbre: 'triangle', vibration: [180, 70, 180, 70, 180], symbol: '!', description: 'Tres avisos graves descendentes: algo falló; tres pulsos largos.' },
  cancelled: { notes: [659, 440], interval: .22, duration: .22, volume: .18, timbre: 'sine', vibration: [100, 150, 40], symbol: '×', description: 'Dos notas suaves descendentes: acción detenida; un pulso medio y otro corto.' },
  progress: { notes: [740, 740, 740], interval: .4, duration: .08, volume: .12, timbre: 'triangle', vibration: [25, 375, 25, 375, 25], symbol: '…', description: 'Tres ticks iguales y regulares: operación en curso; tres pulsos muy breves.' }
} as const;
let context: AudioContext | undefined;
const active = new Set<OscillatorNode>();
let generation = 0;
let preferences = { sound: true, haptic: true };
try {
  const saved = JSON.parse(localStorage.getItem('hogarpro-feedback') || 'null');
  if (saved && typeof saved.sound === 'boolean' && typeof saved.haptic === 'boolean') preferences = saved;
} catch { /* Storage is optional. */ }
export function getFeedbackPreferences() { return { ...preferences }; }
export function setFeedbackPreferences(next: typeof preferences) {
  preferences = { sound: Boolean(next.sound), haptic: Boolean(next.haptic) };
  stopFeedback();
  try { localStorage.setItem('hogarpro-feedback', JSON.stringify(preferences)); } catch {}
}
export function prepareFeedback() {
  if (!preferences.sound) return;
  try { context ??= new AudioContext(); void context.resume().catch(() => {}); } catch {}
}
export function stopFeedback() {
  generation++;
  for (const oscillator of active) { try { oscillator.stop(); } catch {} }
  active.clear();
  try { if (typeof navigator.vibrate === 'function') navigator.vibrate(0); } catch {}
}
export function emitFeedback(state: FeedbackState | 'press') {
  stopFeedback();
  const version = generation;
  const signature = state === 'press'
    ? { notes: [660], interval: 0, duration: .09, volume: .18, timbre: 'triangle' as const, vibration: [] }
    : signatures[state];
  const play = () => {
    if (version !== generation || !preferences.sound || context?.state !== 'running') return;
    try {
      const audio = context;
      const start = audio.currentTime;
      signature.notes.forEach((frequency, index) => {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        const time = start + index * signature.interval;
        oscillator.type = signature.timbre; oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(signature.volume, time + .01);
        gain.gain.setValueAtTime(signature.volume, time + signature.duration * .4);
        gain.gain.exponentialRampToValueAtTime(.001, time + signature.duration - .005);
        oscillator.connect(gain); gain.connect(audio.destination);
        active.add(oscillator);
        oscillator.onended = () => { active.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(time); oscillator.stop(time + signature.duration);
      });
    } catch { /* Optional audio must never interrupt the operation. */ }
  };
  prepareFeedback();
  if (context?.state === 'running') play();
  else if (context) void context.resume().then(play).catch(() => {});
  try {
    if (state !== 'press' && preferences.haptic && typeof navigator.vibrate === 'function') navigator.vibrate([...signature.vibration]);
  } catch {}
}

import { states, type FeedbackState } from './multimodal';
export interface Trial { participant: string; round: number; expected: FeedbackState; answer: FeedbackState; sound: boolean; haptic: boolean; timestamp: string }
export function trialOrder(random = Math.random): FeedbackState[] {
  const order = [...states, ...states, ...states];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
export function summarize(trials: Trial[]) {
  const matrix = states.map(expected => states.map(answer => trials.filter(t => t.expected === expected && t.answer === answer).length));
  const correct = trials.filter(t => t.expected === t.answer).length;
  const participants = [...new Set(trials.map(t => t.participant))];
  const complete = participants.filter(p => trials.filter(t => t.participant === p).length === 12).length;
  const percent = trials.length ? correct / trials.length * 100 : null;
  return { matrix, correct, total: trials.length, percent, complete, targetMet: complete >= 2 && percent !== null && percent >= 90 };
}

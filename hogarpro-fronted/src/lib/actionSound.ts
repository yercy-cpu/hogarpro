import { emitFeedback, type FeedbackState } from './multimodal';
export function playActionSound(state: boolean | FeedbackState = false) {
  emitFeedback(typeof state === 'boolean' ? state ? 'success' : 'press' : state);
}

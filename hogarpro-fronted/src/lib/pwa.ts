import { emitFeedback } from './multimodal';
import { clearPrivateCache, flushOfflineQueue } from './offlineStore';

export type PwaNoticeDetail =
  | { kind: 'update-available' }
  | { kind: 'offline-ready' }
  | { kind: 'online-synced'; count: number };

let initialized = false;
let waitingWorker: ServiceWorker | null = null;
let refreshing = false;
let pendingNotice: PwaNoticeDetail | null = null;

function dispatchPwaStatus(detail: PwaNoticeDetail): void {
  if (typeof window === 'undefined') return;
  pendingNotice = detail;
  window.dispatchEvent(new CustomEvent('hogarpro:pwa-status', { detail }));
}

export function consumePendingPwaStatus(): PwaNoticeDetail | null {
  const next = pendingNotice;
  pendingNotice = null;
  return next;
}

function notifyOfflineReadyOnce(): void {
  try {
    if (sessionStorage.getItem('hp_sw_ready_shown')) return;
    sessionStorage.setItem('hp_sw_ready_shown', '1');
  } catch {}
  dispatchPwaStatus({ kind: 'offline-ready' });
}

export function applyPwaUpdate(): void {
  if (!waitingWorker) return;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}

export async function triggerOfflineSync(): Promise<{ synced: number; failed: number; remaining: number }> {
  const result = await flushOfflineQueue();
  if (result.synced > 0) {
    emitFeedback('success');
  }
  return result;
}

export async function notifySwLogout(): Promise<void> {
  await clearPrivateCache();
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    const controller = navigator.serviceWorker.controller;
    controller?.postMessage({ type: 'CLEAR_AUTH_CACHE' });
  }
}

export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const syncIfOnline = () => {
    if (navigator.onLine) {
      void triggerOfflineSync();
    }
  };
  window.addEventListener('online', syncIfOnline);
  syncIfOnline();

  if (!('serviceWorker' in navigator)) return;

  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    if (!hadController && !waitingWorker) return;
    refreshing = true;
    window.location.reload();
  });

  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((registration) => {
      if (registration.waiting && hadController) {
        waitingWorker = registration.waiting;
        dispatchPwaStatus({ kind: 'update-available' });
      } else if (registration.active && !hadController) {
        notifyOfflineReadyOnce();
      }
      registration.addEventListener('updatefound', () => {
        const nextWorker = registration.installing;
        if (!nextWorker) return;
        nextWorker.addEventListener('statechange', () => {
          if (hadController && nextWorker.state === 'installed') {
            waitingWorker = nextWorker;
            dispatchPwaStatus({ kind: 'update-available' });
            return;
          }
          if (!hadController && (nextWorker.state === 'activated' || nextWorker.state === 'installed')) {
            notifyOfflineReadyOnce();
          }
        });
      });
    })
    .catch(() => {
      /* Service worker registration is progressive enhancement. */
    });
}

if (typeof window !== 'undefined') {
  initPwa();
}

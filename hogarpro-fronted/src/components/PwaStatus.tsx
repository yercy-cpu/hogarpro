import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { applyPwaUpdate, consumePendingPwaStatus, type PwaNoticeDetail } from '../lib/pwa';
import { Button } from './UI';

export default function PwaStatus() {
  const { t, tx } = useI18n();
  const [notice, setNotice] = useState<PwaNoticeDetail | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (detail: PwaNoticeDetail) => {
      clearTimeout(timer);
      setNotice(detail);
      if (detail.kind !== 'update-available') {
        timer = setTimeout(() => setNotice(null), 7000);
      }
    };
    const pending = consumePendingPwaStatus();
    if (pending) show(pending);
    const onStatus = (event: Event) => {
      const detail = (event as CustomEvent<PwaNoticeDetail>).detail;
      if (!detail || !detail.kind) return;
      show(detail);
    };
    window.addEventListener('hogarpro:pwa-status', onStatus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('hogarpro:pwa-status', onStatus);
    };
  }, []);

  if (!notice) return null;

  const message =
    notice.kind === 'update-available'
      ? tx('Hay una nueva versión disponible.')
      : notice.kind === 'offline-ready'
        ? tx('HogarPro está listo para funcionar sin conexión.')
        : tx(
            notice.count === 1
              ? 'Sincronizamos {0} solicitud pendiente al volver la conexión.'
              : 'Sincronizamos {0} solicitudes pendientes al volver la conexión.',
            { 0: notice.count },
          );

  return (
    <div className="pwa-toast card" role="status" aria-live="polite" aria-atomic="true">
      <div className="pwa-toast-body">
        <span>{message}</span>
        {notice.kind === 'update-available' && (
          <Button type="button" variant="primary" onClick={applyPwaUpdate}>
            {tx('Actualizar ahora')}
          </Button>
        )}
        {notice.kind === 'online-synced' && (
          <a className="btn btn-outline" href="/mis-solicitudes">
            {tx('Ver mis solicitudes')}
          </a>
        )}
      </div>
      <button
        type="button"
        className="feedback-dismiss"
        onClick={() => setNotice(null)}
        aria-label={t('accessibility.dismiss')}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="m6 6 12 12M6 18 18 6" />
        </svg>
      </button>
    </div>
  );
}

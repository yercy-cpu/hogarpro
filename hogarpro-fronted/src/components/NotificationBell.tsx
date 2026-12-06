import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { api, dateTime, type AppNotification, type User } from '../lib/api';
import { Button } from './UI';

function translateNotificationTitle(title: string, tx: (source: string) => string): string {
  const parts = title.split(' · ');
  if (parts.length < 2) return tx(title);
  const [prefix, ...rest] = parts;
  return `${tx(prefix)} · ${rest.join(' · ')}`;
}

export default function NotificationBell({ user }: { user: User | null }) {
  const { tx, language } = useI18n();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await api<{ notifications: AppNotification[]; unreadCount: number }>('/notifications?limit=15', {
        feedback: false,
      });
      setItems(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      /* Non-fatal polling error */
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadNotifications();
    const poll = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadNotifications();
      }
    };
    const interval = setInterval(poll, 30000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void loadNotifications();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onClickOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  if (!user) return null;

  async function markRead(notification: AppNotification) {
    if (!notification.is_read) {
      setItems((prev) => prev.map((n) => (n.id === notification.id ? { ...n, is_read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await api(`/notifications/${notification.id}/read`, { method: 'PATCH', feedback: false });
      } catch {}
    }
    setOpen(false);
  }

  async function markAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await api('/notifications/read-all', { method: 'PATCH', feedback: false });
    } catch {}
  }

  const label = unreadCount > 0 ? tx('Notificaciones ({0} sin leer)', { 0: unreadCount }) : tx('Notificaciones');

  return (
    <div className="notification-bell-wrap" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="notification-bell"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>

      {open && (
        <section id="notification-panel" className="notification-popover card" aria-label={tx('Notificaciones')}>
          <div className="notification-popover-head">
            <h2>{tx('Notificaciones')}</h2>
            {unreadCount > 0 && (
              <Button type="button" variant="quiet" onClick={markAllRead}>
                {tx('Marcar todas como leídas')}
              </Button>
            )}
          </div>
          {loading && !items.length ? (
            <p className="text-muted">{tx('Cargando información')}</p>
          ) : items.length ? (
            <ul className="notification-list">
              {items.map((n) => (
                <li key={n.id}>
                  <a
                    className={`notification-item ${n.is_read ? '' : 'unread'}`}
                    href={n.link || '/mis-solicitudes'}
                    onClick={() => {
                      void markRead(n);
                    }}
                  >
                    <strong>
                      {translateNotificationTitle(n.title, tx)}
                      {!n.is_read && (
                        <>
                          {' · '}
                          <span>{tx('Sin leer')}</span>
                        </>
                      )}
                    </strong>
                    <p>{tx(n.body)}</p>
                    <small>{dateTime(n.created_at, language)}</small>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid gap-1 notification-empty">
              <strong>{tx('No tienes notificaciones todavía.')}</strong>
              <small>
                {user.role === 'admin'
                  ? tx('Cuando se registren incidencias o documentos pendientes de validación, aparecerán aquí.')
                  : tx('Cuando recibas solicitudes, cotizaciones o mensajes, aparecerán aquí.')}
              </small>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

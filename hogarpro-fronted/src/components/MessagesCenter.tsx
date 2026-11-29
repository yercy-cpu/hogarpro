import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { dateTime, type ConversationSummary, type User } from '../lib/api';
import { useQuery, useResource } from '../lib/hooks';
import { RequestChat } from './RequestChat';
import { Avatar, Badge, Breadcrumbs, Button, Empty, ErrorBox, PartialStateBanner, Skeleton } from './UI';

export default function MessagesCenter({ user }: { user: User }) {
  const { t, tx, language } = useI18n();
  const query = useQuery();
  const list = useResource<{ conversations: ConversationSummary[] }>('/messages/conversations');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);

  const conversations = list.data?.conversations ?? [];
  const requestedId = Number(query?.get('solicitud') || 0);

  useEffect(() => {
    if (!query || !conversations.length) return;
    if (requestedId > 0 && conversations.some((c) => c.request_id === requestedId)) {
      setSelectedId(requestedId);
      setMobileThreadOpen(true);
      return;
    }
    setSelectedId((current) => {
      if (current && conversations.some((c) => c.request_id === current)) return current;
      return conversations[0].request_id;
    });
  }, [query, conversations, requestedId]);

  const syncUrl = useCallback((reqId: number) => {
    if (typeof window === 'undefined') return;
    window.history.replaceState(null, '', `/mensajes?solicitud=${reqId}`);
  }, []);

  const refreshSilently = useCallback(() => {
    list.retry();
  }, [list]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        list.retry();
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [list]);

  const home = user.role === 'professional' ? '/panel-profesional' : '/';
  const active = conversations.find((c) => c.request_id === selectedId) ?? null;

  return (
    <div className="messages-page">
      <Breadcrumbs items={[{ label: t('nav.home'), href: home }, { label: tx('Mensajes') }]} />
      <div className="page-head">
        <p className="eyebrow">{tx('Centro de conversaciones')}</p>
        <h1>{tx('Mensajes')}</h1>
        <p>{tx('Tus conversaciones activas con clientes y profesionales.')}</p>
      </div>

      {list.partial && <PartialStateBanner loading={list.loading} onRefresh={list.retry} />}

      {list.loading && !conversations.length ? (
        <Skeleton variant="requests" count={4} />
      ) : list.error ? (
        <ErrorBox message={list.error.message} retry={list.retry} />
      ) : !conversations.length ? (
        <Empty
          title={tx('Aún no tienes conversaciones activas')}
          href={user.role === 'professional' ? '/mis-solicitudes' : '/servicios'}
          label={tx(user.role === 'professional' ? 'Ver mis solicitudes' : 'Explorar servicios')}
        >
          {tx('Cuando envíes o recibas una solicitud, podrás coordinar aquí por mensajes.')}
        </Empty>
      ) : (
        <div className={`messages-shell ${mobileThreadOpen && active ? 'thread-open' : ''}`}>
          <aside className="card messages-list-pane" aria-label={tx('Conversaciones')}>
            <h2 className="sr-only">{tx('Conversaciones')}</h2>
            <ul className="conversation-list">
              {conversations.map((item) => {
                const isSelected = active?.request_id === item.request_id;
                const ref = `HP-${String(item.request_id).padStart(4, '0')}`;
                const avatarSrc =
                  item.counterparty_has_photo && item.counterparty_role === 'professional'
                    ? `/api/professionals/${item.counterparty_id}/photo`
                    : undefined;
                return (
                  <li key={item.request_id}>
                    <button
                      type="button"
                      className={`conversation-item ${isSelected ? 'is-active' : ''}`}
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => {
                        setSelectedId(item.request_id);
                        setMobileThreadOpen(true);
                        syncUrl(item.request_id);
                      }}
                    >
                      <Avatar name={item.counterparty_name} src={avatarSrc} />
                      <div className="conversation-item-body">
                        <div className="conversation-item-top">
                          <strong>{item.counterparty_name}</strong>
                          <small>{ref}</small>
                        </div>
                        <div className="conversation-item-meta">
                          <span>{tx(item.category_name)}</span>
                          <Badge status={item.status} />
                        </div>
                        <p className="conversation-item-preview">
                          {item.last_message || tx('Sin mensajes todavía')}
                        </p>
                        <div className="conversation-item-foot">
                          <small>{dateTime(item.last_message_at || item.updated_at, language)}</small>
                          {item.unread_count > 0 && (
                            <span className="conversation-unread">{item.unread_count}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <section className="card messages-thread-pane" aria-label={tx('Mensajes del servicio')}>
            {active ? (
              <>
                <header className="messages-thread-header">
                  <Button
                    type="button"
                    variant="quiet"
                    className="messages-mobile-back"
                    onClick={() => setMobileThreadOpen(false)}
                  >
                    ← {tx('Todas las conversaciones')}
                  </Button>
                  <div className="messages-thread-title">
                    <div>
                      <p className="request-reference">
                        {`HP-${String(active.request_id).padStart(4, '0')}`} · {tx(active.category_name)}
                      </p>
                      <h2 id="request-chat-title">{active.counterparty_name}</h2>
                    </div>
                    <div className="messages-thread-actions">
                      <Badge status={active.status} />
                      <a className="btn btn-outline" href={`/solicitud?id=${active.request_id}`}>
                        {tx('Ver detalle de solicitud')}
                      </a>
                    </div>
                  </div>
                </header>
                <RequestChat
                  key={active.request_id}
                  requestId={active.request_id}
                  status={active.status}
                  user={user}
                  embedded
                  onMessageActivity={refreshSilently}
                />
              </>
            ) : (
              <p className="text-muted">{tx('Selecciona una conversación para leer y responder mensajes.')}</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

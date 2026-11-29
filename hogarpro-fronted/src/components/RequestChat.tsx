import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../i18n/I18n';
import { api, dateTime, type RequestMessage, type RequestStatus, type User } from '../lib/api';
import { Button, ErrorBox } from './UI';

export function RequestChat({
  requestId,
  status,
  user,
  embedded = false,
  onMessageActivity,
}: {
  requestId: number;
  status: RequestStatus;
  user: User;
  embedded?: boolean;
  onMessageActivity?: () => void;
}) {
  const { tx, language } = useI18n();
  const [messages, setMessages] = useState<RequestMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const threadRef = useRef<HTMLOListElement>(null);
  const previousCount = useRef(0);
  const activityRef = useRef(onMessageActivity);

  useEffect(() => {
    activityRef.current = onMessageActivity;
  }, [onMessageActivity]);

  const closed = status === 'cancelled' || status === 'rejected';
  const endpoint = `/requests/${requestId}/messages`;

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api<{ messages: RequestMessage[] }>(endpoint, { feedback: false });
        setMessages(res.messages);
        setError('');
        activityRef.current?.();
      } catch (problem) {
        if (!silent) setError((problem as Error).message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [endpoint],
  );

  useEffect(() => {
    previousCount.current = 0;
    void loadMessages(false);
    if (closed) return;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadMessages(true);
      }
    }, 10000);
    return () => clearInterval(timer);
  }, [loadMessages, closed]);

  useEffect(() => {
    if (messages.length > previousCount.current && threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
    previousCount.current = messages.length;
  }, [messages.length]);

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || busy || closed) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ message: RequestMessage }>(endpoint, {
        method: 'POST',
        body: { body },
      });
      setMessages((current) => [...current, res.message]);
      setDraft('');
      activityRef.current?.();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="chat"
      className={embedded ? 'request-chat request-chat-embedded' : 'detail-card card request-chat'}
      aria-labelledby="request-chat-title"
    >
      {!embedded && (
        <div>
          <h2 id="request-chat-title">{tx('Mensajes del servicio')}</h2>
          <p className="text-muted">
            {tx(
              user.role === 'professional'
                ? 'Coordina detalles de la atención directamente con el cliente.'
                : 'Coordina detalles de la atención directamente con el profesional.',
            )}
          </p>
        </div>
      )}

      {loading ? (
        <p role="status">{tx('Cargando información')}</p>
      ) : messages.length ? (
        <ol className="chat-thread" ref={threadRef} aria-live="polite">
          {messages.map((m) => {
            const own = m.sender_id === user.id;
            return (
              <li className={`chat-bubble ${own ? 'own' : ''}`} key={m.id}>
                <header>
                  <strong>{own ? tx('Tú') : m.sender_name}</strong>
                  <small>{dateTime(m.created_at, language)}</small>
                </header>
                <p>{m.body}</p>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-muted">
          {tx('Aún no hay mensajes en esta solicitud. Escribe el primero para coordinar.')}
        </p>
      )}

      {error && <ErrorBox message={error} retry={() => void loadMessages(false)} />}

      {closed ? (
        <p className="notice info" role="status">
          {tx('Esta solicitud está cerrada y ya no admite nuevos mensajes.')}
        </p>
      ) : (
        <form className="chat-form" onSubmit={sendMessage}>
          <label className="field">
            {tx('Escribe un mensaje')}
            <textarea
              rows={2}
              maxLength={1000}
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={tx('Ej. Confirmo que estaré en casa a esa hora.')}
            />
          </label>
          <div className="chat-form-actions">
            <Button type="submit" disabled={busy || !draft.trim()}>
              {tx(busy ? 'Enviando…' : 'Enviar mensaje')}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

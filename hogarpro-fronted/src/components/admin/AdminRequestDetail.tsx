import { useResource } from '../../lib/hooks';
import { appointment, dateTime, statuses, type Quote, type RequestStatus, type Review } from '../../lib/api';
import { formatMoney } from '../../i18n/format';
import { useI18n } from '../../i18n/I18n';
import { Badge, ErrorBox, Skeleton, StatusBadge } from '../UI';
import { BookingTime } from '../ServiceWorkflow';

interface AdminRequestDetailRecord {
  id: number;
  category_name: string;
  description: string;
  address: string;
  district: string;
  reference: string;
  preferred_when: 'soon' | 'scheduled';
  preferred_date: string | null;
  preferred_time: string | null;
  status: RequestStatus;
  booking_start: string | null;
  booking_end: string | null;
  created_at: string;
  updated_at: string;
  client_name: string;
  client_email: string;
  client_phone: string;
  professional_name: string;
  professional_email: string;
  professional_phone: string;
}

interface AdminEventRecord {
  id: number;
  status: RequestStatus;
  note: string;
  created_at: string;
  actor_name: string;
  actor_role: 'client' | 'professional' | 'admin';
}

interface AdminIncidentRecord {
  id: number;
  kind: 'service' | 'conduct' | 'payment' | 'other';
  status: 'open' | 'reviewing' | 'resolved';
  description: string;
  created_at: string;
  reporter_role: 'client' | 'professional' | 'admin';
  reporter_name: string;
}

const incidentKinds = {
  service: 'Problema con el servicio',
  conduct: 'Conducta inadecuada',
  payment: 'Problema con el pago',
  other: 'Otro problema',
} as const;

const incidentStates = {
  open: 'Abierta',
  reviewing: 'En revisión',
  resolved: 'Resuelta',
} as const;

const quoteStates = {
  pending: 'Pendiente de respuesta',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
  superseded: 'Reemplazada',
} as const;

export default function AdminRequestDetail({ code }: { code: string }) {
  const { tx, language } = useI18n();
  const res = useResource<{
    request: AdminRequestDetailRecord;
    quotes: Quote[];
    events: AdminEventRecord[];
    incidents: AdminIncidentRecord[];
    review: Review | null;
  }>('/admin/requests/' + encodeURIComponent(code));

  const req = res.data?.request;
  const refCode = req ? `HP-${String(req.id).padStart(4, '0')}` : code;

  return (
    <section className="admin-request-detail" aria-label={tx('Detalle administrativo de solicitud')}>
      <a className="btn btn-outline btn-sm" href="/admin/requests">
        ← {tx('Volver a solicitudes')}
      </a>

      {res.loading ? (
        <Skeleton variant="cards" count={3} />
      ) : res.error ? (
        <ErrorBox message={res.error.message} retry={res.retry} />
      ) : (
        req && (
          <>
            <header className="card admin-detail-header">
              <div className="admin-detail-title">
                <p className="eyebrow">{refCode}</p>
                <h2>{tx(req.category_name)}</h2>
                <p className="section-description">
                  {tx('Creada: {0}', { 0: dateTime(req.created_at, language) })}
                </p>
              </div>
              <Badge status={req.status} />
            </header>

            <div className="admin-detail-grid">
              <article className="card admin-detail-card">
                <h3>{tx('Cliente')}</h3>
                <dl className="admin-detail-list">
                  <div><dt>{tx('Nombre')}</dt><dd>{req.client_name}</dd></div>
                  <div><dt>{tx('Correo')}</dt><dd className="admin-email">{req.client_email}</dd></div>
                  <div><dt>{tx('Celular')}</dt><dd className="admin-phone">{req.client_phone}</dd></div>
                </dl>
              </article>

              <article className="card admin-detail-card">
                <h3>{tx('Profesional asignado')}</h3>
                <dl className="admin-detail-list">
                  <div><dt>{tx('Nombre')}</dt><dd>{req.professional_name}</dd></div>
                  <div><dt>{tx('Correo')}</dt><dd className="admin-email">{req.professional_email}</dd></div>
                  <div><dt>{tx('Celular')}</dt><dd className="admin-phone">{req.professional_phone}</dd></div>
                </dl>
              </article>

              <article className="card admin-detail-card admin-detail-wide">
                <h3>{tx('Detalle de la atención')}</h3>
                <dl className="admin-detail-list">
                  <div><dt>{tx('Dirección')}</dt><dd>{req.address} · {req.district}</dd></div>
                  {req.reference && <div><dt>{tx('Referencia')}</dt><dd>{req.reference}</dd></div>}
                  <div><dt>{tx('Horario confirmado')}</dt><dd>{appointment(req, language)}</dd></div>
                  <div><dt>{tx('Descripción')}</dt><dd className="preserve-lines">{req.description}</dd></div>
                </dl>
              </article>

              <article className="card admin-detail-card">
                <h3>{tx('Cotizaciones')} ({res.data?.quotes.length ?? 0})</h3>
                {res.data?.quotes.length ? (
                  <ul className="admin-sublist">
                    {res.data.quotes.map((q) => (
                      <li key={q.id}>
                        <div className="admin-sublist-head">
                          <strong>{formatMoney(Number(q.amount), language)}</strong>
                          <StatusBadge
                            tone={q.status === 'accepted' ? 'success' : q.status === 'rejected' ? 'danger' : q.status === 'superseded' ? 'neutral' : 'warning'}
                            icon={q.status === 'accepted' ? 'accepted' : q.status === 'rejected' ? 'rejected' : q.status === 'superseded' ? 'cancelled' : 'pending'}
                            label={quoteStates[q.status]}
                          />
                        </div>
                        <p className="preserve-lines">{q.scope}</p>
                        <small><BookingTime start={q.starts_at} end={q.ends_at} /></small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="section-description">{tx('Sin cotizaciones registradas.')}</p>
                )}
              </article>

              <article className="card admin-detail-card">
                <h3>{tx('Incidencias vinculadas')} ({res.data?.incidents.length ?? 0})</h3>
                {res.data?.incidents.length ? (
                  <ul className="admin-sublist">
                    {res.data.incidents.map((inc) => (
                      <li key={inc.id}>
                        <div className="admin-sublist-head">
                          <a className="text-link" href={`/admin/incidents?id=${inc.id}`}>
                            {`IN-${String(inc.id).padStart(4, '0')} · `}{tx(incidentKinds[inc.kind])}
                          </a>
                          <StatusBadge
                            tone={inc.status === 'open' ? 'warning' : inc.status === 'reviewing' ? 'info' : 'success'}
                            icon={inc.status === 'open' ? 'pending' : inc.status === 'reviewing' ? 'info' : 'completed'}
                            label={incidentStates[inc.status]}
                          />
                        </div>
                        <p className="preserve-lines">{inc.description}</p>
                        <small>{inc.reporter_name} · {dateTime(inc.created_at, language)}</small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="section-description">{tx('No hay incidencias asociadas.')}</p>
                )}
              </article>
            </div>

            {res.data?.review && (
              <article className="card admin-detail-card">
                <h3>{tx('Reseña del servicio')}</h3>
                <p><strong>{res.data.review.rating}/5</strong> · {dateTime(res.data.review.created_at, language)}</p>
                {res.data.review.comment && <p className="preserve-lines">{res.data.review.comment}</p>}
              </article>
            )}

            <article className="card admin-detail-card">
              <h3>{tx('Historial de la solicitud')}</h3>
              <ol className="timeline">
                {res.data?.events.map((ev) => (
                  <li key={ev.id}>
                    <Badge status={ev.status} />
                    <p>
                      {ev.actor_name} ({tx(ev.actor_role === 'client' ? 'Cliente' : ev.actor_role === 'professional' ? 'Profesional' : 'Administrador')}) · {dateTime(ev.created_at, language)}
                    </p>
                    {ev.note && <p className="preserve-lines">{tx(ev.note)}</p>}
                    <span className="sr-only">{tx(statuses[ev.status])}</span>
                  </li>
                ))}
              </ol>
            </article>
          </>
        )
      )}
    </section>
  );
}

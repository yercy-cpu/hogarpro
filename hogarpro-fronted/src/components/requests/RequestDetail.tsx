import { useEffect, useRef } from 'react';
import { useI18n } from '../../i18n/I18n';
import { appointment, dateTime, type RequestStatus, type ServiceRequest, type User } from '../../lib/api';
import { useQuery, useResource } from '../../lib/hooks';
import { nextStep } from '../../lib/requestPresentation';
import { RequestIncidents } from '../Incidents';
import ServiceWorkflow from '../ServiceWorkflow';
import { Badge, Breadcrumbs, Button, Empty, ErrorBox, Skeleton } from '../UI';

function detailNext(request: ServiceRequest, professional: boolean) {
  if (professional) {
    switch (request.status) {
      case 'quoted': return 'En espera de respuesta del cliente';
      case 'accepted': return 'Revisa los datos de la atención e inicia el desplazamiento cuando salgas.';
      case 'awaiting_confirmation': return 'El cliente debe confirmar que recibió el servicio.';
      case 'completed': return 'La atención terminó. Consulta los datos y la reseña cuando esté disponible.';
      case 'rejected': return 'La solicitud fue rechazada. Puedes consultar el motivo en el historial.';
    }
  } else if (request.status === 'completed' && request.review) {
    return 'Tu reseña ya está registrada.';
  }
  return nextStep(request.status, professional ? 'professional' : 'client');
}

export function RequestDetail({ user }: { user: User }) {
  const { t, tx, language } = useI18n();
  const query = useQuery();
  const id = query?.get('id');
  const item = useResource<{ request: ServiceRequest }>(id ? '/requests/' + encodeURIComponent(id) : null);
  const header = useRef<HTMLHeadingElement>(null);
  const previousStatus = useRef<RequestStatus | undefined>(undefined);
  const request = item.data?.request;

  useEffect(() => {
    const status = request?.status;
    if (status && previousStatus.current && status !== previousStatus.current) header.current?.focus();
    previousStatus.current = status;
  }, [request?.status]);
  useEffect(() => {
    if (!request?.id || window.location.hash !== '#cotizacion') return;
    const review = document.querySelector<HTMLDetailsElement>('#cotizacion .quote-review');
    if (review) {
      review.open = true;
      review.querySelector('summary')?.focus();
    }
  }, [request?.id]);

  if (!query || (item.loading && !request)) return <Skeleton />;
  if (!id) return <Empty title={tx('Elige una solicitud')} href="/mis-solicitudes" label={tx('Ver mis solicitudes')}>{tx('Abre el detalle desde tu listado.')}</Empty>;
  if (item.error) return <ErrorBox message={item.error.message} retry={item.retry} />;
  if (!request) return null;

  const professional = user.role === 'professional';
  const sentQuote = professional && request.status === 'quoted';
  const reference = 'HP-' + String(request.id).padStart(4, '0');
  const created = query.get('creada') === '1' && request.status === 'pending';
  return (
    <div className="request-screen">
      <header className="request-detail-header">
        <Breadcrumbs
          items={[
            { label: t(professional ? 'nav.panel' : 'nav.home'), href: professional ? '/panel-profesional' : '/' },
            { label: t('nav.myRequests'), href: '/mis-solicitudes' },
            { label: reference },
          ]}
        />
        <a className="btn btn-outline btn-sm request-back" href="/mis-solicitudes">← {tx('Volver a solicitudes')}</a>
        <div className="request-detail-heading">
          <div>
            <p className="request-reference">{tx('Solicitud {0}', { 0: reference })}</p>
            <h1 ref={header} id="request-title" tabIndex={-1} aria-describedby="request-current-status">
              {tx(request.category_name)}{professional ? '' : ' ' + tx('para tu hogar')}
            </h1>
          </div>
          <div id="request-current-status">
            <Badge status={request.status} label={sentQuote ? 'Cotización enviada' : undefined} />
          </div>
        </div>
        <div className="request-detail-meta">
          <p>{tx('Creada: {0}', { 0: dateTime(request.created_at, language) })}{request.updated_at && (
            <span>{tx('Última actualización')}{': '}{dateTime(request.updated_at, language)}</span>
          )}</p>
          <Button className="btn-sm request-refresh" variant="outline" aria-disabled={item.loading}
            onClick={() => { if (!item.loading) item.retry(); }}>
            {tx(item.loading ? 'Actualizando estado…' : 'Actualizar estado')}
          </Button>
        </div>
      </header>
      <div className="request-detail">
        <section className="detail-actions card" aria-labelledby="request-next-title">
          <h2 id="request-next-title">{tx('Siguiente paso')}</h2>
          {created && <p className="notice success request-created" role="status">{tx('Tu solicitud fue enviada.')}</p>}
          <p className="request-guidance">{tx(detailNext(request, professional))}</p>
          <ServiceWorkflow key={request.id} request={request} user={user} reload={item.retry} />
        </section>
        <div className="request-detail-information">
          <section className="detail-card card">
            <h2>{tx('Detalle de la atención')}</h2>
            <dl className="detail-lines">
              <div className="detail-line"><dt>{tx(request.booking_start ? 'Horario confirmado' : 'Horario solicitado')}</dt><dd>{appointment(request, language)}</dd></div>
              <div className="detail-line"><dt>{tx(professional ? 'Cliente' : 'Profesional')}</dt><dd>{professional ? request.client_name : request.professional_name}</dd></div>
              <div className="detail-line"><dt>{tx('Dirección')}</dt><dd>{request.address}<br />{request.district}{request.reference && <><br />{request.reference}</>}</dd></div>
              <div className="detail-line"><dt>{tx('Problema')}</dt><dd>{request.description}</dd></div>
            </dl>
            {!!request.attachments?.length && <>
              <h3 className="request-photos-heading">{tx('Imágenes del problema')}</h3>
              <div className="attachment-list">{request.attachments.map(attachment => {
                const url = `/api/requests/${request.id}/attachments/${attachment.id}`;
                return <a className="attachment-item" target="_blank" rel="noreferrer" href={url} key={attachment.id}>
                  <img src={url} alt="" /><span>{attachment.filename}</span>
                </a>;
              })}</div>
            </>}
          </section>
          <section className="detail-card card">
            <h2>{tx('Historial de la solicitud')}</h2>
            <ol className="timeline">{request.events?.map(event => <li key={event.id}>
              <Badge status={event.status} label={professional && event.status === 'quoted' ? 'Cotización enviada' : undefined} />
              {event.note && <p>{tx(event.note)}</p>}
              <small>{event.actor_name} · {dateTime(event.created_at, language)}</small>
            </li>)}</ol>
          </section>
          {user.role !== 'admin' && (
            <section id="chat" className="detail-card card request-chat-cta" aria-labelledby="request-chat-cta-title">
              <div>
                <h2 id="request-chat-cta-title">{tx('Mensajes del servicio')}</h2>
                <p className="text-muted">{tx('Coordina horarios y detalles directamente desde el centro de conversaciones.')}</p>
              </div>
              <a className="btn btn-primary" href={`/mensajes?solicitud=${request.id}`}>
                {tx('Abrir chat del servicio')}
              </a>
            </section>
          )}
          {user.role !== 'admin' && <RequestIncidents key={request.id} requestId={request.id} />}
        </div>
      </div>
    </div>
  );
}

export default RequestDetail;

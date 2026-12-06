import { useEffect, useState, useRef } from 'react';
import { useI18n } from '../../i18n/I18n';
import { formatTime } from '../../i18n/format';
import { api, type Professional, type ServiceRequest, type User } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { isServiceScene, servicePhoto } from '../../lib/service-photos';
import { BookingTime } from '../ServiceWorkflow';
import { Badge, Button, ErrorBox, PartialStateBanner, RecognitionBadge, Skeleton } from '../UI';
import { RequestCard } from './RequestList';

export function ProfessionalPanel({user,onAvailability}:{user:User;onAvailability:(available:boolean)=>void}){
 const {tx,categoryName,language}=useI18n();
 const list=useResource<{requests:ServiceRequest[]}>('/requests');
 const profile=useResource<{professional:Professional}>('/professionals/'+user.id);
 const specialty=profile.data?.professional.categories.find(category=>isServiceScene(category.slug));
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [lastUpdated,setLastUpdated]=useState<Date|null>(null);
 useEffect(()=>{if(!list.loading&&!list.error&&list.data)setLastUpdated(new Date());},[list.loading,list.error,list.data]);
 const rs=list.data?.requests||[],pending=rs.filter(r=>r.status==='pending');
 const activeStatuses = ["en_route", "arrived", "in_progress", "awaiting_confirmation"];
 const active = rs.filter(r=>activeStatuses.includes(r.status));
 const now = Date.now();
 const upcoming = rs.filter(r => ["accepted", "contracted"].includes(r.status) && r.booking_start
  && new Date(r.booking_start.replace(" ", "T") + "-05:00").getTime() >= now)
  .sort((a,b)=>(a.booking_start || "").localeCompare(b.booking_start || ""));
 const needsSchedule = rs.filter(r => r.status === "accepted" && !r.booking_start);
 const attention = active[0] || upcoming[0];
 const quoted=rs.filter(r=>r.status==='quoted');

 const ready=!list.loading&&!list.error;
 const pausedPrompt=ready&&!user.available&&!pending.length&&!attention&&!needsSchedule.length;
 const priority=ready&&active.length?'appointment':ready&&pending.length?'requests':ready&&attention?'appointment':pausedPrompt?'availability':'idle';
 const switchRef=useRef<HTMLButtonElement>(null);
 const primaryLabel=pending.length===1?tx("Preparar cotización"):tx("Revisar {0} solicitudes",{0:pending.length});
 const idleView=ready&&pending.length===0&&!attention&&!needsSchedule.length&&!pausedPrompt;
 async function toggle(){setBusy(true);setError('');try{const r=await api<{available:boolean}>('/me/availability',{method:'PATCH',body:{available:!user.available}});onAvailability(r.available);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <div className="professional-dashboard compact-dashboard" data-priority={priority} data-paused-prompt={pausedPrompt?'true':undefined}>
  <div className="dashboard-heading"><p className="eyebrow">{tx("MI ESPACIO PROFESIONAL")}</p><div className="dashboard-refresh-meta">{lastUpdated&&<small className="dashboard-updated-at" role="status">{tx("Actualizado a las {0}",{0:formatTime(lastUpdated,language)})}</small>}<Button variant="outline" className="btn-sm" disabled={list.loading} onClick={list.retry}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/></svg>{tx("Actualizar")}</Button></div></div>
  <section className="dashboard-welcome">
   <div className="dashboard-intro"><div className="pro-title-badges"><p className="welcome-greeting">{user.name.split(' ')[0]}{specialty&&<> · {categoryName(specialty)}</>}</p><RecognitionBadge level={user.recognition_level ?? profile.data?.professional.recognition_level}/></div><h1>{pausedPrompt?tx("Activa tu disponibilidad"):<>{tx("Tu trabajo,")} <span className="work-accent">{tx("organizado.")}</span></>}</h1>
    <p className="welcome-description">{list.loading?tx("Consultando tus solicitudes…"):list.error?tx("Actualiza para consultar tus atenciones."):pausedPrompt?tx("Al activarla, los clientes podrán enviarte nuevas solicitudes. Tus atenciones confirmadas se mantienen."):active.length?tx("Tienes una atención en curso. Consulta el estado y el siguiente paso."):pending.length?tx("Tienes {0} {1} para revisar.",{0:pending.length,1:pending.length===1?tx("nueva solicitud"):tx("nuevas solicitudes")}):upcoming.length?tx("Tu próxima atención ya está confirmada. Revisa sus detalles antes de salir."):needsSchedule.length?tx("Tienes solicitudes aceptadas sin horario confirmado."):tx("Tu espacio para recibir y organizar tus servicios.")}</p>
    {priority==='appointment'&&attention?.booking_start&&<p className="welcome-booking"><BookingTime start={attention.booking_start} end={attention.booking_end??undefined}/></p>}
    <div className="welcome-actions">{priority==='requests'?<a className="btn btn-primary" href={pending.length===1?`/solicitud?id=${pending[0].id}`:'/mis-solicitudes?estado=pending'}>{primaryLabel}<span aria-hidden="true"> →</span></a>:pausedPrompt?<Button variant="outline" onClick={()=>switchRef.current?.focus()}>{tx("Ir al interruptor de disponibilidad")}</Button>:ready&&attention?<a className="btn btn-primary" href={`/solicitud?id=${attention.id}`}>{tx(active.length?"Ver atención en curso":"Ver próxima atención")}<span aria-hidden="true"> →</span></a>:ready&&needsSchedule.length?<a className="btn btn-primary" href="/mis-solicitudes?estado=accepted">{tx("Ver solicitudes aceptadas")}</a>:<a className="btn btn-primary" href="/mensajes">{tx("Abrir mensajes")}<span aria-hidden="true"> →</span></a>}
    {idleView?<a className="btn btn-outline btn-sm" href="/perfil">{tx("Editar perfil")}</a>:<a className="btn btn-outline btn-sm" href="/mensajes">{tx("Mensajes")}</a>}</div>
   </div>
   {specialty&&isServiceScene(specialty.slug)&&<picture className="dashboard-scene"><source media="(min-width: 901px)" srcSet={servicePhoto(specialty.slug,320)}/><img width="320" height="200" alt="" decoding="async"/></picture>}
   <div className={`dashboard-availability ${user.available?'is-available':''} ${pausedPrompt?'needs-activation':''}`}><div className="availability-label"><span className="availability-dot" aria-hidden="true"/><span>{tx("Tu disponibilidad")}</span></div><div className="availability-control"><div><strong>{user.available?tx("Disponible"):tx("No disponible")}</strong><p id="availability-help">{busy?tx("Guardando…"):pausedPrompt?tx("Activa el interruptor para recibir nuevas solicitudes."):user.available?tx("Puedes recibir solicitudes"):tx("Las nuevas solicitudes están pausadas")}</p></div><button ref={switchRef} type="button" role="switch" aria-label={tx("Disponibilidad para recibir solicitudes")} aria-describedby="availability-help" aria-checked={Boolean(user.available)} className={`toggle ${user.available?'on':''}`} disabled={busy} onClick={toggle}><span/></button></div><a href="/agenda#horarios" className="text-link">{tx("Ajustar mis horarios")}<span aria-hidden="true"> →</span></a></div>
  </section>
  {error&&<ErrorBox message={error}/>}
  {list.partial&&<PartialStateBanner loading={list.loading} onRefresh={list.retry}/>}
  <div className="dashboard-metrics">
   <a className="metric-card metric-pending" href="/mis-solicitudes?estado=pending"><div className="metric-label"><span className="metric-dot" aria-hidden="true"/>{tx("Solicitudes nuevas")}</div><strong>{!ready?'—':pending.length}</strong><span className="metric-caption">{tx("Por revisar")}<span aria-hidden="true">↗</span></span></a>
   <a className="metric-card metric-booked" href="/mis-solicitudes?estado=contracted"><div className="metric-label"><span className="metric-dot" aria-hidden="true"/>{tx("Próximas atenciones")}</div><strong>{!ready?'—':upcoming.length}</strong><span className="metric-caption">{tx("Ver confirmadas")}<span aria-hidden="true">↗</span></span></a>
   <a className="metric-card metric-rating" href={`/profesional?id=${user.id}`}><div className="metric-label"><span className="metric-dot" aria-hidden="true"/>{tx("Tu calificación")}</div><strong>{Number(user.review_count)>0?<><span className="rating-star" aria-hidden="true">★</span> {Number(user.rating).toFixed(1)}</>:tx("Nuevo")}</strong><span className="metric-caption">{Number(user.review_count)>0?tx(Number(user.review_count)===1?"1 reseña":"{0} reseñas",{0:Number(user.review_count)}):tx("Aún no tiene reseñas")}<span aria-hidden="true">↗</span></span></a>
  </div>
  {quoted.length>0&&<section className="quote-awaiting"><div><strong>{tx("En espera de respuesta del cliente")}: {quoted.length}</strong><p>{tx("Tus clientes aún están revisando estas propuestas.")}</p></div><a className="btn btn-outline" href="/mis-solicitudes?estado=quoted">{tx("Ver cotizaciones")}</a></section>}
  <div className="dashboard-columns">
   <section className="dashboard-inbox"><div className="dashboard-section-heading"><div><p className="eyebrow">{tx("RECIÉN RECIBIDAS")}</p><h2>{tx("Solicitudes por responder")}</h2></div><a href="/mis-solicitudes" className="text-link">{tx("Ver todas →")}</a></div>
    {list.loading?<Skeleton variant="requests" count={2}/>:list.error?<ErrorBox message={list.error.message} retry={list.retry}/>:pending.length?<div className="request-list">{pending.slice(0,3).map(r=><RequestCard r={r} user={user} key={r.id}/>)}</div>:<div className="dashboard-empty"><span className="inbox-check" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m7 12 3 3 7-7"/><circle cx="12" cy="12" r="10"/></svg></span><h3>{tx("Todo al día")}</h3><p>{tx("Cuando un cliente solicite tu ayuda, podrás revisarla aquí y responder desde el detalle.")}</p><a className="btn btn-outline btn-sm" href="/perfil">{tx("Editar perfil")}</a></div>}
   </section>
   <section className="dashboard-upcoming"><div className="dashboard-section-heading"><h2>{tx("Próximas atenciones")}</h2><a className="text-link" href="/agenda">{tx("Mi agenda")}<span aria-hidden="true"> →</span></a></div>{list.loading?<Skeleton variant="requests" count={2}/>:list.error?<p>{tx("Actualiza para consultar tus atenciones.")}</p>:upcoming.length?<div className="upcoming-list">{upcoming.slice(0,3).map(r=><a className="upcoming-item" href={`/solicitud?id=${r.id}`} key={r.id}><Badge status={r.status}/><h3>{r.client_name}</h3><p className="upcoming-service">{tx(r.category_name)}</p>{r.booking_start?<BookingTime start={r.booking_start}/>:<p>{tx("Atención anterior pendiente de coordinar horario.")}</p>}<span className="text-link">{tx("Ver solicitud →")}</span></a>)}</div>:<div className="upcoming-empty"><p>{tx("Tu próxima atención empieza con una buena organización.")}</p><small>{tx("Aquí verás los servicios que tus clientes confirmen.")}</small><a className="btn btn-outline" href="/mensajes">{tx("Abrir mensajes")}</a></div>}</section>
  </div>
 </div>;
}

export default ProfessionalPanel;

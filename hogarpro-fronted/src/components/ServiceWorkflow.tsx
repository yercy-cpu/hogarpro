import ServiceTracking from './ServiceTracking';
import { useConfirmation } from './ConfirmationDialog';
import { useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../i18n/I18n';
import { formatAppointment, formatDate, formatMoney, formatTime } from '../i18n/format';
import { api, ApiError, type ServiceRequest, type User, type RequestStatus } from '../lib/api';
import { emitFeedback } from '../lib/multimodal';
import { Button, ErrorBox, FieldError } from './UI';
import { useResource } from '../lib/hooks';

function formatPeruPhone(raw: string): { display: string; href: string } {
 const digits = raw.replace(/\D/g, '');
 const nine = digits.length === 11 && digits.startsWith('51') ? digits.slice(2) : digits;
 if (nine.length === 9) {
  return {
   display: `+51 ${nine.slice(0, 3)} ${nine.slice(3, 6)} ${nine.slice(6)}`,
   href: `tel:+51${nine}`,
  };
 }
 return { display: raw.trim(), href: `tel:${raw.replace(/\s+/g, '')}` };
}

export const money=(amount:number)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(amount);
export function BookingTime({start,end}:{start:string;end?:string}){
 const {language}=useI18n();
 const startDate=new Date(start.replace(' ','T')+'-05:00');
 const endDate=end?new Date(end.replace(' ','T')+'-05:00'):null;
 return <span>{formatDate(startDate)} · {formatTime(startDate,language)}{endDate?' — '+formatTime(endDate,language):''}</span>;
}
export default function ServiceWorkflow({request:r,user,reload}:{request:ServiceRequest;user:User;reload:()=>void}){
 const {ask,confirmation}=useConfirmation();
 const {tx,language}=useI18n();const [busy,setBusy]=useState(false),[error,setError]=useState(''),[cancel,setCancel]=useState(false),[reason,setReason]=useState('');
 const [v,setV]=useState({amount:'',scope:r.description,conditions:'',date:r.preferred_date||'',time:r.preferred_time?.slice(0,5)||'',duration:'60'});
 const [fields,setFields]=useState<Record<string,string>>({});
 const dateInput=useRef<HTMLInputElement>(null);
 const [rating,setRating]=useState('5'),[comment,setComment]=useState('');
 const [copiedPhone,setCopiedPhone]=useState(false);
 const pro=user.role==='professional',quote=r.quotes?.[0],canQuote=pro&&['pending','quoted'].includes(r.status);
 const canAccept=user.role==='client'&&r.status==='quoted'&&quote?.status==='pending';
 const contactRaw = pro ? r.client_phone : r.professional_phone;
 const contactInfo = contactRaw ? formatPeruPhone(contactRaw) : null;
 async function copyPhoneNumber(value: string) {
  let copied = false;
  try {
   if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    copied = true;
   }
  } catch {
   /* Fall back to hidden textarea selection when Clipboard API is restricted. */
  }
  if (!copied) {
   try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    copied = document.execCommand('copy');
    document.body.removeChild(area);
   } catch {}
  }
  if (copied) {
   emitFeedback('success');
   setCopiedPhone(true);
   setTimeout(() => setCopiedPhone(false), 3000);
  }
 }
 const slots=useResource<{slots:string[]}>(canQuote&&v.date?`/professionals/${r.professional_id}/slots?date=${v.date}&duration=${v.duration}`:null);
 async function run(endpoint:string,body:unknown,method='POST'){
  if(busy)return;setBusy(true);setError('');setFields({});try{await api(endpoint,{method,body});setCancel(false);reload();}catch(e){setError((e as Error).message);if(e instanceof ApiError)setFields(e.fields);}finally{setBusy(false);}
 }
 const update=(key:keyof typeof v,value:string)=>{setFields(x=>({...x,[key]:''}));setV(x=>({...x,[key]:value,...(['date','duration'].includes(key)?{time:''}:{})}));};
 const change=(status:RequestStatus,note='')=>run(`/requests/${r.id}/status`,{status,note},'PATCH');
 const next:Partial<Record<RequestStatus,[RequestStatus,string]>>={accepted:['en_route','Iniciar desplazamiento'],contracted:['en_route','Iniciar desplazamiento'],en_route:['arrived','Confirmar llegada'],arrived:['in_progress','Iniciar trabajo'],in_progress:['awaiting_confirmation','Solicitar confirmación de finalización']};
 const nextAction=next[r.status];
 const bookingStartMs=r.booking_start?new Date(r.booking_start.replace(' ','T')+'-05:00').getTime():NaN;
 const leadWindowMs=nextAction?.[0]==='en_route'?2*60*60*1000:60*60*1000;
 const tooEarly=Boolean(nextAction&&Number.isFinite(bookingStartMs)&&Date.now()<bookingStartMs-leadWindowMs);
 function sendQuote(e:FormEvent){e.preventDefault();run(`/requests/${r.id}/quotes`,{...v,amount:Number(v.amount),duration:Number(v.duration)});}
 return <section className="workflow form-stack" aria-label={tx('Contratación y seguimiento')}>
  {error&&<ErrorBox message={error}/>}
  {r.booking_start&&<div className="booking-summary"><h3>{tx('Horario confirmado')}</h3><BookingTime start={r.booking_start} end={r.booking_end||undefined}/><small>{tx('Hora de Perú')}</small></div>}
  {pro&&nextAction&&<>
   <Button disabled={tooEarly} aria-disabled={busy||tooEarly} onClick={async()=>{
    if(busy||tooEarly)return;
    const [status,label]=nextAction;
    if(await ask('¿Quieres continuar con esta acción?',label))change(status);
   }}>{tx(nextAction[1])}</Button>
   {tooEarly&&<small className="section-description">{tx(nextAction[0]==='en_route'?'Disponible desde 2 horas antes del horario confirmado.':'Disponible cerca del horario confirmado.')}</small>}
  </>}
  {r.status==='awaiting_confirmation'&&user.role==='client'&&
   <Button aria-disabled={busy} onClick={async()=>{
    if(!busy&&await ask('¿Confirmas que el servicio fue completado?','Confirmar servicio finalizado'))change('completed');
   }}>{tx('Confirmar servicio finalizado')}</Button>}
  {quote&&<section className="quote-summary" id="cotizacion">
   <h3>{tx(quote.status==='accepted'?'Precio y condiciones acordados':'Última cotización')}</h3>
   <dl className="quote-overview">
    <div><dt>{tx('Precio total en soles')}</dt><dd className="quote-price">{formatMoney(Number(quote.amount),language)}</dd></div>
    {!r.booking_start&&<div><dt>{tx('Horario propuesto')}</dt><dd><BookingTime start={quote.starts_at} end={quote.ends_at}/><small>{tx('Hora de Perú')}</small></dd></div>}
   </dl>
   {quote.status==='rejected'&&<small>{tx('Cotización rechazada')}</small>}
   <details key={quote.id} className="quote-review">
    <summary className={canAccept?'btn btn-primary quote-review-toggle':'quote-review-toggle'}>{tx('Revisar cotización')}</summary>
    <div className="quote-review-content">
     <div className="quote-fact"><h4>{tx('Trabajo incluido')}</h4><p className="preserve-lines">{quote.scope}</p></div>
     <div className="quote-fact"><h4>{tx('Condiciones y materiales')}</h4><p className="preserve-lines">{quote.conditions}</p></div>
     {canAccept&&<div className="quote-review-actions">
      <Button aria-disabled={busy} onClick={async()=>{
       if(!busy&&await ask('Al aceptar, reservas la atención en el horario propuesto y confirmas el precio y las condiciones. En este paso no se realiza ningún cobro en línea.','Aceptar y contratar')){
        run(`/requests/${r.id}/quotes/${quote.id}/respond`,{accept:true});
       }
      }}>{tx('Aceptar cotización')}</Button>
      <Button variant="outline" aria-disabled={busy} onClick={async()=>{
       if(!busy&&await ask('¿Rechazar esta cotización? Podrás recibir otra propuesta.','Rechazar cotización')){
        run(`/requests/${r.id}/quotes/${quote.id}/respond`,{accept:false});
       }
      }}>{tx('Rechazar cotización')}</Button>
     </div>}
    </div>
   </details>
  </section>}
  {canQuote&&<details className="quote-editor" open={r.status==='pending'}><summary>{tx(quote?'Preparar nueva cotización':'Preparar cotización')}</summary><form className="form-stack quote-form" aria-busy={busy} onSubmit={sendQuote}><fieldset className="form-group" disabled={busy}><legend>{tx("Precio y alcance")}</legend>
   <label className="field">{tx('Precio total en soles')}<input required type="number" min="1" max="100000" step="0.01" placeholder={tx('Ej. 120.00')} value={v.amount} onChange={e=>update('amount',e.target.value)}/><FieldError message={fields.amount}/></label>
   <label className="field">{tx('Trabajo incluido')}<textarea required minLength={10} maxLength={1500} value={v.scope} onChange={e=>update('scope',e.target.value)}/><FieldError message={fields.scope}/></label>
   <label className="field">{tx('Condiciones y materiales')}<textarea required minLength={5} maxLength={1000} placeholder={tx('Indica si incluye materiales y qué queda fuera del precio.')} value={v.conditions} onChange={e=>update('conditions',e.target.value)}/><FieldError message={fields.conditions}/></label>
   </fieldset><fieldset className="form-group" disabled={busy}><legend>{tx("Horario ofrecido")}</legend>
   <label className="field">{tx('Fecha propuesta')}<input ref={dateInput} type="date" onClick={e=>{try{e.currentTarget.showPicker?.();}catch{e.currentTarget.focus();}}} required min={new Date().toLocaleDateString('sv-SE',{timeZone:'America/Lima'})} value={v.date} onChange={e=>update('date',e.target.value)}/><FieldError message={fields.date}/></label>
   <Button type="button" variant="outline" onClick={()=>{const input=dateInput.current;if(input){input.focus();try{input.showPicker?.();}catch{}}}}>{tx('Abrir calendario')}</Button>
   <label className="field">{tx('Duración estimada en minutos')}<select value={v.duration} onChange={e=>update('duration',e.target.value)}>{[30,60,90,120,180,240,360,480].map(n=><option key={n} value={n}>{n}</option>)}</select><FieldError message={fields.duration}/></label>
   <label className="field">{tx('Hora disponible')}<select required disabled={busy||slots.loading} aria-describedby="quote-time-help" value={v.time} onChange={e=>update('time',e.target.value)}><option value="">{tx(!v.date?'Selecciona primero una fecha':slots.loading?'Consultando horarios…':slots.error?'No se pudieron cargar los horarios':!slots.data?.slots.length?'No hay horas libres para esta fecha':'Selecciona un horario')}</option>{v.date&&!slots.loading&&slots.data?.slots.map(t=><option key={t} value={t}>{t}</option>)}</select><FieldError message={fields.time}/></label>
   <p id="quote-time-help" className="section-description">{tx(v.date?'Elige la hora de inicio. Se mostrarán únicamente los espacios libres para la duración indicada.':'Primero selecciona la fecha propuesta para consultar las horas disponibles.')}</p>
   {v.date&&<Button type="button" variant="quiet" disabled={slots.loading} onClick={slots.retry}>{tx('Actualizar horarios')}</Button>}
   {slots.loading&&<p role="status">{tx('Consultando horarios…')}</p>}{slots.error&&<ErrorBox message={slots.error.message} retry={slots.retry}/>}
   {v.date&&!slots.loading&&!slots.error&&!slots.data?.slots.length&&<p>{tx('No hay horarios para esta fecha. Configura tu disponibilidad en tu panel o elige otra fecha.')}</p>}
   </fieldset>
   <div className="booking-summary quote-draft-summary">
    <h3>{tx('Resumen de la propuesta')}</h3>
    <p>{v.amount&&Number(v.amount)>0?formatMoney(Number(v.amount),language):tx('Indica el precio total')}</p>
    <p>{v.date&&v.time&&slots.data?.slots.includes(v.time)?formatAppointment(v.date,v.time,language)+' · '+v.duration+' '+tx('minutos'):tx('Selecciona una fecha y hora disponibles')}</p>
    <p className="section-description">{tx('La cotización no reserva el horario hasta que el cliente la acepte.')}</p>
   </div>
   {v.date&&!slots.loading&&!slots.error&&!slots.data?.slots.length?<div id="quote-submit-help" className="notice warning" role="status"><span>{tx('No puedes enviar la cotización porque no tienes horarios libres en esta fecha. Elige otra fecha o abre disponibilidad en tu agenda.')}</span><a className="text-link" href="/agenda#horarios">{tx('Abrir mi agenda')}</a></div>:(!v.date||!slots.data?.slots.includes(v.time))&&!slots.loading&&<small id="quote-submit-help" className="section-description">{tx('Para habilitar el envío, selecciona primero una fecha y una hora disponible.')}</small>}
   <Button disabled={busy||!v.date||slots.loading||!slots.data?.slots.includes(v.time)} aria-describedby={(!v.date||!slots.data?.slots.includes(v.time))&&!slots.loading?'quote-submit-help':undefined} type="submit">{tx('Enviar cotización')}</Button>
  </form></details>}
  <ServiceTracking key={pro?r.status:r.id} id={r.id} status={r.status} professional={pro}/>
  {((!pro&&['pending','quoted','accepted','contracted'].includes(r.status))||(pro&&['pending','quoted','accepted','contracted'].includes(r.status)))&&<>
   <Button variant="quiet" disabled={busy} onClick={()=>setCancel(!cancel)}>{tx(pro&&['pending','quoted'].includes(r.status)?'Rechazar solicitud':'Cancelar solicitud')}</Button>
   {cancel&&<form className="form-stack" onSubmit={e=>{e.preventDefault();change(pro&&['pending','quoted'].includes(r.status)?'rejected':'cancelled',reason);}}><label className="field">{tx('Motivo')}<textarea required minLength={5} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label><Button disabled={busy} type="submit" className="btn-danger">{tx('Confirmar decisión')}</Button><Button variant="quiet" type="button" onClick={()=>setCancel(false)}>{tx('Volver')}</Button></form>}
  </>}
  {['accepted','contracted','en_route','arrived','in_progress','awaiting_confirmation'].includes(r.status)&&contactInfo&&<div className="contact-phone-card card">
   <div className="contact-phone-meta">
    <small>{tx('Teléfono de contacto')}</small>
    <strong className="contact-phone-number">{contactInfo.display}</strong>
   </div>
   <div className="contact-phone-actions">
    <a className="btn btn-outline" href={contactInfo.href}>{tx('Contactar por teléfono')}</a>
    <Button type="button" variant="quiet" onClick={()=>void copyPhoneNumber(contactInfo.display)}>{tx(copiedPhone?'Número copiado':'Copiar número')}</Button>
   </div>
   {copiedPhone&&<span className="sr-only" role="status">{tx('Número copiado')}</span>}
  </div>}
  {r.review?<section><h3>{tx('Reseña del servicio')}</h3><p className="review-stars" aria-label={tx('{0} de 5 estrellas',{0:r.review.rating})}>{'★'.repeat(r.review.rating)}{'☆'.repeat(5-r.review.rating)} <span>{r.review.rating}/5</span></p>{r.review.comment&&<p className="preserve-lines">{r.review.comment}</p>}</section>:!pro&&r.status==='completed'&&<form className="form-stack" onSubmit={e=>{e.preventDefault();run(`/requests/${r.id}/review`,{rating:Number(rating),comment:comment.trim()});}}><h3>{tx('Califica tu experiencia')}</h3><fieldset className="star-rating" role="radiogroup" aria-label={tx('Calificación')}><legend>{tx('Selecciona de 1 a 5 estrellas')}</legend>{[1,2,3,4,5].map(n=>{const active=Number(rating)>=n;const selected=Number(rating)===n;return <button type="button" role="radio" aria-checked={selected} aria-label={tx('{0} de 5 estrellas',{0:n})} tabIndex={selected?0:-1} className={`star-btn ${active?'active':''}`} key={n} onClick={()=>setRating(String(n))} onKeyDown={event=>{if(['ArrowRight','ArrowUp'].includes(event.key)){event.preventDefault();setRating(String(Math.min(5,n+1)));}else if(['ArrowLeft','ArrowDown'].includes(event.key)){event.preventDefault();setRating(String(Math.max(1,n-1)));}}}><svg width="22" height="22" viewBox="0 0 24 24" fill={active?'currentColor':'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg></button>;})}<span className="star-rating-summary" role="status">{tx('{0} de 5 estrellas',{0:rating})}</span></fieldset><label className="field">{tx('Tu comentario (opcional)')}<textarea maxLength={1000} placeholder={tx('Cuéntanos brevemente cómo fue la atención (opcional).')} value={comment} onChange={e=>setComment(e.target.value)}/></label><Button disabled={busy} type="submit">{tx('Publicar reseña')}</Button></form>}
  {(r.quotes?.length||0)>1&&<details><summary>{tx('Cotizaciones anteriores')}</summary>{r.quotes!.slice(1).map(q=><article className="quote-history" key={q.id}><strong>{money(q.amount)}</strong><p>{q.scope}</p><p>{q.conditions}</p><BookingTime start={q.starts_at}/><small>{tx(q.status==='rejected'?'Cotización rechazada':'Propuesta reemplazada')}</small></article>)}</details>}
 {confirmation}
 </section>;
}

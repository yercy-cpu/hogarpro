import { useEffect, useState, useRef, type FormEvent } from 'react';
import { useI18n } from '../i18n/I18n';
import { api, type RequestStatus } from '../lib/api';
import { useResource } from '../lib/hooks';
import { Badge, Button, ErrorBox, PartialStateBanner, Skeleton } from './UI';
import { BookingTime } from './ServiceWorkflow';

interface Weekly {weekday:number;start:string;end:string}
interface Block {day:string;start:string;end:string}
export default function Agenda({professional=false}:{professional?:boolean}){
 const {tx}=useI18n();const schedule=useResource<{weekly:Weekly[];blocks:Block[]}>(professional?'/me/schedule':null);
 const agenda=useResource<{bookings:{id:number;status:RequestStatus;description:string;booking_start:string|null;booking_end:string|null;client_name:string;professional_name:string}[]}>('/me/agenda');
 const [weekly,setWeekly]=useState<Weekly[]>([]),[blocks,setBlocks]=useState<Block[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const scheduleEditor = useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  if (professional && window.location.hash === "#horarios") {
   scheduleEditor.current?.scrollIntoView({block:"start"});
   scheduleEditor.current?.querySelector("summary")?.focus({preventScroll:true});
  }
 },[professional]);
 const dirty = Boolean(schedule.data) && (JSON.stringify(weekly) !== JSON.stringify(schedule.data?.weekly) || JSON.stringify(blocks) !== JSON.stringify(schedule.data?.blocks));
 const valid = [...weekly,...blocks].every(row => row.start && row.end && row.start < row.end) && blocks.every(row => row.day);
 useEffect(()=>{if(schedule.data){setWeekly(schedule.data.weekly);setBlocks(schedule.data.blocks);}},[schedule.data]);
 const bookings=[...(agenda.data?.bookings||[])].sort((a,b)=>(a.booking_start||'9999').localeCompare(b.booking_start||'9999'));
 const bookingMs=(value:string)=>new Date(value.replace(' ','T')+'-05:00').getTime();
 const isPast=(b:(typeof bookings)[number])=>{
  if(['completed','cancelled','rejected'].includes(b.status))return true;
  const refTime=b.booking_end||b.booking_start;
  if(!refTime)return false;
  return bookingMs(refTime)<Date.now()&&!['en_route','arrived','in_progress'].includes(b.status);
 };
 const upcomingBookings=bookings.filter(b=>!isPast(b));
 const pastBookings=bookings.filter(isPast).sort((a,b)=>(b.booking_start||'').localeCompare(a.booking_start||''));
 const upcoming=upcomingBookings.find(b=>['accepted','contracted'].includes(b.status)&&b.booking_start&&bookingMs(b.booking_start)>=Date.now());
 const upcomingRest=upcomingBookings.filter(b=>b.id!==upcoming?.id);
 const days=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
 async function save(e:FormEvent){e.preventDefault();if(busy||!dirty||!valid)return;setBusy(true);setError('');setSaved(false);try{await api('/me/schedule',{method:'PUT',body:{weekly,blocks}});setSaved(true);schedule.retry();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <section className="agenda-section"><div className="section-heading"><h1>{tx('Mi agenda')}</h1><button type="button" className="btn btn-outline" disabled={agenda.loading} onClick={agenda.retry}>{tx('Actualizar')}</button></div>{professional&&<a className="text-link agenda-schedule-link" href="#horarios" onClick={()=>{if(scheduleEditor.current)scheduleEditor.current.open=true;}}>{tx('Configurar horarios y bloqueos')}</a>}
  <p className="section-description">{tx('Los horarios se muestran en hora de Perú. Solo las contrataciones confirmadas reservan espacio.')}</p>
  {agenda.partial&&<PartialStateBanner loading={agenda.loading} onRefresh={agenda.retry}/>}
  {agenda.error&&<ErrorBox message={agenda.error.message} retry={agenda.retry}/>}{agenda.loading&&<Skeleton variant="agenda" count={3}/>}
  {!agenda.loading&&!agenda.error&&!agenda.data?.bookings.length&&<div className="card agenda-empty"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/></svg><div><h2>{tx('Aún no tienes atenciones confirmadas.')}</h2>{professional?<a className="text-link" href="#horarios" onClick={()=>{if(scheduleEditor.current)scheduleEditor.current.open=true;}}>{tx("Configurar horarios y bloqueos")}</a>:<div className="agenda-empty-actions"><a className="btn btn-primary" href="/servicios">{tx("Explorar servicios")}</a><a className="text-link" href="/mis-solicitudes">{tx("Ver mis solicitudes")}</a></div>}</div></div>}
  {upcoming&&<article className="agenda-featured"><div><p className="eyebrow">{tx("Próxima atención")}</p><h2>{professional?upcoming.client_name:upcoming.professional_name}</h2><BookingTime start={upcoming.booking_start!} end={upcoming.booking_end||undefined}/><p>{upcoming.description}</p></div><div><Badge status={upcoming.status}/><a className="btn btn-primary" href={'/solicitud?id='+upcoming.id}>{tx("Ver detalle y siguiente paso")}</a></div></article>}
  {upcomingRest.length>0&&<section className="agenda-group"><h2>{tx('Próximas atenciones')}</h2><div className="agenda-list">{upcomingRest.map(b=><article className="card agenda-item" key={b.id}><Badge status={b.status}/><h3>{professional?b.client_name:b.professional_name}</h3>{b.booking_start?<BookingTime start={b.booking_start} end={b.booking_end||undefined}/>:<p>{tx('Atención anterior pendiente de coordinar horario.')}</p>}<p>{b.description}</p><a className="btn btn-outline" href={'/solicitud?id='+b.id}>{tx('Ver solicitud →')}</a></article>)}</div></section>}
  {pastBookings.length>0&&<section className="agenda-group agenda-history-section"><h2>{tx('Historial de citas anteriores')} ({pastBookings.length})</h2><div className="agenda-list">{pastBookings.map(b=><article className="card agenda-item" key={b.id}><Badge status={b.status}/><h3>{professional?b.client_name:b.professional_name}</h3>{b.booking_start?<BookingTime start={b.booking_start} end={b.booking_end||undefined}/>:<p>{tx('Atención anterior pendiente de coordinar horario.')}</p>}<p>{b.description}</p><a className="btn btn-outline" href={'/solicitud?id='+b.id}>{tx('Ver solicitud →')}</a></article>)}</div></section>}
  {professional&&<details id="horarios" ref={scheduleEditor} className="card schedule-editor" open={typeof window!=="undefined" && window.location.hash==="#horarios" || undefined}><summary>{tx('Configurar horarios y bloqueos')}</summary><p>{tx('Define tus días de trabajo. Los cambios no pueden afectar contrataciones confirmadas.')}</p>
   {schedule.loading?<Skeleton variant="requests" count={2}/>:schedule.error?<ErrorBox message={schedule.error.message} retry={schedule.retry}/>:<form className="form-stack" onSubmit={save}>
    {!weekly.length&&<p>{tx('Configura al menos una franja antes de enviar cotizaciones.')}</p>}
    <fieldset className="schedule-fieldset"><legend>{tx('Disponibilidad semanal')}</legend>{weekly.map((w,i)=><div className="schedule-row" key={i}><label className="field">{tx('Día')}<select value={w.weekday} onChange={e=>{setSaved(false);setWeekly(x=>x.map((v,j)=>i===j?{...v,weekday:Number(e.target.value)}:v));}}>{days.map((d,k)=><option key={d} value={k}>{tx(d)}</option>)}</select></label><label className="field">{tx('Desde')}<input type="time" required value={w.start} onChange={e=>{setSaved(false);setWeekly(x=>x.map((v,j)=>i===j?{...v,start:e.target.value}:v));}}/></label><label className="field">{tx('Hasta')}<input type="time" required value={w.end} onChange={e=>{setSaved(false);setWeekly(x=>x.map((v,j)=>i===j?{...v,end:e.target.value}:v));}}/></label><Button variant="quiet" type="button" aria-label={tx('Quitar franja')} onClick={()=>{setSaved(false);setWeekly(x=>x.filter((_,j)=>i!==j));}}>{tx('Quitar')}</Button></div>)}</fieldset>
    <Button type="button" variant="outline" disabled={weekly.length>=28} onClick={()=>{setSaved(false);setWeekly(x=>[...x,{weekday:1,start:'08:00',end:'18:00'}]);}}>{tx('Añadir franja')}</Button>
    <fieldset className="schedule-fieldset"><legend>{tx('Descansos y bloqueos por fecha')}</legend>{blocks.map((b,i)=><div className="schedule-row" key={i}><label className="field">{tx('Fecha')}<input type="date" required value={b.day} onChange={e=>{setSaved(false);setBlocks(x=>x.map((v,j)=>i===j?{...v,day:e.target.value}:v));}}/></label><label className="field">{tx('Desde')}<input type="time" required value={b.start} onChange={e=>{setSaved(false);setBlocks(x=>x.map((v,j)=>i===j?{...v,start:e.target.value}:v));}}/></label><label className="field">{tx('Hasta')}<input type="time" required value={b.end} onChange={e=>{setSaved(false);setBlocks(x=>x.map((v,j)=>i===j?{...v,end:e.target.value}:v));}}/></label><Button type="button" variant="quiet" aria-label={tx('Quitar bloqueo')} onClick={()=>{setSaved(false);setBlocks(x=>x.filter((_,j)=>i!==j));}}>{tx('Quitar')}</Button></div>)}</fieldset>
    <Button type="button" variant="outline" disabled={blocks.length>=90} onClick={()=>{setSaved(false);setBlocks(x=>[...x,{day:'',start:'08:00',end:'18:00'}]);}}>{tx('Añadir bloqueo')}</Button>
    {error&&<ErrorBox message={error}/>} {dirty&&!valid&&<p role="status">{tx("Completa las fechas y verifica que la hora de fin sea posterior a la de inicio.")}</p>}{saved&&<p role="status">{tx('Disponibilidad guardada.')}</p>}<Button type="submit" disabled={busy||schedule.loading||!dirty||!valid}>{tx(busy?"Guardando…":"Guardar disponibilidad")}</Button>
   </form>}
  </details>}
 </section>;
}

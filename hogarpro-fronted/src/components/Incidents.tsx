import {useState, type FormEvent} from 'react';
import {api,dateTime} from '../lib/api';
import {useQuery,useResource} from '../lib/hooks';
import {useI18n} from '../i18n/I18n';
import {Button,Empty,ErrorBox,Skeleton} from './UI';

const kinds={service:'Problema con el servicio',conduct:'Conducta inadecuada',payment:'Problema con el pago',other:'Otro problema'} as const;
const states={open:'Abierta',reviewing:'En revisión',resolved:'Resuelta'} as const;
type Kind=keyof typeof kinds;
type Status=keyof typeof states;
type Incident={id:number;request_id:number;kind:Kind;status:Status;created_at:string;updated_at:string};
type OwnIncident=Incident&{description:string;response:string|null};
type AdminIncident=Incident&{reporter_role:'client'|'professional'};
type AuditEvent={id:number;status:Status;note:string;created_at:string;actor_role:string;actor_name:string|null};
const requestRef=(id:number)=>`HP-${String(id).padStart(4,'0')}`;
const caseRef=(id:number)=>`IN-${String(id).padStart(4,'0')}`;

function IncidentStatus({status}:{status:Status}){
 const {tx}=useI18n();
 return <span className={`badge ${status==='open'?'pending':status==='resolved'?'completed':'accepted'}`}>{tx(states[status])}</span>;
}

export function RequestIncidents({requestId}:{requestId:number}){
 const {tx,language}=useI18n();
 const path=`/requests/${requestId}/incidents`;
 const list=useResource<{incidents:OwnIncident[]}>(path);
 const [kind,setKind]=useState<Kind>('service');
 const [description,setDescription]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const incidents=list.data?.incidents??[];
 const active=incidents.some(item=>item.status!=='resolved');
 async function submit(event:FormEvent){
  event.preventDefault();
  if(busy||active||list.loading||description.trim().length<10)return;
  setBusy(true);setError('');setMessage('');
  try{
   const created=await api<{id:number}>(path,{method:'POST',body:{kind,description}});
   setMessage(tx('Reporte enviado: {0}',{0:caseRef(created.id)}));
   setDescription('');list.retry();
  }catch(problem){setError((problem as Error).message);}
  finally{setBusy(false);}
 }
 return <section className="detail-card card incident-panel">
  <h2>{tx('Ayuda con esta solicitud')}</h2>
  <p>{tx('Tu reporte y la respuesta de administración se muestran solo en tu cuenta.')}</p>
  {list.loading?<Skeleton variant="requests" count={1}/>:list.error?<ErrorBox message={list.error.message} retry={list.retry}/>:<>
   {incidents.map(item=><details className="incident-card" key={item.id} open={item.status!=='resolved'||undefined}>
    <summary>{caseRef(item.id)} · {tx(kinds[item.kind])} · <IncidentStatus status={item.status}/></summary>
    <p className="preserve-lines">{item.description}</p>
    {item.response&&<p className="preserve-lines"><strong>{tx('Respuesta de administración')}</strong><br/>{item.response}</p>}
    <small>{dateTime(item.updated_at,language)}</small>
   </details>)}
   {!active&&<details className="incident-card">
    <summary>{tx('Reportar un problema')}</summary>
    <form className="form-stack" onSubmit={submit}>
     <label className="field">{tx('Tipo de incidencia')}<select value={kind} onChange={e=>setKind(e.target.value as Kind)}>
      {Object.entries(kinds).map(([value,label])=><option key={value} value={value}>{tx(label)}</option>)}
     </select></label>
     <label className="field">{tx('Describe lo sucedido')}<textarea value={description} onChange={e=>setDescription(e.target.value)} required minLength={10} maxLength={1500}/></label>
     {error&&<ErrorBox message={error}/>}
     <Button type="submit" disabled={busy||description.trim().length<10}>{tx('Enviar reporte')}</Button>
    </form>
   </details>}
  </>}
  {message&&<p className="notice success" role="status">{message}</p>}
 </section>;
}

export default function AdminIncidents(){
 const {tx}=useI18n();
 const params=useQuery();
 if(!params)return <Skeleton variant="table" count={5}/>;
 const id=Number(params.get('id'));
 const filter=params.get('filter')||'all';
 const number=Number(params.get('page'));
 const page=Number.isInteger(number)&&number>0&&number<=10000?number:1;
 const selected=Object.hasOwn(states,filter)?filter as Status:'all';
 return <section className="incident-panel">
  <h2>{tx('Incidencias')}</h2>
  {Number.isSafeInteger(id)&&id>0?<AdminCase key={id} id={id}/>:<IncidentQueue filter={selected} page={page}/>}
 </section>;
}

function queueUrl(filter:Status|'all',page=1){
 return '/admin/incidents?'+new URLSearchParams({filter,page:String(page)});
}

function IncidentQueue({filter,page}:{filter:Status|'all';page:number}){
 const {tx,language}=useI18n();
 const queue=useResource<{incidents:AdminIncident[];hasNext:boolean}>(queueUrl(filter,page));
 return <>
  <form className="card admin-search" action="/admin/incidents">
   <label className="field">{tx('Estado')}<select name="filter" defaultValue={filter}>
    <option value="all">{tx('Todos')}</option>
    {Object.entries(states).map(([key,label])=><option key={key} value={key}>{tx(label)}</option>)}
   </select></label>
   <Button type="submit" variant="outline">{tx('Aplicar')}</Button>
  </form>
  {queue.loading?<Skeleton variant="table" count={5}/>:queue.error?<ErrorBox message={queue.error.message} retry={queue.retry}/>:queue.data&&<>
   {queue.data.incidents.length?<div className="card admin-table" role="region" aria-label={tx('Incidencias')} tabIndex={0}>
    <table><thead><tr>{['Reporte','Solicitud','Tipo de incidencia','Rol','Estado','Fecha de registro'].map(label=><th scope="col" key={label}>{tx(label)}</th>)}</tr></thead>
     <tbody>{queue.data.incidents.map(item=><tr key={item.id}>
      <td><a className="text-link" href={`/admin/incidents?id=${item.id}`}>{caseRef(item.id)}</a></td>
      <td>{requestRef(item.request_id)}</td><td>{tx(kinds[item.kind])}</td><td>{tx(item.reporter_role==='client'?'Cliente':'Profesional')}</td>
      <td><IncidentStatus status={item.status}/></td><td>{dateTime(item.created_at,language)}</td>
     </tr>)}</tbody>
    </table>
   </div>:<Empty title={tx('No hay incidencias con este filtro.')}>{tx('Aquí aparecerán los reportes de clientes y profesionales.')}</Empty>}
   {(page>1||queue.data.hasNext)&&<div className="admin-pagination">
    {page>1&&<a className="btn btn-outline" href={queueUrl(filter,page-1)}>{tx('Anterior')}</a>}
    <span>{tx('Página {0}',{0:page})}</span>
    {queue.data.hasNext&&page<10000&&<a className="btn btn-outline" href={queueUrl(filter,page+1)}>{tx('Siguiente')}</a>}
   </div>}
  </>}
 </>;
}

function AdminCase({id}:{id:number}){
 const {tx,language}=useI18n();
 const path='/admin/incidents/'+id;
 const data=useResource<{incident:AdminIncident&{description:string};events:AuditEvent[]}>(path);
 const [next,setNext]=useState<'reviewing'|'resolved'>('reviewing');
 const [note,setNote]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [saved,setSaved]=useState(false);
 const item=data.data?.incident;
 const nextStatus=item?.status==='reviewing'?'resolved':next;
 async function decide(event:FormEvent){
  event.preventDefault();
  if(!item||busy||data.loading||item.status==='resolved'||note.trim().length<5)return;
  setBusy(true);setError('');setSaved(false);
  try{
   await api(path,{method:'PATCH',body:{next:nextStatus,expected:item.status,note}});
   setNote('');setSaved(true);data.retry();
  }catch(problem){setError((problem as Error).message);}
  finally{setBusy(false);}
 }
 return <>
  <a className="text-link" href="/admin/incidents">{tx('Volver a incidencias')}</a>
  {data.loading?<Skeleton variant="requests" count={2}/>:data.error?<ErrorBox message={data.error.message} retry={data.retry}/>:item&&<>
   <article className="card incident-card">
    <h3>{caseRef(item.id)} · {tx(kinds[item.kind])}</h3>
    <p><a className="text-link" href={`/admin/requests?q=${requestRef(item.request_id)}`}>{requestRef(item.request_id)}</a> · {tx(item.reporter_role==='client'?'Cliente':'Profesional')}</p>
    <IncidentStatus status={item.status}/>
    <p className="preserve-lines">{item.description}</p>
   </article>
   {item.status!=='resolved'&&<form className="card incident-card form-stack" onSubmit={decide}>
    <label className="field">{tx('Nuevo estado')}<select value={nextStatus} onChange={event=>setNext(event.target.value as 'reviewing'|'resolved')}>
     {item.status==='open'&&<option value="reviewing">{tx(states.reviewing)}</option>}<option value="resolved">{tx(states.resolved)}</option>
    </select></label>
    <label className="field">{tx('Respuesta visible para quien reportó')}<textarea value={note} onChange={event=>setNote(event.target.value)} required minLength={5} maxLength={1000}/></label>
    {error&&<><ErrorBox message={error}/><Button type="button" variant="outline" onClick={data.retry}>{tx('Actualizar')}</Button></>}
    <Button type="submit" disabled={busy||note.trim().length<5}>{tx('Guardar decisión')}</Button>
   </form>}
   {saved&&<p role="status" className="notice success">{tx('Decisión registrada.')}</p>}
   <article className="card incident-card">
    <h3>{tx('Historial de auditoría')}</h3>
    <ol className="timeline">{data.data?.events.map(event=><li key={event.id}>
     <IncidentStatus status={event.status}/><p>{event.actor_name||tx(event.actor_role==='client'?'Cliente':'Profesional')} · {dateTime(event.created_at,language)}</p>
     {event.note&&<p className="preserve-lines">{event.note}</p>}
    </li>)}</ol>
   </article>
  </>}
 </>;
}

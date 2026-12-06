import { useEffect, useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n/I18n';
import { appointment, dateTime, statuses, type RequestStatus, type ServiceRequest, type User } from '../../lib/api';
import { useQuery, useResource } from '../../lib/hooks';
import { getQueuedRequests, type QueuedRequest } from '../../lib/offlineStore';
import { triggerOfflineSync } from '../../lib/pwa';
import { nextStep } from '../../lib/requestPresentation';
import { Avatar, Badge, Button, Empty, ErrorBox, PartialStateBanner, Skeleton } from '../UI';

export function requestAction(request:ServiceRequest,professional:boolean){
 if(professional){
  switch(request.status){
   case 'pending':return {label:'Preparar cotización',urgent:true};
   case 'accepted':
   case 'contracted':return {label:'Ver atención e iniciar desplazamiento',urgent:true};
   case 'en_route':return {label:'Ver atención y confirmar llegada',urgent:true};
   case 'arrived':return {label:'Ver atención e iniciar trabajo',urgent:true};
   case 'in_progress':return {label:'Solicitar confirmación de finalización',urgent:true};
   case 'quoted':return {label:'Ver cotización enviada',urgent:false};
  }
 } else {
  if(request.status==='quoted')return {label:'Revisar cotización',urgent:true};
  if(request.status==='awaiting_confirmation')return {label:'Revisar finalización',urgent:true};
  if(request.status==='completed'&&request.has_review===0&&!request.review)return {label:'Calificar servicio',urgent:true};
 }
 return {label:'Ver detalle',urgent:false};
}

export function RequestCard({r,user}:{r:ServiceRequest;user:User}){
 const {tx,language}=useI18n();
 const professional=user.role==='professional';
 const other=professional?r.client_name:r.professional_name;
 const action=requestAction(r,professional);
 const scheduled=Boolean(r.booking_start||r.preferred_when==='scheduled');
 return <article className="request-card compact-request card">
  <Avatar name={other}/>
  <div className="request-body">
   <div className="request-identity"><h3>{tx(r.category_name)}</h3><span className="request-code">{'HP-'+String(r.id).padStart(4,'0')}</span><Badge status={r.status} label={professional&&r.status==='quoted'?'Cotización enviada':undefined}/></div>
   <div className="request-meta"><span>{other} · {r.district}</span><span>{scheduled?appointment(r,language):dateTime(r.updated_at||r.created_at,language)}</span></div>
   {action.urgent&&<p className="request-next">{tx(nextStep(r.status,professional?'professional':'client'))}</p>}
  </div>
  <a href={'/solicitud?id='+r.id+(!professional&&r.status==='quoted'?'#cotizacion':'')} className={'btn btn-'+(action.urgent?'primary':'outline')}>{tx(action.label)}</a>
 </article>;
}

const requestsPageSize = 20;

export function RequestList({user}:{user:User}){
 const {tx}=useI18n();
 const query=useQuery();
 const [filter,setFilter]=useState('all');
 const [searchQuery,setSearchQuery]=useState('');
 const [draftSearch,setDraftSearch]=useState('');
 const [page,setPage]=useState(1);
 const [initialized,setInitialized]=useState(false);
 const [queued,setQueued]=useState<QueuedRequest[]>([]);
 const [syncingQueue,setSyncingQueue]=useState(false);
 useEffect(()=>{
  if(!query||initialized)return;
  const value=query.get('estado');
  const qValue=(query.get('q')||'').trim().slice(0,100);
  const rawPage=Number(query.get('page')||1);
  if(value&&Object.hasOwn(statuses,value))setFilter(value);
  if(qValue){setSearchQuery(qValue);setDraftSearch(qValue);}
  if(Number.isInteger(rawPage)&&rawPage>=1&&rawPage<=10000)setPage(rawPage);
  setInitialized(true);
 },[query,initialized]);
 const endpoint=filter==='all'&&page===1&&!searchQuery?'/requests':`/requests?${new URLSearchParams({...(filter!=='all'?{status:filter}:{}),...(searchQuery?{q:searchQuery}:{}),page:String(page),limit:String(requestsPageSize)})}`;
 const list=useResource<{requests:ServiceRequest[];page?:number;limit?:number;total?:number;hasNext?:boolean;totalAll?:number;counts?:Record<string,number>}>(endpoint);
 useEffect(()=>{
  const refreshQueue=()=>void getQueuedRequests(user.id).then(items=>setQueued(items.filter(item=>item.status==='pending')));
  const onSynced=()=>{refreshQueue();list.retry();};
  refreshQueue();
  window.addEventListener('hogarpro:offline-synced',onSynced);
  window.addEventListener('online',refreshQueue);
  return()=>{window.removeEventListener('hogarpro:offline-synced',onSynced);window.removeEventListener('online',refreshQueue);};
 },[user.id]);
 const professional=user.role==='professional';
 const requests=list.data?.requests||[];
 const filtered=filter==='all'?requests:requests.filter(r=>r.status===filter);
 const totalAll=list.data?.totalAll??requests.length;
 const total=list.data?.total??filtered.length;
 const hasNext=Boolean(list.data?.hasNext);
 const totalPages=Math.max(1,Math.ceil(total/requestsPageSize));
 function syncRequestUrl(nextFilter:string,nextPage:number,nextQ=searchQuery){
  if(typeof window==='undefined')return;
  const params=new URLSearchParams();
  if(nextFilter!=='all')params.set('estado',nextFilter);
  if(nextQ)params.set('q',nextQ);
  if(nextPage>1)params.set('page',String(nextPage));
  window.history.replaceState(null,'','/mis-solicitudes'+(params.size?'?'+params:''));
 }
 function selectFilter(nextFilter:string){
  setFilter(nextFilter);
  setPage(1);
  syncRequestUrl(nextFilter,1,searchQuery);
 }
 function changePage(nextPage:number){
  const target=Math.max(1,nextPage);
  setPage(target);
  syncRequestUrl(filter,target,searchQuery);
  requestAnimationFrame(()=>document.getElementById('requests-heading')?.focus());
 }
 function applySearch(event:FormEvent){
  event.preventDefault();
  const nextQ=draftSearch.trim();
  setSearchQuery(nextQ);
  setPage(1);
  syncRequestUrl(filter,1,nextQ);
 }
 function clearAllFilters(){
  setFilter('all');
  setSearchQuery('');
  setDraftSearch('');
  setPage(1);
  syncRequestUrl('all',1,'');
 }
 const isHistory=(r:ServiceRequest)=>['completed','cancelled','rejected'].includes(r.status);
 const needsAction=(r:ServiceRequest)=>requestAction(r,professional).urgent;
 const groups=[
  {title:'Requieren tu atención',items:filtered.filter(r=>!isHistory(r)&&needsAction(r))},
  {title:'En curso',items:filtered.filter(r=>!isHistory(r)&&!needsAction(r))},
  {title:'Historial',items:filtered.filter(isHistory)}
 ];
 const statusOptions=(Object.keys(statuses) as RequestStatus[]).map(status=>({status,count:list.data?.counts?.[status]??requests.filter(r=>r.status===status).length}));
 const noRequestsAtAll=!list.loading&&!list.error&&totalAll===0&&filter==='all'&&!searchQuery;
 return <div className="requests-page">
  <div className="page-head"><p className="eyebrow">{tx(professional?'MI ESPACIO PROFESIONAL':'MI HOGAR')}</p><h1 id="requests-heading" tabIndex={-1}>{tx(professional?'Solicitudes recibidas':'Mis solicitudes')}</h1><p>{tx(professional?'Revisa lo que necesitan tus clientes y responde desde el detalle.':'Consulta tus solicitudes y sigue la respuesta de cada profesional.')}</p></div>
  <div className="request-toolbar card">
   <form className="request-search-form" onSubmit={applySearch}>
    <label className="field">{tx(professional?'Buscar solicitud o cliente':'Buscar solicitud o profesional')}
     <input type="search" maxLength={100} value={draftSearch} onChange={e=>setDraftSearch(e.target.value)} placeholder={tx(professional?'Ej. HP-0012 o nombre del cliente':'Ej. HP-0012 o nombre del profesional')}/>
    </label>
    <Button type="submit">{tx('Buscar')}</Button>
    {searchQuery&&<Button type="button" variant="quiet" onClick={()=>{setDraftSearch('');setSearchQuery('');setPage(1);syncRequestUrl(filter,1,'');}}>{tx('Limpiar búsqueda')}</Button>}
   </form>
   <label className="field">{tx('Estado')}<select value={filter} disabled={noRequestsAtAll} title={noRequestsAtAll?tx('Aún no hay solicitudes para filtrar'):undefined} onChange={event=>selectFilter(event.target.value)}><option value="all">{tx('Todas (')}{totalAll})</option>{statusOptions.filter(({count,status})=>count||status===filter).map(({status,count})=><option key={status} value={status}>{tx(professional&&status==='quoted'?'Cotización enviada':statuses[status])} ({count})</option>)}</select></label>
   <Button variant="outline" disabled={list.loading} onClick={list.retry}>{tx('Actualizar')}</Button>
  </div>
  {queued.length>0&&<div className="notice warning partial-banner" role="status"><span>{tx(queued.length===1?'Tienes {0} solicitud pendiente de envío sin conexión.':'Tienes {0} solicitudes pendientes de envío sin conexión.',{0:queued.length})}</span><Button type="button" variant="outline" disabled={syncingQueue} onClick={()=>{setSyncingQueue(true);void triggerOfflineSync().finally(()=>setSyncingQueue(false));}}>{tx('Sincronizar ahora')}</Button></div>}
  {list.partial&&<PartialStateBanner loading={list.loading} onRefresh={list.retry}/>}
  {list.loading?<Skeleton variant="requests" count={4}/>:list.error?<ErrorBox message={list.error.message} retry={list.retry}/>:filtered.length?<>
   <div className="request-groups">{groups.filter(group=>group.items.length).map(group=><section className="request-list" key={group.title}><h2>{tx(group.title)}</h2>{group.items.map(r=><RequestCard r={r} user={user} key={r.id}/>)}</section>)}</div>
   {(page>1||hasNext)&&<nav className="pagination" aria-label={tx('Paginación')}>
    <Button type="button" variant="outline" disabled={page<=1} onClick={()=>changePage(page-1)}>{tx('Anterior')}</Button>
    <span className="pagination-status">{tx('Página {0} de {1}',{0:page,1:totalPages})}</span>
    <Button type="button" variant="outline" disabled={!hasNext} onClick={()=>changePage(page+1)}>{tx('Siguiente')}</Button>
   </nav>}
  </>:<Empty icon={<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 10h8M8 14h5"/></svg>} title={(totalAll||searchQuery)?tx('No hay solicitudes con este filtro'):professional?tx('Aún no has recibido solicitudes'):tx('Tu primera solicitud empieza aquí')} action={(totalAll||searchQuery)?<Button type="button" variant="outline" onClick={clearAllFilters}>{tx('Ver todas las solicitudes')}</Button>:undefined} href={(!totalAll&&!searchQuery&&!professional)?'/servicios':undefined} label={tx('Explorar servicios')}>{(totalAll||searchQuery)?tx('Cambia la búsqueda o el estado para ver las demás solicitudes.'):professional?tx('Mantén tu disponibilidad activa. Las nuevas solicitudes aparecerán en esta sección.'):tx('Encuentra al profesional que necesitas y cuéntale cómo puede ayudarte.')}</Empty>}
 </div>;
}

export default RequestList;

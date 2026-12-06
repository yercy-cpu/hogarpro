import {useState} from 'react';
import {useQuery, useResource} from '../lib/hooks';
import {api, dateTime, statuses, type RequestStatus} from '../lib/api';
import '../styles/admin.css';
import {formatMoney} from '../i18n/format';
import {useI18n} from '../i18n/I18n';
import {Badge, Breadcrumbs, Button, Empty, ErrorBox, PartialStateBanner, Skeleton, StatusBadge} from './UI';
import AdminIncidents from './Incidents';
import AdminCredentials from './Credentials';
import CategoryEditor from './AdminCategories';
import AdminRequestDetail from './AdminRequestDetail';

const sections = {overview:'Resumen',users:'Usuarios',categories:'Categorías',requests:'Solicitudes',quotes:'Cotizaciones',incidents:'Incidencias',credentials:'Documentos'} as const;
type Section = keyof typeof sections;
type Listing = Exclude<Section,'overview'|'incidents'|'credentials'>;
type Row = Record<string,string|number|null> & {id:number};
const columns:Record<Listing,readonly [string,string][]> = {
 users:[['name','Nombre'],['email','Correo'],['phone','Celular'],['role','Rol'],['district','Distrito y ciudad'],['email_verified','Verificación'],['available','Disponibilidad'],['actions','Acciones']],
 categories:[['name','Categoría'],['description','Descripción'],['professionals','Profesionales'],['enabled','Estado'],['edit','Editar categoría']],
 requests:[['id','Solicitud'],['category','Categoría'],['client_name','Cliente'],['professional_name','Profesional'],['status','Estado'],['created_at','Fecha de registro'],['booking_start','Horario confirmado']],
 quotes:[['id','Cotización'],['request_id','Solicitud'],['category','Categoría'],['status','Estado'],['amount','Importe cotizado'],['starts_at','Horario propuesto']],
};
const quoteStates:Record<string,string> = {pending:'Pendiente de respuesta',accepted:'Aceptada',rejected:'Rechazada',superseded:'Reemplazada'};
const filters:Record<Listing,Record<string,string>>={
 users:{client:'Clientes registrados',professional:'Profesionales registrados',available:'Profesionales disponibles',verified:'Cuentas verificadas',unverified:'Pendientes de verificación'},
 categories:{},
 requests:{active:'Atenciones activas',...statuses},
 quotes:quoteStates,
};
const reference=(id:number|string)=>`HP-${String(id).padStart(4,'0')}`;
function listUrl(section:Listing,filter='',q='',page=1,period:Period='all',sort:'newest'|'oldest'='newest'){
 const params=new URLSearchParams();
 if(filter)params.set('filter',filter);
 if(q)params.set('q',q);
 if(section==='requests'&&period!=='all')params.set('period',period);
 if(section==='requests'&&sort!=='newest')params.set('sort',sort);
 if(page>1)params.set('page',String(page));
 return '/admin/'+section+(params.size?'?'+params:'');
}

const sidebarGroups: {label:string;items:Section[]}[]=[
 {label:'Administración',items:['overview']},
 {label:'Personas y catálogo',items:['users','credentials','categories']},
 {label:'Operación',items:['requests','quotes','incidents']},
];

function AdminNavigation({section}:{section:Section}){
 const {tx}=useI18n();
 return <nav aria-label={tx('Secciones de administración')} className="admin-side-links">
  {sidebarGroups.map(group=><div key={group.label} className="admin-side-group">
   <p>{tx(group.label)}</p>
   {group.items.map(key=><a key={key} aria-current={key===section?'page':undefined} href={key==='overview'?'/admin':'/admin/'+key}>{tx(sections[key])}</a>)}
  </div>)}
 </nav>;
}

export default function AdminPanel({section,requestCode}:{section:Section;requestCode?:string}) {
 const {t,tx}=useI18n();
 const breadcrumbs=[
  {label:t('nav.home'),href:'/'},
  {label:tx('Panel de administración'),href:section==='overview'&&!requestCode?undefined:'/admin'},
  ...(section!=='overview'?[{label:tx(sections[section]),href:requestCode?'/admin/'+section:undefined}]:[]),
  ...(requestCode?[{label:requestCode}]:[]),
 ];
 return <div className="admin-panel admin-shell">
  <aside className="card admin-sidebar"><AdminNavigation section={section}/></aside>
  <div className="admin-content">
   <Breadcrumbs items={breadcrumbs} />
   <div className="page-head"><h1>{requestCode?tx('Solicitud {0}',{0:requestCode}):tx(sections[section])}</h1></div>
   {section==='requests'&&requestCode?<AdminRequestDetail code={requestCode}/>:section==='overview'?<Overview/>:section==='incidents'?<AdminIncidents/>:section==='credentials'?<AdminCredentials/>:<Directory key={section} section={section}/>}
  </div>
 </div>;
}

const periods = {'7':'Últimos 7 días','30':'Últimos 30 días',all:'Todo el historial'} as const;
type Period = keyof typeof periods;
type Point = {date:string;total:number};
type Statistics = {
 totals:{requests:number;completed:number;cancelled:number};
 available:number;unresolvedIncidents:number;pendingCredentials?:number;today:string;
 states:{status:RequestStatus;total:number}[];
 categories:{name:string;total:number}[];
 series:Point[];
 activity:{id:number;request_id:number;status:RequestStatus;created_at:string;category:string}[];
};
function parsePeriod(value:string|null, fallback:Period='all'):Period {
 return value&&Object.hasOwn(periods,value)?value as Period:fallback;
}
function PeriodSelect({period}:{period:Period}){
 const {tx}=useI18n();
 return <label className="field">{tx('Periodo')}<select name="period" defaultValue={period}>
  {Object.entries(periods).map(([key,label])=><option key={key} value={key}>{tx(label)}</option>)}
 </select></label>;
}
function Overview() {
 const params=useQuery();
 if(!params)return <Skeleton variant="cards" count={3}/>;
 return <StatisticsDashboard period={parsePeriod(params.get('period'),'30')}/>;
}
function StatisticsDashboard({period}:{period:Period}) {
 const {tx,language}=useI18n();
 const result=useResource<Statistics>('/admin/overview?period='+period);
 const locale=language==='en'?'en-PE':'es-PE';
 const number=new Intl.NumberFormat(locale);
 const percent=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:1});
 const stats=result.data;
 const totals=stats?.totals;
 return <>
  <div className="admin-stats-heading">
   <h2>{tx('Resumen de la plataforma')}</h2>
   <form action="/admin" className="admin-period-form"><PeriodSelect period={period}/><Button type="submit">{tx('Filtrar')}</Button></form>
  </div>
  {result.partial&&<PartialStateBanner loading={result.loading} onRefresh={result.retry}/>}
  {result.loading?<Skeleton variant="cards" count={3}/>:result.error?<ErrorBox message={result.error.message} retry={result.retry}/>:stats&&totals&&<>
   <div className="admin-kpis">
    <a className="card admin-kpi" href={listUrl('requests','','',1,period)}><span>{tx('Total de solicitudes')}</span><strong>{number.format(totals.requests)}</strong></a>
    <a className="card admin-kpi" href={listUrl('requests','completed','',1,period)}><span>{tx('Solicitudes finalizadas')}</span><strong>{number.format(totals.completed)}</strong></a>
    <a className="card admin-kpi" href={listUrl('requests','cancelled','',1,period)}><span>{tx('Tasa de cancelación')}</span><strong>{totals.requests?percent.format(totals.cancelled/totals.requests):'—'}</strong>
     <small>{totals.requests?tx('{0} canceladas',{0:totals.cancelled}):tx('Sin solicitudes para calcular la tasa')}</small></a>
    <a className="card admin-kpi" href={listUrl('users','available')}><span>{tx('Profesionales disponibles')}</span><strong>{number.format(stats.available)}</strong><small>{tx('Estado actual')}</small></a>
   </div>
   <div className="admin-operational-links">
    <div className="card admin-pending-links">
     <strong>{tx('Incidencias sin resolver')} · {number.format(stats.unresolvedIncidents)}</strong>
     <div><a className="text-link" href="/admin/incidents?filter=open">{tx('Incidencias abiertas')}</a><a className="text-link" href="/admin/incidents?filter=reviewing">{tx('En revisión')}</a></div>
    </div>
    <a className="card admin-incident-shortcut" href="/admin/credentials?filter=pending"><strong>{tx('Documentos pendientes')} · {number.format(stats.pendingCredentials??0)}</strong><span aria-hidden="true">→</span></a>
   </div>
   <div className="admin-charts-row">
    <section className="card admin-chart-card">
     <h2>{tx('Solicitudes creadas')}</h2><p className="section-description">{tx(period==='all'?'Por semana':'Por día')} · {tx(periods[period])}</p>
     {totals.requests?<LineChart stats={stats} period={period}/>:<p>{tx('No hay solicitudes en este periodo.')}</p>}
    </section>
    <section className="card admin-chart-card">
     <h2>{tx('Solicitudes por estado')}</h2><p className="section-description">{tx(periods[period])}</p>
     {totals.requests?<div className="admin-donut-layout">
      <div className="admin-donut">
       <svg viewBox="0 0 100 100" aria-hidden="true">
        {stats.states.map(({status,total},index)=>{
         const offset=stats.states.slice(0,index).reduce((sum,item)=>sum+item.total,0)/totals.requests*100;
         const part=total/totals.requests*100;
         const gap=stats.states.length>1?Math.min(1.3,part*.35):0;
         return <circle key={status} className={`badge ${status}`} cx="50" cy="50" r="41" pathLength="100" fill="none" stroke="currentColor" strokeWidth="12"
          strokeDasharray={`${part-gap} ${100-part+gap}`} strokeDashoffset={-offset} transform="rotate(-90 50 50)"/>;
        })}
       </svg>
       <div><strong>{number.format(totals.requests)}</strong><span>{tx('Solicitudes')}</span></div>
      </div>
      <ul className="admin-legend">{stats.states.map(({status,total})=><li key={status}>
       <a href={listUrl('requests',status,'',1,period)}><Badge status={status}/><span>{number.format(total)} · {percent.format(total/totals.requests)}</span></a>
      </li>)}</ul>
     </div>:<p>{tx('No hay solicitudes en este periodo.')}</p>}
    </section>
   </div>
   <section className="card admin-chart-card admin-category-chart">
    <h2>{tx('Categorías más solicitadas')}</h2><p className="section-description">{tx(periods[period])}</p>
    {stats.categories.length?<ul>{stats.categories.map(item=><li key={item.name}>
     <span>{tx(item.name)}</span><span className="admin-bar" aria-hidden="true"><span style={{width:`${item.total/stats.categories[0].total*100}%`}}/></span><strong>{number.format(item.total)}</strong>
    </li>)}</ul>:<p>{tx('No hay solicitudes en este periodo.')}</p>}
   </section>
   <section className="card admin-chart-card admin-activity">
    <h2>{tx('Actividad reciente')}</h2><p className="section-description">{tx('Último cambio por solicitud del periodo')}</p>
    {stats.activity.length?<ul>{stats.activity.map(item=><li key={item.id}>
     <a className="text-link" href={`/admin/requests/${reference(item.request_id)}`}>{reference(item.request_id)} · {tx(item.category)}</a>
     <div><Badge status={item.status}/><small>{dateTime(item.created_at,language)}</small></div>
    </li>)}</ul>:<p>{tx('Aún no hay actividad registrada.')}</p>}
   </section>
  </>}
 </>;
}

function LineChart({stats,period}:{stats:Statistics;period:Period}){
 const {tx,language}=useI18n();
 const dates=new Intl.DateTimeFormat(language==='en'?'en-PE':'es-PE',{day:'numeric',month:'short',timeZone:'UTC'});
 const days=new Map(stats.series.map(point=>[point.date,point.total]));
 const end=new Date(stats.today+'T12:00:00Z');
 const start=new Date(end);
 const step=period==='all'?7:1;
 if(period==='all'){
  start.setTime(new Date(stats.series[0].date+'T12:00:00Z').getTime());
  end.setUTCDate(end.getUTCDate()-(end.getUTCDay()+6)%7);
 }else start.setUTCDate(start.getUTCDate()-(Number(period)-1));
 const points:Point[]=[];
 for(const cursor=new Date(start);cursor<=end;cursor.setUTCDate(cursor.getUTCDate()+step)){
  const date=cursor.toISOString().slice(0,10);
  points.push({date,total:days.get(date)||0});
 }
 if(!points.length)return <p>{tx('No hay fechas disponibles para este gráfico.')}</p>;
 const peak=Math.max(...points.map(point=>point.total));
 const interval=Math.max(1,Math.ceil(peak/4));
 const ticks=[4,3,2,1,0].map(value=>value*interval);
 const x=(index:number)=>points.length===1?50:index/(points.length-1)*100;
 const y=(total:number)=>100-total/ticks[0]*100;
 const labels=[...new Set([0,Math.floor((points.length-1)/2),points.length-1])];
 return <figure className="admin-trend">
  <div className="admin-trend-body" aria-hidden="true">
   <div className="admin-y-axis">{ticks.map(value=><span key={value}>{value}</span>)}</div>
   <div className="admin-trend-plot">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
     {ticks.map(value=><line key={value} x1="0" y1={y(value)} x2="100" y2={y(value)} className="admin-gridline"/>)}
     {points.length>1&&<polyline points={points.map(({total},i)=>`${x(i)},${y(total)}`).join(' ')} className="admin-line"/>}
     {points.length===1&&<line x1="43" y1={y(points[0].total)} x2="57" y2={y(points[0].total)} className="admin-line"/>}
    </svg>
    <div className="admin-x-axis">{labels.map(index=><span key={index}>{dates.format(new Date(points[index].date+'T12:00:00Z'))}</span>)}</div>
   </div>
  </div>
  <figcaption>{tx('{0} solicitudes en total · máximo de {1} por intervalo',{0:stats.totals.requests,1:peak})}</figcaption>
  <details><summary>{tx('Ver datos del gráfico')}</summary><ul>{points.map(point=><li key={point.date}><time dateTime={point.date}>{dates.format(new Date(point.date+'T12:00:00Z'))}</time><strong>{point.total}</strong></li>)}</ul></details>
 </figure>;
}

function Directory({section}:{section:Listing}) {
 const {tx}=useI18n();
 const params=useQuery();
 if(!params)return <Skeleton variant="table" count={6}/>;
 const choices=filters[section];
 const requested=params.get('filter')||'';
 const filter=Object.hasOwn(choices,requested)?requested:'';
 const query=(params.get('q')||'').trim().slice(0,100);
 const period=parsePeriod(params.get('period'));
 const sort=params.get('sort')==='oldest'?'oldest':'newest';
 const number=Number(params.get('page')||1);
 const page=Number.isInteger(number)&&number>=1&&number<=10000?number:1;
 return <section>
  <form className="card admin-search" action={listUrl(section)} method="get">
   <label className="field admin-query">{tx(section==='users'?'Nombre, correo, celular o zona':section==='categories'?'Nombre de categoría':section==='quotes'?'Categoría, cotización o solicitud (HP-xxxx)':'Categoría, persona o solicitud (HP-xxxx)')}
    <input type="search" name="q" maxLength={100} defaultValue={query}/></label>
   {Object.keys(choices).length>0&&<label className="field">{tx(section==='users'?'Rol y disponibilidad':'Estado')}
    <select name="filter" defaultValue={filter}><option value="">{tx('Todos')}</option>
     {Object.entries(choices).map(([value,label])=><option value={value} key={value}>{tx(label)}</option>)}
    </select>
   </label>}
   {section==='requests'&&<><PeriodSelect period={period}/><label className="field">{tx('Ordenar por')}<select name="sort" defaultValue={sort}><option value="newest">{tx('Más recientes primero')}</option><option value="oldest">{tx('Más antiguas primero')}</option></select></label></>}
   <Button type="submit">{tx('Filtrar')}</Button>
   {(query||filter||(section==='requests'&&(period!=='all'||sort!=='newest')))&&<a className="btn btn-quiet" href={listUrl(section)}>{tx('Limpiar búsqueda')}</a>}
  </form>
  <Results section={section} query={query} filter={filter} page={page} period={period} sort={sort}/>
 </section>;
}

function Results({section,query,filter,page,period,sort}:{section:Listing;query:string;filter:string;page:number;period:Period;sort:'newest'|'oldest'}) {
 const {tx,language}=useI18n();
 const [togglingUserId,setTogglingUserId]=useState<number|null>(null);
 const [userActionError,setUserActionError]=useState('');
 const data=useResource<{rows:Row[];hasNext:boolean;total:number}>(listUrl(section,filter,query,page,period,sort));
 if(data.loading)return <Skeleton variant="table" count={6}/>;
 if(data.error)return <ErrorBox message={data.error.message} retry={data.retry}/>;
 if(!data.data)return null;
 async function toggleAvailability(userId:number,available:boolean){
  setTogglingUserId(userId);
  setUserActionError('');
  try{
   await api(`/admin/users/${userId}/availability`,{method:'PATCH',body:{available}});
   data.retry();
  }catch(problem){
   setUserActionError((problem as Error).message);
  }finally{
   setTogglingUserId(null);
  }
 }
 function cell(row:Row,key:string){
  if(key==='edit')return <CategoryEditor key={JSON.stringify(row)} category={{id:row.id,name:String(row.name),description:String(row.description),enabled:Boolean(row.enabled)}} onSaved={data.retry}/>;
  if(key==='actions'){
   if(row.role==='professional'){
    const isAvailable=Boolean(Number(row.available));
    return <div className="admin-row-actions">
     <a className="text-link" href={`/profesional?id=${row.id}`}>{tx('Ver perfil')}</a>
     <Button type="button" variant="outline" disabled={togglingUserId===row.id} onClick={()=>void toggleAvailability(row.id,!isAvailable)}>{tx(isAvailable?'Pausar':'Activar')}</Button>
    </div>;
   }
   return <a className="text-link" href={listUrl('requests','',String(row.name))}>{tx('Ver solicitudes')}</a>;
  }
  const value=row[key];
  if(key==='enabled'){const on=Boolean(Number(value));return <StatusBadge tone={on?'success':'danger'} icon={on?'accepted':'cancelled'} label={on?'Habilitada':'Deshabilitada'}/>;}
  if(value===null||value===undefined)return '—';
  if(key==='email')return <span className="admin-email" title={String(value)}>{String(value)}</span>;
  if(key==='phone'){
   const digits=String(value).trim();
   const formatted=/^\d{9}$/.test(digits)?digits.replace(/^(\d{3})(\d{3})(\d{3})$/,'$1 $2 $3'):digits;
   return <span className="admin-phone">{formatted}</span>;
  }
  if(key==='email_verified'){
   const verified=Number(value)===1;
   return <StatusBadge tone={verified?'success':'warning'} icon={verified?'accepted':'pending'} label={verified?'Verificado':'Pendiente'}/>;
  }
  if(key==='role')return tx(value==='client'?'Cliente':'Profesional');
  if(key==='available')return tx(Number(value)?'Disponible':'No disponible');
  if(key==='status'){if(section==='requests')return <Badge status={value as RequestStatus}/>;const s=String(value);return <StatusBadge tone={s==='accepted'?'success':s==='rejected'?'danger':s==='superseded'?'neutral':'warning'} icon={s==='accepted'?'accepted':s==='rejected'?'rejected':s==='superseded'?'cancelled':'pending'} label={quoteStates[s]||s}/>;}
  if(key==='amount')return formatMoney(Number(value),language);
  if(['created_at','booking_start','starts_at'].includes(key)){
   const date=String(value);
   return dateTime(key==='created_at'?date:date.replace(' ','T')+'-05:00',language);
  }
  if(key==='request_id')return <a className="text-link" href={`/admin/requests/${reference(value)}`}>{reference(value)}</a>;
  if(section==='requests'&&key==='id')return <a className="text-link" href={`/admin/requests/${reference(value)}`}>{reference(value)}</a>;
  return value;
 }
 const {rows,hasNext,total}=data.data;
 const totalPages=Math.max(1,Math.ceil(total/25));
 return <>
  {data.partial&&<PartialStateBanner loading={data.loading} onRefresh={data.retry}/>}
  {userActionError&&<ErrorBox message={userActionError}/>}
  {section==='categories'&&<CategoryEditor onSaved={data.retry}/>}
  {section==='quotes'&&<p className="section-description">{tx('Reemplazada: cotización anterior sustituida al enviar una nueva propuesta o al cancelar/rechazar la solicitud.')}</p>}
  <p className="admin-results-count" role="status">{total===1?tx('1 registro'):tx('{0} registros',{0:total})}</p>
  {rows.length?<>{section==='requests'&&<ul className="admin-request-list" aria-label={tx('Solicitudes')}>
   {rows.map(row=><li className="card" key={row.id}>
    <div><strong>{cell(row,'id')}</strong>{cell(row,'status')}</div>
    <p>{tx('Cliente')}: {row.client_name} · {tx('Profesional')}: {row.professional_name}</p>
    <p>{tx('Fecha de registro')} · {cell(row,'created_at')}</p>
    <details><summary>{tx('Datos de la solicitud')}</summary><p>{tx('Categoría')} · {cell(row,'category')}</p><p>{tx('Horario confirmado')} · {cell(row,'booking_start')}</p><p><a className="text-link" href={`/admin/requests/${reference(row.id)}`}>{tx('Ver detalle de solicitud')}</a></p></details>
   </li>)}
  </ul>}<div className={'card admin-table '+(section==='requests'?'admin-requests-table':'')} role="region" tabIndex={0} aria-label={tx(sections[section])}>
   <table><thead><tr>{columns[section].map(([key,label])=><th scope="col" key={key}>{tx(label)}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}>{columns[section].map(([key])=><td key={key}>{cell(row,key)}</td>)}</tr>)}</tbody>
   </table>
  </div></>:<Empty title={tx(query||filter?'No encontramos coincidencias':'Aún no hay registros en esta sección.')}
   href={query||filter?listUrl(section):undefined} label={tx('Limpiar búsqueda')}>
   {tx(query||filter?'Cambia la búsqueda o quita el filtro para ver más registros.':'Los registros aparecerán aquí cuando estén disponibles.')}
  </Empty>}
  {(page>1||hasNext)&&<div className="admin-pagination">
   {page>1&&<a className="btn btn-outline" href={listUrl(section,filter,query,page-1,period,sort)}>{tx('Anterior')}</a>}
   <span>{tx('Página {0} de {1}',{0:page,1:totalPages})}</span>
   {hasNext&&page<10000&&<a className="btn btn-outline" href={listUrl(section,filter,query,page+1,period,sort)}>{tx('Siguiente')}</a>}
  </div>}
 </>;
}

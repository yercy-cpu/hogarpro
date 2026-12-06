import { useI18n } from '../../i18n/I18n';
import { dateTime } from '../../lib/api';
import { useQuery, useResource } from '../../lib/hooks';
import { Badge, Button, ErrorBox, PartialStateBanner, Skeleton } from '../UI';
import { PeriodSelect } from './AdminShell';
import { listUrl, parsePeriod, periods, reference, type Period, type Point, type Statistics } from './adminConfig';

export function Overview() {
 const params=useQuery();
 if(!params)return <Skeleton variant="cards" count={3}/>;
 return <StatisticsDashboard period={parsePeriod(params.get('period'),'30')}/>;
}

export function StatisticsDashboard({period}:{period:Period}) {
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

export default Overview;

import { useState } from 'react';
import { formatMoney } from '../../i18n/format';
import { useI18n } from '../../i18n/I18n';
import { api, dateTime, type RequestStatus } from '../../lib/api';
import { useQuery, useResource } from '../../lib/hooks';
import { Badge, Button, Empty, ErrorBox, PartialStateBanner, Skeleton, StatusBadge } from '../UI';
import CategoryEditor from './AdminCategories';
import { PeriodSelect } from './AdminShell';
import { columns, filters, listUrl, parsePeriod, quoteStates, reference, sections, type Listing, type Period, type Row } from './adminConfig';

export function Directory({section}:{section:Listing}) {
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

export function Results({section,query,filter,page,period,sort}:{section:Listing;query:string;filter:string;page:number;period:Period;sort:'newest'|'oldest'}) {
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

export default Directory;

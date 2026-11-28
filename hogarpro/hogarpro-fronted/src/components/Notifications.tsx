import { useState } from 'react';
import { api, dateTime, statuses, type RequestStatus } from '../lib/api';
import { useResource } from '../lib/hooks';
import { useI18n } from '../i18n/I18n';
import { Button, Empty, ErrorBox, Skeleton } from './UI';

type Notice={id:number;request_id:number;status:RequestStatus;note:string;created_at:string;actor_name:string;category_name:string;kind:string;read:boolean};
type Inbox={unread:number;items:Notice[];next?:number|null};
export default function Notifications(){
 const {tx,language}=useI18n(); const inbox=useResource<Inbox>('/notifications');
 const [pending,setPending]=useState<number|'all'|null>(null),[problem,setProblem]=useState('');
 async function mark(target:number|'all'){if(pending)return;setPending(target);setProblem('');try{await api(target==='all'?'/notifications/read-all':`/notifications/${target}/read`,{method:'PATCH',body:{}});inbox.retry();}catch(error){setProblem((error as Error).message);}finally{setPending(null);}}
 if(inbox.loading)return <Skeleton count={2}/>; if(inbox.error)return <ErrorBox message={inbox.error.message} retry={inbox.retry}/>;
 const items=inbox.data?.items??[];
 return <section className="section-stack" aria-labelledby="notifications-title"><header className="section-heading"><div><h1 id="notifications-title">{tx('Notificaciones')}</h1><p>{tx('Aquí verás quién actuó y qué debes hacer después.')}</p></div><Button variant="outline" disabled={!inbox.data?.unread||pending!==null} onClick={()=>void mark('all')}>{tx(pending==='all'?'Marcando…':'Marcar todas como leídas')}</Button></header>
  {problem&&<ErrorBox message={problem}/>}<p role="status">{inbox.data?.unread===1?tx('1 notificación sin leer'):`${inbox.data?.unread??0} ${tx('notificaciones sin leer')}`}</p>
  {!items.length?<Empty title={tx('No tienes notificaciones nuevas')} href="/mis-solicitudes" label={tx('Ver mis solicitudes')}>{tx('Los cambios de tus atenciones aparecerán aquí.')}</Empty>:<ul className="request-list">{items.map(item=><li className="card" key={item.id} data-read={item.read}><div className="request-top"><div><h2>{tx(statuses[item.status])}</h2><p>{item.actor_name} · {item.category_name}</p></div>{!item.read&&<span className="badge pending">{tx('Nueva')}</span>}</div>{item.note&&<p>{tx(item.note)}</p>}<small>{dateTime(item.created_at,language)}</small><div className="card-actions"><a className="btn btn-primary" href={`/solicitud?id=${item.request_id}`}>{tx('Abrir solicitud')}</a><Button variant="quiet" disabled={item.read||pending!==null} onClick={()=>void mark(item.id)}>{tx(pending===item.id?'Marcando…':item.read?'Leída':'Marcar como leída')}</Button></div></li>)}</ul>}
 </section>;
}

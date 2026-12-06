import { useMemo, type ReactNode } from 'react';
import { activeRequest, nextStep } from '../lib/requestPresentation';
import { appointment, type Category, type Professional, type ServiceRequest, type User } from '../lib/api';
import type { ActivityRequest, HomeData } from '../lib/home-data';
import { useI18n } from '../i18n/I18n';
import { formatAppointment, formatTime } from '../i18n/format';
import { useResource } from '../lib/hooks';
import { Badge, Button, Empty, ErrorBox, Icon, PartialStateBanner, ProfessionalCard, ServiceCard, Skeleton } from './UI';
import { HomeScenes } from './HomeScenes';
import { serviceScenes } from '../lib/service-photos';

export function Home({user,homeSearch,initialData}:{
 user:User|null;homeSearch?:ReactNode;initialData?:HomeData;
}){
 const {t,tx,language}=useI18n();
 const title=t(user?'home.title':'home.publicTitle');
 const accent=t(user?'home.clientAccent':'home.publicAccent');
 const position=title.indexOf(accent);
 const headline=<h1>{position<0?title:<>{title.slice(0,position)}<mark className="home-accent">{accent}</mark>{title.slice(position+accent.length)}</>}</h1>;
 const activity=useResource<{requests:ActivityRequest[]}>(user?.role==='client'?'/requests':null,initialData?.activity);
 const active=activeRequest(activity.data?.requests||[]);
 const quote=active?.status==='quoted';
 const quoteDetail=useResource<{request: Pick<ServiceRequest,'id'|'quotes'>}>(quote&&active&&!active.quoteSlot?`/requests/${active.id}`:null);
 const detail=quoteDetail.data?.request;
 const pendingQuote=detail?.id===active?.id?detail?.quotes?.find(item=>item.status==='pending'):undefined;
 const quoteSlot=active?.quoteSlot??(pendingQuote&&{start:pendingQuote.starts_at,end:pendingQuote.ends_at});
 const hasActivity=Boolean(active||activity.loading||activity.error);
 const cats=useResource<{categories:Category[]}>('/categories',initialData?.categories);
 const pros=useResource<{professionals:Professional[]}>('/professionals',initialData?.professionals);
 const scenes=useMemo(() => cats.data
   ? serviceScenes.filter(scene => cats.data?.categories.some(category => category.slug === scene))
   : serviceScenes, [cats.data]);
 const search=homeSearch ?? <><label className="home-search-label" htmlFor="home-service-search">{t('home.searchLabel')}</label><form className="search-form" action="/servicios"><div className="search-box"><Icon name="search"/><input id="home-service-search" name="q" placeholder={t('home.placeholder')} maxLength={100}/></div><Button type="submit">{t('home.search')}</Button></form></>;
 const actionLabel=quote?"Revisar cotización":active?.status==='awaiting_confirmation'?"Revisar finalización":"Ver atención";
 const activityHeading=active&&(active.status==='pending'||active.status==='quoted')?'Tu solicitud pendiente':'Tu atención en curso';
 return <>{!user ? <HomeScenes scenes={scenes}>
   <p className="hero-location"><span className="place-icon" aria-hidden="true"/>{t('home.publicArea')}</p>
   {headline}
   <p className="home-public-description">{t('home.publicDescription')}</p>
   {search}
  </HomeScenes> : <HomeScenes scenes={scenes} variant="client" enabled={!hasActivity}
    className={`hero home-hero client-home-hero ${hasActivity?'has-activity':'client-home-discovery'}`}>
 <div className="home-search-intro">
  <p className="eyebrow">{t('home.greeting',{name:user.name.split(' ')[0].toUpperCase()})}</p>
  {headline}
  <p className="hero-location"><span className="place-icon" aria-hidden="true"/>{user.district||'Tamburco, Abancay'}</p>
  {search}
 </div>
 {activity.loading?<Skeleton variant="activity" count={1}/>:activity.error?<aside className="home-activity"><ErrorBox message={activity.error.message} retry={activity.retry}/></aside>:active&&<aside className="home-activity" aria-label={tx(activityHeading)}>
  <p className="eyebrow">{tx(activityHeading)}</p>
  <div className="activity-heading"><h2>{tx(active.category_name)}</h2><Badge status={active.status}/></div>
  <p>{active.professional_name}</p>
  <p className="client-next-step">{tx(nextStep(active.status,'client'))}</p>
  {quoteSlot&&<p className="activity-date">{tx("Horario propuesto")} · {formatAppointment(quoteSlot.start.slice(0,10),quoteSlot.start.slice(11,16),language)} – {formatTime(new Date(quoteSlot.end.replace(' ','T')+'-05:00'),language)}</p>}
  {!quoteSlot&&(active.booking_start||(!quote&&active.preferred_when==='scheduled'))&&<p className="activity-date">{tx(active.booking_start?"Horario confirmado":"Horario solicitado")} · {appointment(active,language)}</p>}
  <a className="btn btn-primary" href={`/solicitud?id=${active.id}${quote?'#cotizacion':''}`}>{tx(actionLabel)}</a>
 </aside>}</HomeScenes>}
 {(cats.partial||pros.partial||activity.partial)&&<PartialStateBanner loading={cats.loading||pros.loading||activity.loading} onRefresh={()=>{cats.retry();pros.retry();if(user?.role==='client')activity.retry();}}/>}
 <section className="section categories-section"><div className="section-heading"><h2>{t('home.explore')}</h2><a className="text-link" href="/servicios">{t('home.all')}</a></div>{cats.loading?<Skeleton count={3}/>:cats.error?<ErrorBox message={cats.error.message} retry={cats.retry}/>:cats.data?.categories.length?<div className="grid-3">{cats.data.categories.map(c=><ServiceCard category={c} key={c.id}/>)}</div>:<Empty title={tx("Aún no hay categorías disponibles")}>{tx("Intenta actualizar la página dentro de unos momentos.")}</Empty>}</section>
 <section className="section professionals-section"><div className="section-heading"><h2>{t('home.recommended')}</h2></div>{pros.loading?<Skeleton/>:pros.error?<ErrorBox message={pros.error.message} retry={pros.retry}/>:pros.data?.professionals.length?<div className="grid-3">{pros.data.professionals.slice(0,3).map(p=><ProfessionalCard professional={p} key={p.id}/>)}</div>:<Empty title={t('home.emptyTitle')}>{t('home.emptyBody')}</Empty>}</section>
 </>;
}

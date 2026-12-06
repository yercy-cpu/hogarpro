import { validationText } from '../i18n/messages';
import { useI18n } from '../i18n/I18n';
import es from '../i18n/es.json';
import type { ReactNode, ButtonHTMLAttributes } from 'react';
import { useState } from 'react';
import { initials, statuses, type Category, type Professional, type RecognitionLevel, type RequestStatus } from '../lib/api';
import type { FeedbackState } from '../lib/multimodal';
import StatusIcon from './StatusIcon';
import { isServiceScene, servicePhoto } from '../lib/service-photos';
export function Icon({name,size=20}:{name:string;size?:number}){return <img src={`/assets/${name}.svg`} width={size} height={size} alt="" aria-hidden="true" className="icon"/>;}
export function Button({children,variant='primary',className='',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'primary'|'outline'|'quiet'}){return <button {...props} className={`btn btn-${variant} ${className}`}>{children}</button>;}
export function ErrorBox({message,retry}:{message:string;retry?:()=>void}){const {tx}=useI18n();const {t}=useI18n(); const errorKey=Object.entries(es.common).find(([key,value])=>["network","invalid","operation"].includes(key)&&value===message)?.[0];return <div className="notice error" role="alert"><StatusIcon status="error"/><span><strong>{t('common.errorTitle')}</strong><br/>{errorKey?t(`common.${errorKey}`):tx(message)}</span>{retry&&<Button variant="outline" onClick={retry}>{t('common.retry')}</Button>}</div>;}
export function PartialStateBanner({onRefresh,loading=false}:{onRefresh:()=>void;loading?:boolean}){
 const {tx}=useI18n();
 return <div className="notice warning partial-banner" role="status" aria-live="polite">
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="status-icon"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>
  <span>{tx('Información parcialmente actualizada. Mostramos los datos guardados.')}</span>
  <Button type="button" variant="outline" disabled={loading} onClick={onRefresh}>{tx('Actualizar')}</Button>
 </div>;
}
export function Empty({title,children,href,label,action,icon}:{title:string;children:ReactNode;href?:string;label?:string;action?:ReactNode;icon?:ReactNode}){return <div className={`empty card${icon?' has-icon':''}`}>{icon&&<span className="empty-symbol" aria-hidden="true">{icon}</span>}<div className="empty-body"><h3>{title}</h3><p>{children}</p>{action}{href&&<a className="btn btn-primary" href={href}>{label}</a>}</div></div>;}
export function Skeleton({count=3,variant='cards'}:{count?:number;variant?:'cards'|'requests'|'table'|'agenda'|'activity'}){
 const {t}=useI18n();
 const label=t('common.loading');
 if(variant==='activity'){
  return <aside className="home-activity skeleton-activity" role="status" aria-busy="true" aria-label={label}>
   <span className="sr-only">{label}</span>
   <span className="skeleton short"/>
   <span className="skeleton"/>
   <span className="skeleton short"/>
   <span className="skeleton skeleton-btn"/>
  </aside>;
 }
 if(variant==='requests'){
  return <div className="request-list" role="status" aria-busy="true" aria-label={label}>
   <span className="sr-only">{label}</span>
   {Array.from({length:count},(_,i)=><div className="card skeleton-row" key={i}>
    <span className="skeleton skeleton-circle"/>
    <div className="skeleton-row-body"><span className="skeleton short"/><span className="skeleton"/><span className="skeleton short"/></div>
    <span className="skeleton skeleton-btn"/>
   </div>)}
  </div>;
 }
 if(variant==='table'){
  return <div className="card skeleton-table" role="status" aria-busy="true" aria-label={label}>
   <span className="sr-only">{label}</span>
   <div className="skeleton-table-head"><span className="skeleton"/><span className="skeleton"/><span className="skeleton"/><span className="skeleton"/></div>
   {Array.from({length:count},(_,i)=><div className="skeleton-table-row" key={i}><span className="skeleton"/><span className="skeleton"/><span className="skeleton short"/><span className="skeleton short"/></div>)}
  </div>;
 }
 if(variant==='agenda'){
  return <div className="skeleton-agenda" role="status" aria-busy="true" aria-label={label}>
   <span className="sr-only">{label}</span>
   <div className="card skeleton-featured"><span className="skeleton short"/><span className="skeleton"/><span className="skeleton short"/></div>
   <div className="agenda-list">{Array.from({length:count},(_,i)=><div className="card skeleton-card" key={i}><span className="skeleton short"/><span className="skeleton"/><span className="skeleton short"/></div>)}</div>
  </div>;
 }
 return <div className="grid-3" role="status" aria-busy="true" aria-label={label}>
  <span className="sr-only">{label}</span>
  {Array.from({length:count},(_,i)=><div className="card skeleton-card" key={i}><span className="skeleton skeleton-circle"/><span className="skeleton"/><span className="skeleton short"/><span className="skeleton skeleton-btn"/></div>)}
 </div>;
}
export function ServiceCard({category,selected=false}:{category:Category;selected?:boolean}){const {categoryName,categoryDescription}=useI18n();return <a className="service-card card" aria-current={selected?'page':undefined} href={`/servicios?categoria=${encodeURIComponent(category.slug)}`}><span className={`service-icon ${category.slug}`}><Icon name={category.slug} size={24}/></span><span className="service-content"><strong>{categoryName(category)}</strong><small>{categoryDescription(category)}</small></span><Icon name="chevron"/></a>;}
export function ServicePhotoCard({category,selected=false}:{category:Category;selected?:boolean}){
 const {categoryName,categoryDescription}=useI18n();
 const {slug}=category;
 if(!isServiceScene(slug))return <ServiceCard category={category} selected={selected}/>;
 return <a className="service-photo-card card" href={`/servicios?categoria=${encodeURIComponent(slug)}`} aria-current={selected?'page':undefined}>
  <img src={servicePhoto(slug,320)} width="320" height="200" alt="" loading="lazy" decoding="async"/>
  <span className="service-content"><strong>{categoryName(category)} <span aria-hidden="true">→</span></strong><small>{categoryDescription(category)}</small></span>
 </a>;
}
const recognitionLabels: Record<Exclude<RecognitionLevel, null>, string> = {
 verified: 'Verificado',
 featured: 'Destacado',
 expert: 'Experto',
};
const recognitionDescriptions: Record<Exclude<RecognitionLevel, null>, string> = {
 verified: 'Documentos validados por HogarPro.',
 featured: 'Documentos validados, 4.5+ estrellas y al menos 5 reseñas.',
 expert: 'Documentos validados, 4.8+ estrellas y al menos 15 reseñas.',
};

export function RecognitionBadge({level,showHint=false}:{level?:RecognitionLevel;showHint?:boolean}){
 const {tx}=useI18n();
 if(!level||!(level in recognitionLabels))return null;
 const label=tx(recognitionLabels[level]);
 const description=tx(recognitionDescriptions[level]);
 const badge=<span className={`recognition-badge is-${level}`} title={description} data-tooltip={description} tabIndex={0} aria-label={`${tx('Nivel de reconocimiento')}: ${label}. ${description}`}>
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
   {level==='verified'?<><path d="M12 2 4 6v6c0 5 3.4 9.6 8 11 4.6-1.4 8-6 8-11V6l-8-4Z"/><path d="m9 12 2 2 4-4"/></>
    :level==='featured'?<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/>
    :<><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></>}
  </svg>
  <span>{label}</span>
 </span>;
 if(!showHint)return badge;
 return <span className="recognition-badge-wrap">{badge}<small className="recognition-legend">{description}</small></span>;
}

export function Breadcrumbs({items}:{items:{label:string;href?:string}[]}){
 const {tx}=useI18n();
 return <nav aria-label={tx('Ruta de navegación')} className="breadcrumbs">
  <ol>
   {items.map((item,index)=>{
    const current=index===items.length-1||!item.href;
    return <li key={`${item.label}-${index}`}>{current?<span aria-current={index===items.length-1?'page':undefined}>{item.label}</span>:<a href={item.href}>{item.label}</a>}</li>;
   })}
  </ol>
 </nav>;
}

export function RatingStars({rating,numericText,className=''}:{rating:number;numericText?:string;className?:string}){
 const {tx}=useI18n();
 const clamped=Math.max(0,Math.min(5,Math.round(Number(rating)||0)));
 const label=tx('{0} de 5 estrellas',{0:Number(rating).toFixed(Number.isInteger(Number(rating))?0:1)});
 return <span className={`review-stars ${className}`.trim()} aria-label={label}><span aria-hidden="true">{'★'.repeat(clamped)}{'☆'.repeat(5-clamped)}</span>{numericText&&<span className="rating-numeric">{numericText}</span>}</span>;
}

export function ProfessionalCard({professional:p,category}:{professional:Professional;category?:string}){const {t,tx,language,categoryName}=useI18n();const selected=p.categories.find(c=>c.slug===category)??p.categories[0];const formattedRating=new Intl.NumberFormat(language==='es'?'es-PE':'en-PE',{minimumFractionDigits:1}).format(Number(p.rating));return <article className="professional-card card"><div className="professional-header"><Avatar name={p.name} src={p.has_photo?`/api/professionals/${p.id}/photo`:undefined}/><div><div className="pro-title-badges"><h3>{p.name}</h3><RecognitionBadge level={p.recognition_level}/></div><p className="specialty">{selected?categoryName(selected):t('common.services')}</p></div></div><div className="professional-key-facts"><p className="rating">{p.review_count>0?<><RatingStars rating={Number(p.rating)} numericText={formattedRating}/> <span className="rating-reviews">({t('common.reviews',{count:p.review_count})})</span></>:tx('Aún no tiene reseñas')}</p><div className="professional-location-row"><span className="professional-zone"><span className="place-icon" aria-hidden="true"/>{p.district}</span><span className={p.available?'availability-pill available':'availability-pill'}>{t(p.available?'common.available':'common.unavailable')}</span></div></div><div className="professional-secondary-meta"><span>{p.experience_years} {t('common.experienceYears')}</span><span>{tx('Cotización sin costo antes de contratar')}</span></div><a className="btn btn-primary" href={`/profesional?id=${p.id}${category ? '&categoria=' + encodeURIComponent(category) : ''}`}>{t('common.profile')}</a></article>;}
export type BadgeTone = 'success'|'warning'|'info'|'danger'|'neutral';
const requestStatusTone: Record<RequestStatus,BadgeTone> = {
 pending:'warning',quoted:'warning',awaiting_confirmation:'warning',
 en_route:'info',arrived:'info',in_progress:'info',
 accepted:'success',contracted:'success',completed:'success',
 rejected:'danger',cancelled:'danger'
};
export function StatusBadge({tone,icon,label,className=''}:{tone:BadgeTone;icon:RequestStatus|FeedbackState|'info';label:string;className?:string}){
 const {tx}=useI18n();
 return <span className={`badge tone-${tone} ${className}`.trim()}><StatusIcon status={icon}/><span>{tx(label)}</span></span>;
}
export function Badge({status,label}:{status:RequestStatus;label?:string}){const {tx}=useI18n();return <span className={`badge ${status} tone-${requestStatusTone[status]}`}><StatusIcon status={status}/><span>{tx(label ?? statuses[status])}</span></span>;}
export function Avatar({name,src}:{name:string;src?:string}){
 const [failed,setFailed]=useState<string>();
 return <span className="avatar" aria-hidden="true">{src&&src!==failed?<img src={src} alt="" loading="lazy" decoding="async" onError={()=>setFailed(src)}/>:initials(name)}</span>;
}
export function FieldError({message,id}:{message?:string;id?:string}){const {language}=useI18n();return message?<small className="field-error" id={id}>{validationText(message,language)}</small>:null;}

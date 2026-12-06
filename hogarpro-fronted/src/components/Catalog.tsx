import { useI18n } from '../i18n/I18n';
import { serviceSearchQuery } from '../i18n/messages';
import { useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react';
import { type Category, type Professional, type User, type Review, ApiError } from '../lib/api';
import { useQuery, useResource } from '../lib/hooks';
import { Avatar, Badge, Breadcrumbs, Button, Empty, ErrorBox, Icon, PartialStateBanner, ProfessionalCard, RatingStars, RecognitionBadge, Skeleton } from './UI';
import RegionalInfo from './RegionalInfo';

export { Home } from './Home';

type CatalogFilters = {district:string;available:string;min_rating:string;sort:string};
type CatalogSearch = CatalogFilters & {q:string;category:string;page:number};
const defaultFilters:CatalogFilters = {district:'',available:'',min_rating:'',sort:'name'};
const defaultSearch:CatalogSearch = {...defaultFilters,q:'',category:'',page:1};
const catalogPageSize = 12;

function CatalogResults({search,selected,filtered,reset,onPageChange}:{search:CatalogSearch;selected?:Category;filtered:boolean;reset:()=>void;onPageChange:(nextPage:number)=>void}){
 const {t,tx,categoryName}=useI18n();
 const searchParams=new URLSearchParams({
  district:search.district,available:search.available,min_rating:search.min_rating,sort:search.sort,
  category:search.category,q:serviceSearchQuery(search.q),page:String(search.page),limit:String(catalogPageSize)
 });
 const pros=useResource<{professionals:Professional[];page?:number;limit?:number;total?:number;hasNext?:boolean}>('/professionals?'+searchParams);
 const professionals=pros.data?.professionals??[];
 const total=pros.data?.total??professionals.length;
 const hasNext=Boolean(pros.data?.hasNext);
 const totalPages=Math.max(1,Math.ceil(total/catalogPageSize));
 const title=search.category==='limpieza'?t('catalog.cleaningProfessionals'):selected?t('catalog.categoryProfessionals',{category:categoryName(selected)}):t('catalog.professionals');
 return <section className="catalog-result-section" aria-labelledby="catalog-result-heading">
  <div className="catalog-results">
   <div className="catalog-result-title">
    <h2 id="catalog-result-heading" tabIndex={-1}>{title}</h2>
    {!pros.loading&&!pros.error&&<p className="result-count" role="status">{t(total===1?'catalog.oneMatch':'catalog.matches',{count:total})}</p>}
   </div>
   {filtered&&<Button type="button" variant="quiet" onClick={reset}>{tx('Quitar filtros')}</Button>}
  </div>
  {pros.partial&&<PartialStateBanner loading={pros.loading} onRefresh={pros.retry}/>}
  {pros.loading?<Skeleton variant="cards" count={6}/>:pros.error?<ErrorBox message={pros.error.message} retry={pros.retry}/>:professionals.length?<>
   <div className="grid-3 catalog-professionals">{professionals.map(professional=><ProfessionalCard professional={professional} category={search.category} key={professional.id}/>)}</div>
   {(search.page>1||hasNext)&&<nav className="pagination" aria-label={tx('Paginación')}>
    <Button type="button" variant="outline" disabled={search.page<=1} onClick={()=>onPageChange(search.page-1)}>{tx('Anterior')}</Button>
    <span className="pagination-status">{tx('Página {0} de {1}',{0:search.page,1:totalPages})}</span>
    <Button type="button" variant="outline" disabled={!hasNext} onClick={()=>onPageChange(search.page+1)}>{tx('Siguiente')}</Button>
   </nav>}
  </>:
   <Empty title={tx('No encontramos coincidencias')} action={<Button type="button" variant="outline" onClick={reset}>{tx('Ver todos los servicios')}</Button>}>{tx('Prueba con otro nombre o con una categoría diferente.')}</Empty>}
 </section>;
}

export function Catalog({children}:{children?:ReactNode}){
 const {t,tx,categoryName}=useI18n();
 const filtersPanel=useRef<HTMLDetailsElement>(null);
 const form=useRef<HTMLFormElement>(null);
 const categorySelect=useRef<HTMLSelectElement>(null);
 const query=useQuery();
 const [draft,setDraft]=useState(defaultSearch);
 const [search,setSearch]=useState<CatalogSearch|null>(null);
 const cats=useResource<{categories:Category[]}>('/categories');
 function syncUrl(next:CatalogSearch){
  const params=new URLSearchParams({q:next.q,categoria:next.category,district:next.district,available:next.available,min_rating:next.min_rating,sort:next.sort==='name'?'':next.sort,page:next.page>1?String(next.page):''});
  for(const [key,value] of Object.entries(Object.fromEntries(params))){if(!value)params.delete(key);}
  window.history.replaceState(null,'','/servicios'+(params.size?'?'+params:''));
 }
 useEffect(()=>{
  if(!query)return;
  const sort=query.get('sort')||'name';
  const rawPage=Number(query.get('page')||1);
  const page=Number.isInteger(rawPage)&&rawPage>=1&&rawPage<=10000?rawPage:1;
  const initial={
   q:query.get('q')||'',category:query.get('categoria')||'',district:query.get('district')||'',
   available:query.get('available')||'',min_rating:query.get('min_rating')||'',
   sort:['name','rating','experience'].includes(sort)?sort:'name',page
  };
  setDraft(initial);
  setSearch(initial);
 },[query]);

 function update<K extends keyof CatalogSearch>(key:K,value:CatalogSearch[K]){
  setDraft(current=>({...current,[key]:value}));
 }
 function currentQuery(){
  const input=form.current?.querySelector<HTMLInputElement>('[data-voice-search] input');
  return String(input?.value??draft.q).trim();
 }
 function applySearch(next:CatalogSearch){
  setDraft(next);
  setSearch(next);
  syncUrl(next);
 }
 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const q=String(new FormData(event.currentTarget).get('q')??draft.q).trim();
  applySearch({...draft,q,page:1});
  if(filtersPanel.current?.open){
   filtersPanel.current.open=false;
   filtersPanel.current.querySelector('summary')?.focus();
  }
 }
 function changePage(nextPage:number){
  if(!search)return;
  const next={...search,page:Math.max(1,nextPage)};
  setDraft(next);
  setSearch(next);
  syncUrl(next);
  requestAnimationFrame(()=>{
   const heading=document.getElementById('catalog-result-heading');
   heading?.focus();
   heading?.scrollIntoView({behavior:'smooth',block:'start'});
  });
 }
 function reset(){
  const input=form.current?.querySelector<HTMLInputElement>('[data-voice-search] input');
  if(input)input.value='';
  setDraft(defaultSearch);
  setSearch(defaultSearch);
  if(filtersPanel.current)filtersPanel.current.open=false;
  window.history.replaceState(null,'','/servicios');
  categorySelect.current?.focus();
 }

 const categories=cats.data?.categories??[];
 const selected=categories.find(category=>category.slug===search?.category);
 const appliedCount=[search?.district,search?.available,search?.min_rating,search?.sort&&search.sort!=='name'].filter(Boolean).length;
 const filtered=Boolean(search&&(search.q||search.category||appliedCount));
 const quickBar=<div className="catalog-quick-bar">
  {categories.length>0&&<div className="catalog-category-chips" role="group" aria-label={t('catalog.categories')}>
   <button type="button" className={'chip '+(!search?.category?'active':'')} aria-pressed={!search?.category} onClick={()=>applySearch({...draft,q:currentQuery(),category:'',page:1})}>{tx('Todos')}</button>
   {categories.map(category=><button type="button" key={category.id} className={'chip '+(search?.category===category.slug?'active':'')} aria-pressed={search?.category===category.slug} onClick={()=>applySearch({...draft,q:currentQuery(),category:category.slug,page:1})}>{categoryName(category)}</button>)}
  </div>}
  <div className="catalog-quick-filters" role="group" aria-label={tx('Filtros rápidos')}>
   <button type="button" className={'chip '+(search?.available==='true'?'active':'')} aria-pressed={search?.available==='true'} onClick={()=>applySearch({...draft,q:currentQuery(),available:search?.available==='true'?'':'true',page:1})}>{tx('Solo disponibles')}</button>
   <button type="button" className={'chip '+(search?.min_rating==='4'?'active':'')} aria-pressed={search?.min_rating==='4'} onClick={()=>applySearch({...draft,q:currentQuery(),min_rating:search?.min_rating==='4'?'':'4',page:1})}>{tx('4+ estrellas')}</button>
   <button type="button" className={'chip '+(search?.sort==='rating'?'active':'')} aria-pressed={search?.sort==='rating'} onClick={()=>applySearch({...draft,q:currentQuery(),sort:search?.sort==='rating'?'name':'rating',page:1})}>{tx('Mejor calificación')}</button>
   <button type="button" className={'chip '+(search?.sort==='experience'?'active':'')} aria-pressed={search?.sort==='experience'} onClick={()=>applySearch({...draft,q:currentQuery(),sort:search?.sort==='experience'?'name':'experience',page:1})}>{tx('Mayor experiencia')}</button>
  </div>
 </div>;
 return <div className="catalog-page">
  <div className="page-head catalog-heading"><h1>{tx('La ayuda que tu hogar necesita')}</h1><p>{tx('Explora servicios, conoce la experiencia de cada profesional y elige con información clara.')}</p></div>
  <form className="toolbar card catalog-search" ref={form} onSubmit={submit}>
   <label className="field">{tx('Categoría')}<select ref={categorySelect} name="category" value={draft.category} onChange={e=>applySearch({...draft,q:currentQuery(),category:e.target.value,page:1})}>
    <option value="">{tx('Todos los servicios')}</option>
    {draft.category&&!categories.some(category=>category.slug===draft.category)&&<option value={draft.category}>{draft.category}</option>}
    {categories.map(category=><option value={category.slug} key={category.id}>{categoryName(category)}</option>)}
   </select></label>
   <div className="search-form catalog-search-main">
    <div className="catalog-query">{children||<input name="q" aria-label={tx('Buscar profesional o servicio')} maxLength={100} value={draft.q} onChange={e=>update('q',e.target.value)}/>}</div>
    <Button type="submit">{tx('Buscar')}</Button>
   </div>
   <details className="catalog-filter-panel" ref={filtersPanel}><summary>{tx('Filtros')}{appliedCount>0&&` (${appliedCount})`}</summary>
    <div className="catalog-filters">
     <label className="field">{tx('Zona de atención')}<input maxLength={100} placeholder={tx('Distrito o ciudad')} value={draft.district} onChange={e=>update('district',e.target.value)}/></label>
     <label className="field">{tx('Disponibilidad')}<select value={draft.available} onChange={e=>applySearch({...draft,q:currentQuery(),available:e.target.value,page:1})}><option value="">{tx('Todos')}</option><option value="true">{tx('Recibe nuevas solicitudes')}</option></select></label>
     <label className="field">{tx('Calificación mínima')}<select value={draft.min_rating} onChange={e=>applySearch({...draft,q:currentQuery(),min_rating:e.target.value,page:1})}><option value="">{tx('Todas las calificaciones')}</option>{[3,4,4.5].map(n=><option key={n} value={n}>{n}+</option>)}</select></label>
     <label className="field">{tx('Ordenar por')}<select value={draft.sort} onChange={e=>applySearch({...draft,q:currentQuery(),sort:e.target.value,page:1})}><option value="name">{tx('Nombre')}</option><option value="rating">{tx('Mejor calificación')}</option><option value="experience">{tx('Mayor experiencia')}</option></select></label>
     <Button type="button" variant="quiet" onClick={reset}>{tx('Limpiar búsqueda')}</Button>
    </div>
   </details>
  </form>
  {cats.error&&<ErrorBox message={tx('No pudimos cargar las categorías. Puedes seguir buscando por nombre o servicio.')} retry={cats.retry}/>}
  <div className="catalog-sections">
   {quickBar}
   {search?<CatalogResults key={JSON.stringify(search)} search={search} selected={selected} filtered={filtered} reset={reset} onPageChange={changePage}/>:<Skeleton/>}
  </div>
 </div>;
}
export function ProfessionalProfile({ user }: { user: User | null }) {
 const { t, tx, categoryName, language } = useI18n();
 const query = useQuery();
 const id = query?.get('id');
 const endpoint = id ? '/professionals/' + encodeURIComponent(id) : null;
 const reviews = useResource<{ reviews: Review[] }>(endpoint ? endpoint + '/reviews' : null);
 const resource = useResource<{ professional: Professional }>(endpoint);
 if (!query || resource.loading) return <Skeleton/>;
 if (!id) return <Empty title={tx('Elige un profesional')} href="/servicios" label={tx('Explorar servicios')}>{tx('Abre un perfil desde el catálogo para conocer sus detalles.')}</Empty>;
 if (resource.error) return resource.error instanceof ApiError && resource.error.status === 404
  ? <Empty title={resource.error.message} href="/servicios" label={tx('Volver a servicios')}>{tx('Explora otros profesionales para tu servicio.')}</Empty>
  : <ErrorBox message={resource.error.message} retry={resource.retry}/>;
 const professional = resource.data?.professional;
 if (!professional) return null;
 const { categories, name, bio, available, district, experience_years, review_count, rating } = professional;
 const selected = categories.find(category => category.slug === query.get('categoria')) ?? (categories.length === 1 ? categories[0] : undefined);
 const catalogUrl = selected ? '/servicios?categoria=' + encodeURIComponent(selected.slug) : '/servicios';
 const requestParams = new URLSearchParams({ profesional: String(professional.id) });
 if (selected) requestParams.set('categoria', selected.slug);
 const ratingLabel = new Intl.NumberFormat(language === 'en' ? 'en-PE' : 'es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(rating);

 return <div className="professional-profile-page">
  <Breadcrumbs items={[{ label: t('nav.home'), href: '/' }, { label: t('nav.services'), href: '/servicios' }, ...(selected ? [{ label: categoryName(selected), href: catalogUrl }] : []), { label: name }]} />
  <header className="card professional-profile-header">
   <div className="professional-profile-identity">
    <Avatar name={name} src={professional.has_photo?`/api/professionals/${professional.id}/photo`:undefined}/>
    <div>
     <div className="pro-title-badges"><h1>{name}</h1><RecognitionBadge level={professional.recognition_level} showHint /></div>
     <p className="professional-specialties">{categories.map(category => categoryName(category)).join(' · ')}</p>
     <p className="professional-district"><span className="place-icon" aria-hidden="true"/>{district}</p>
    </div>
   </div>
   <div className="professional-profile-action">
    <span className={'badge '+(available?'accepted':'cancelled')}>{tx(available?'Recibe nuevas solicitudes':'Solicitudes pausadas')}</span>
    {user?.role === 'professional' ? <a className="btn btn-outline" href="/panel-profesional">{tx('Ir a mi panel profesional')}</a>
      : available ? <a className="btn btn-primary" href={'/solicitar?' + requestParams}>{tx('Solicitar servicio')}</a>
      : <a className="btn btn-outline" href={catalogUrl}>{tx('Ver otros profesionales')}</a>}
   </div>
  </header>
  <p className="notice info professional-contact-note">{tx('Por privacidad, el chat directo y el teléfono del profesional se habilitan al enviar o confirmar tu solicitud. La cotización no tiene costo.')}</p>
  <section className="card professional-profile-about">
   <div>
    <h2>{tx('Sobre mi trabajo')}</h2>
    <p className="bio preserve-lines">{bio}</p>
    <h3>{tx('Servicios que ofrece')}</h3>
    <div className="filter-chips">{categories.map(category => <a href={'/servicios?categoria=' + encodeURIComponent(category.slug)} className="chip" key={category.id}>{categoryName(category)}</a>)}</div>
   </div>
   <dl className="professional-profile-stats">
    <div><dt>{tx('Experiencia')}</dt><dd>{experience_years} {tx('años')}</dd></div>
    <div><dt>{tx('Calificación')}</dt><dd>{review_count ? <RatingStars rating={Number(rating)} numericText={ratingLabel + ' / 5'}/> : tx('Nuevo')}</dd>{review_count > 0 && <dd className="professional-review-count">{tx('{0} reseñas', { 0: review_count })}</dd>}</div>
   </dl>
  </section>
  <section className="card professional-profile-reviews">
   <h2>{tx('Reseñas de servicios finalizados')}</h2>
   {reviews.loading ? <p role="status">{tx('Consultando reseñas…')}</p>
    : reviews.error ? <ErrorBox message={reviews.error.message} retry={reviews.retry}/>
    : reviews.data?.reviews?.length ? <div className="reviews-list">{reviews.data.reviews.map(review => <article className="review-item" key={review.id}><div className="review-item-head"><strong>{review.client_name}</strong><RatingStars rating={review.rating} numericText={`${review.rating}/5`}/></div><p className="preserve-lines">{review.comment}</p></article>)}</div>
    : <p>{tx('Aún no tiene reseñas')}</p>}
  </section>
 </div>;
}
export function HowItWorks(){const {tx}=useI18n();return <><div className="page-head"><p className="eyebrow">{tx("ASÍ FUNCIONA HOGARPRO")}</p><h1>{tx("Tu servicio, paso a paso")}</h1><p>{tx("Un recorrido sencillo para conectar lo que necesita tu hogar con la persona que puede ayudarte.")}</p></div><div className="grid-3">{[['01',tx("Encuentra tu profesional"),tx("Explora las categorías y conoce la experiencia, los servicios y la zona de atención de cada profesional.")],['02',tx("Cuéntanos qué necesitas"),tx("Describe el problema, añade imágenes si lo deseas y confirma dónde y cuándo necesitas la atención.")],['03',tx("Sigue tu solicitud"),tx("El profesional responde desde su cuenta. Consulta la aceptación, el rechazo o la finalización en Mis solicitudes.")]].map(([n,t,d])=><article className="card how-card" key={n}><div className="number">{n}</div><h2>{t}</h2><p>{d}</p></article>)}</div><div style={{marginTop:36}}><a className="btn btn-primary" href="/servicios">{tx("Explorar servicios")}</a></div><RegionalInfo/></>;}

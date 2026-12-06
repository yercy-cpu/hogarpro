import { DestinationPicker, type MapPoint } from './ServiceTracking';
import { nextStep } from '../lib/requestPresentation';
import { BookingTime } from './ServiceWorkflow';
import { useI18n } from '../i18n/I18n';
import { formatAppointment, formatTime } from '../i18n/format';
import { playActionSound } from '../lib/actionSound';
import { emitFeedback } from '../lib/multimodal';
import { clearDraft, enqueueRequest, getQueuedRequests, loadDraft, saveDraft, type QueuedRequest } from '../lib/offlineStore';
import { triggerOfflineSync } from '../lib/pwa';
import { useEffect, useState, useRef, type ReactNode, type FormEvent, type ChangeEvent } from 'react';
import { api, ApiError, appointment, dateTime, statuses, type Category, type Professional, type ProfileExtras, type ServiceRequest, type RequestStatus, type User } from '../lib/api';
import { useQuery, useResource } from '../lib/hooks';
import { isServiceScene, servicePhoto } from '../lib/service-photos';
import { Avatar, Badge, Breadcrumbs, Button, Empty, ErrorBox, FieldError, Icon, PartialStateBanner, RecognitionBadge, Skeleton } from './UI';

interface Attachment { name:string; data:string }
const defaultDescriptionGuide = {
 placeholder:'Ej. Describe brevemente qué necesitas reparar, instalar o revisar y en qué parte del hogar.',
 hint:'Incluye detalles útiles (qué ocurre, desde cuándo y qué ambiente o equipo necesita atención) para recibir una cotización precisa.'
};
const descriptionGuides: Record<string,{placeholder:string;hint:string}> = {
 gasfiteria:{
  placeholder:'Ej. El lavadero pierde agua por la unión inferior. Necesito revisar y reparar la fuga.',
  hint:'Indica qué artefacto falla (caño, inodoro, ducha, tubería), si hay fuga activa y si necesitas repuestos.'
 },
 electricidad:{
  placeholder:'Ej. El tomacorriente de la cocina chispea y salta la llave térmica al conectar la licuadora.',
  hint:'Indica qué ambiente afecta, si la llave térmica baja y cuántos puntos eléctricos requieren revisión.'
 },
 limpieza:{
  placeholder:'Ej. Limpieza profunda de departamento de 2 dormitorios, cocina y 1 baño.',
  hint:'Indica el tipo de espacio, cantidad de ambientes y si cuentas con insumos de limpieza.'
 },
 carpinteria:{
  placeholder:'Ej. La puerta del dormitorio no cierra bien y una bisagra está suelta.',
  hint:'Indica el mueble o puerta, el material si lo conoces y medidas aproximadas del ajuste o reparación.'
 },
 electrodomesticos:{
  placeholder:'Ej. Lavadora LG de 12 kg no centrifuga y muestra código de error al terminar el lavado.',
  hint:'Indica el equipo, marca, modelo aproximado y qué falla o ruido presenta.'
 },
 'soporte-tecnico':{
  placeholder:'Ej. Laptop Windows 11 está muy lenta y se desconecta del Wi-Fi cada pocos minutos.',
  hint:'Indica el equipo (PC, laptop, impresora o red), sistema operativo y desde cuándo ocurre el fallo.'
 }
};
export function RequestWizard({user,children}:{user:User;children?:ReactNode}){const {t,tx,categoryName}=useI18n();
 const profile=useResource<ProfileExtras>(user.role==='client'?'/me/profile-extras':null);
 const {language}=useI18n();
 const sending=useRef(false);
 const submission=useRef<{payload:string;key:string}>(undefined);
 const addressInput=useRef<HTMLInputElement>(null);
 const query=useQuery(),cats=useResource<{categories:Category[]}>('/categories'),pros=useResource<{professionals:Professional[]}>('/professionals?limit=100');
 interface WizardDraft {
  step: number;
  v: {
   category_id: string;
   professional_id: string;
   description: string;
   address: string;
   district: string;
   reference: string;
   preferred_when: string;
   preferred_date: string;
   preferred_time: string;
  };
  destination: MapPoint | null;
 }
 const defaultWizardValues = {category_id:'',professional_id:'',description:'',address:'',district:user.district||'Tamburco, Abancay',reference:'',preferred_when:'soon',preferred_date:'',preferred_time:'15:00'};
 const draftKey = `request-wizard:${user.id}`;
 const [step,setStep]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[fields,setFields]=useState<Record<string,string>>({});
 const [v,setV]=useState(defaultWizardValues);
 const [attachments,setAttachments]=useState<Attachment[]>([]);
 const [destination,setDestination]=useState<MapPoint|null>(null);
 const [mapOpen,setMapOpen]=useState(false);
 const [draftRecovered,setDraftRecovered]=useState(false);
 const [draftSaved,setDraftSaved]=useState(false);
 const [queuedOffline,setQueuedOffline]=useState(false);
 const [changingProfessional,setChangingProfessional]=useState(false);
 const professionalSelect=useRef<HTMLSelectElement>(null);
 const hasInitialized=useRef(false);
 const slots=useResource<{slots:string[]}>(v.professional_id&&v.preferred_date&&v.preferred_when==='scheduled'?'/professionals/'+v.professional_id+'/slots?date='+v.preferred_date:null);
 const entryProfessional=pros.data?.professionals.find(p=>p.id===Number(query?.get('profesional')));
 useEffect(()=>{
  if(!query||!pros.data||!cats.data||hasInitialized.current)return;
  hasInitialized.current=true;
  const fromCatalog=cats.data.categories.find(c=>c.slug===query.get('categoria'));
  const compatible=fromCatalog&&(!entryProfessional||entryProfessional.categories.some(c=>c.id===fromCatalog.id));
  const initialCategory=compatible?fromCatalog:entryProfessional?.categories.length===1?entryProfessional.categories[0]:undefined;
  const initialValues={...defaultWizardValues,professional_id:entryProfessional?String(entryProfessional.id):'',category_id:initialCategory?String(initialCategory.id):''};
  setV(initialValues);
  if(entryProfessional||fromCatalog)return;
  let active=true;
  void loadDraft<WizardDraft>(draftKey).then(saved=>{
   if(!active||!saved?.data?.v)return;
   const d=saved.data;
   const hasContent=Boolean(d.v.category_id||d.v.professional_id||d.v.description.trim()||d.v.address.trim()||d.v.reference.trim()||d.destination);
   if(!hasContent)return;
   setV({...defaultWizardValues,...d.v});
   setStep(Number.isInteger(d.step)&&d.step>=0&&d.step<=2?d.step:0);
   setDestination(d.destination??null);
   setDraftRecovered(true);
  });
  return()=>{active=false;};
 },[query,pros.data,cats.data,entryProfessional,draftKey]);
 useEffect(()=>{
  if(!hasInitialized.current||queuedOffline)return;
  const hasContent=Boolean(v.category_id||v.professional_id||v.description.trim()||v.address.trim()||v.reference.trim()||destination);
  if(!hasContent)return;
  const timer=setTimeout(()=>{
   void saveDraft<WizardDraft>(draftKey,{step,v,destination}).then(()=>setDraftSaved(true));
  },800);
  return()=>clearTimeout(timer);
 },[v,step,destination,draftKey,queuedOffline]);
 async function discardDraft(){
  await clearDraft(draftKey);
  setV(defaultWizardValues);
  setStep(0);
  setDestination(null);
  setDraftRecovered(false);
  setDraftSaved(false);
  setError('');
 }
 useEffect(()=>{
  const errorField=Object.keys(fields).find(key=>fields[key]&&document.getElementById('request-field-'+key));
  if(errorField)document.getElementById('request-field-'+errorField)?.focus();
 },[fields,step]);
 function goTo(next:number){
  setStep(next);setError('');
  requestAnimationFrame(()=>document.getElementById('wizard-title')?.focus());
 }
 const update=(key:keyof typeof v,value:string)=>{setV(x=>({...x,[key]:value}));setFields(x=>({...x,[key]:''}));setError('');};
 function reuseAddress(){
  const address=profile.data?.service_address;
  if(!address)return;
  // Setting a controlled value does not fire the native input event that resets validation.
  addressInput.current?.setCustomValidity('');
  update('address',address);
 }
 const chosen=pros.data?.professionals.find(p=>p.id===Number(v.professional_id));const category=cats.data?.categories.find(c=>c.id===Number(v.category_id));
 const matches=v.category_id?pros.data?.professionals.filter(p=>p.categories.some(c=>c.id===Number(v.category_id))):chosen?[chosen]:[];
 const fromProfile=chosen&&chosen.id===entryProfessional?.id;
 const categories=fromProfile?cats.data?.categories.filter(c=>chosen.categories.some(item=>item.id===c.id)):cats.data?.categories;
 const descriptionGuide=(category?.slug&&descriptionGuides[category.slug])||defaultDescriptionGuide;
 const fieldProps=(name:string)=>({id:'request-field-'+name,'aria-invalid':Boolean(fields[name]),'aria-describedby':fields[name]?'request-error-'+name:undefined});
 const timeOption=(time:string)=><button type="button" className={'chip '+(v.preferred_time===time?'active':'')} aria-pressed={v.preferred_time===time} key={time} onClick={()=>update('preferred_time',time)}>{time}</button>;
 const fieldIssue=(name:string)=><FieldError id={'request-error-'+name} message={fields[name]}/>;
 function validateWizardStep(currentStep:number):Record<string,string>{
  const next:Record<string,string>={};
  if(currentStep===0){
   if(!v.category_id)next.category_id=tx('Selecciona un servicio.');
   if(!v.professional_id)next.professional_id=tx('Selecciona un profesional para continuar.');
   else if(!chosen||!chosen.available)next.professional_id=tx('Elige un profesional que reciba nuevas solicitudes.');
   if(v.description.trim().length<10)next.description=v.description.trim()?tx('Describe el problema con al menos 10 caracteres.'):tx('Completa este campo.');
  }else if(currentStep===1){
   if(v.address.trim().length<5)next.address=v.address.trim()?tx('Ingresa al menos 5 caracteres.'):tx('Completa este campo.');
   if(v.district.trim().length<3)next.district=v.district.trim()?tx('Ingresa al menos 3 caracteres.'):tx('Completa este campo.');
   if(v.preferred_when==='scheduled'){
    const todayLima=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Lima'});
    if(!v.preferred_date)next.preferred_date=tx('Selecciona una fecha.');
    else if(v.preferred_date<todayLima)next.preferred_date=tx('Elige una fecha futura válida.');
    if(!v.preferred_time)next.preferred_time=tx('Selecciona un horario.');
   }
  }
  return next;
 }
 async function files(e:ChangeEvent<HTMLInputElement>){const selected=Array.from(e.target.files||[]);if(attachments.length+selected.length>3){playActionSound('error');setError(tx("Puedes adjuntar hasta 3 imágenes."));e.target.value='';return;}if(selected.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>2*1024*1024)){playActionSound('error');setError(tx("Selecciona imágenes JPG, PNG o WebP de hasta 2 MB cada una."));e.target.value='';return;}setBusy(true);setError('');playActionSound('progress');try{const items=await Promise.all(selected.map(f=>new Promise<Attachment>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:f.name.slice(0,100),data:String(reader.result)});reader.onerror=()=>reject(new Error(tx("No se pudo leer una imagen.")));reader.readAsDataURL(f);})));setAttachments(a=>[...a,...items]);playActionSound(true);}catch(e){playActionSound('error');setError((e as Error).message);}finally{setBusy(false);e.target.value='';}}
 async function submit(e:FormEvent){e.preventDefault();if(sending.current||busy)return;const form=e.currentTarget as HTMLFormElement;setError('');if(step<2){const nextFields=validateWizardStep(step);if(Object.keys(nextFields).length){playActionSound('error');setFields(nextFields);return;}goTo(step+1);return;}sending.current=true;setBusy(true);const signal=(state:string)=>form.querySelector('hp-confirmation')?.dispatchEvent(new CustomEvent('confirmation-state',{detail:state}));signal('processing');const body={...v,category_id:Number(v.category_id),professional_id:Number(v.professional_id),preferred_date:v.preferred_when==='scheduled'?v.preferred_date:null,preferred_time:v.preferred_when==='scheduled'?v.preferred_time:null,destination,attachments};const payload=JSON.stringify(body);if(submission.current?.payload!==payload)submission.current={payload,key:crypto.randomUUID()};const requestBody={...body,submission_key:submission.current.key};const saveOffline=async()=>{await enqueueRequest({id:submission.current!.key,path:'/requests',method:'POST',body:requestBody,userId:user.id,createdAt:Date.now()});await clearDraft(draftKey);setDraftRecovered(false);setDraftSaved(false);signal('success');emitFeedback('success');sending.current=false;setQueuedOffline(true);};try{if(typeof navigator!=='undefined'&&navigator.onLine===false){await saveOffline();return;}const r=await api<{id:number}>('/requests',{method:'POST',feedback:false,body:requestBody});if(!Number.isSafeInteger(r.id)||r.id<=0)throw new Error(tx("Respuesta de confirmación inválida."));await clearDraft(draftKey);signal('success');await new Promise(resolve=>setTimeout(resolve,1400));window.location.assign(`/solicitud?id=${r.id}&creada=1`);}catch(e){if(e instanceof ApiError&&e.status===0){await saveOffline();return;}sending.current=false;signal('error');setError((e as Error).message);if(e instanceof ApiError){const mapped=Object.fromEntries(Object.entries(e.fields).map(([key,message])=>[key.split('.')[0],message]));setFields(mapped);if(Object.keys(mapped).some(k=>['category_id','professional_id','description','attachments'].includes(k)))setStep(0);else if(Object.keys(mapped).some(k=>['address','district','reference','preferred_date','preferred_time','destination'].includes(k)))setStep(1);}}finally{setBusy(false);}}
 if(user.role!=='client')return <Empty title={tx("Esta acción es para clientes")} href="/panel-profesional" label={tx("Volver a mi panel")}>{tx("Desde tu cuenta profesional puedes responder las solicitudes que recibas.")}</Empty>;
 if(queuedOffline)return <Empty title={tx("Guardamos tu solicitud en cola sin conexión. Se enviará automáticamente cuando vuelva internet.")} href="/mis-solicitudes" label={tx("Ver mis solicitudes")} action={<Button type="button" variant="outline" onClick={()=>{setQueuedOffline(false);void discardDraft();}}>{tx("Crear otra solicitud")}</Button>}>{tx("Tu solicitud se conservará segura en este dispositivo hasta completar el envío.")}</Empty>;
 if(cats.loading||pros.loading||!query)return <Skeleton/>;
 if(cats.error||pros.error)return <ErrorBox message={(cats.error||pros.error)!.message} retry={()=>{cats.retry();pros.retry();}}/>;
 return <><Breadcrumbs items={[{label:t('nav.home'),href:'/'},{label:t('nav.services'),href:'/servicios'},{label:tx('NUEVA SOLICITUD')}]} /><div className="wizard-layout"><aside className="stepper"><p className="eyebrow">{tx("NUEVA SOLICITUD")}</p><h2>{tx("Vamos paso")}<br/>{tx("a paso.")}</h2>{[tx("Servicio y problema"),tx("Domicilio y horario"),tx("Revisa y envía")].map((s,i)=><button className={`step-button ${step===i?'active':''}`} type="button" disabled={i>step||busy} aria-current={step===i?'step':undefined} onClick={()=>goTo(i)} key={s}><span>{i+1}</span>{s}</button>)}<p>{tx("Tu solicitud se enviará al profesional cuando confirmes el último paso.")}</p></aside><section className={`card wizard-card ${step === 2 ? "wizard-review" : ""}`}><form className="form-stack" noValidate onSubmit={submit}><div className="form-title"><p className="eyebrow">{tx("PASO")+' '}{step+1}{' '+tx("DE 3")}</p><h1 id="wizard-title" tabIndex={-1}>{[tx("Cuéntanos qué necesitas"),tx("¿Dónde necesitas la atención?"),tx("Revisa tu solicitud")][step]}</h1><p>{[tx("Describe el problema para que el profesional pueda conocer tu necesidad."),tx("Confirma tu dirección y dinos cuándo necesitas ayuda."),tx("Comprueba los datos antes de enviarlos al profesional.")][step]}</p></div>{draftRecovered&&<div className="notice info" role="status"><span>{tx("Recuperamos tu borrador guardado automáticamente.")}</span><Button type="button" variant="outline" onClick={()=>{void discardDraft();}}>{tx("Descartar borrador")}</Button></div>}{draftSaved&&<p className="draft-status" role="status">{tx("Borrador guardado automáticamente")}</p>}{error&&<ErrorBox message={error}/>}
 {step===0&&<><label className="field">{tx("Categoría")}<select {...fieldProps("category_id")} value={v.category_id} onChange={e=>{const categoryId=e.target.value;update('category_id',categoryId);if(!chosen?.categories.some(c=>String(c.id)===categoryId)){update('professional_id','');setChangingProfessional(false);}}}><option value="">{tx("Selecciona un servicio")}</option>{categories?.map(c=><option value={c.id} key={c.id}>{categoryName(c)}</option>)}</select>{fieldIssue("category_id")}{fromProfile&&!v.category_id&&<small>{tx("Elige un servicio que ofrece este profesional.")}</small>}</label><label className="field">{tx("Profesional")}<select ref={professionalSelect} {...fieldProps("professional_id")} value={v.professional_id} onChange={e=>{update('professional_id',e.target.value);setChangingProfessional(false);}} disabled={!v.category_id}><option value="">{tx("Selecciona a quién enviar tu solicitud")}</option>{matches?.map(p=><option value={p.id} disabled={!p.available} key={p.id}>{p.name}{!p.available?tx(" · Solicitudes pausadas"):''}</option>)}</select>{fieldIssue("professional_id")}</label>{chosen&&<p className="notice info" role="status">{tx("Profesional seleccionado: {0}",{0:chosen.name})}</p>}{changingProfessional&&!chosen&&<p className="section-description" role="status">{tx("Selecciona en la lista al nuevo profesional que reemplazará al anterior.")}</p>}{(fromProfile||chosen)&&<Button type="button" variant="outline" className="btn-sm" onClick={()=>{update("professional_id","");setChangingProfessional(true);requestAnimationFrame(()=>professionalSelect.current?.focus());}}>{tx("Cambiar profesional")}</Button>}<p className="section-description">{tx('Por privacidad, el chat directo y el teléfono del profesional se habilitan al enviar o confirmar tu solicitud.')}</p>{v.category_id&&!matches?.length&&<p role="status">{tx("No hay profesionales para este servicio. Elige otra categoría.")}</p>}<label className="field">{tx("Describe el problema")}<textarea {...fieldProps("description")} aria-describedby={fields.description?'request-description-help request-error-description':'request-description-help'} maxLength={1500} value={v.description} onChange={e=>update('description',e.target.value)} placeholder={tx(descriptionGuide.placeholder)}/><div className="field-meta-row"><small id="request-description-help">{tx(descriptionGuide.hint)}</small><small className="char-counter">{v.description.length}{tx("/1500 caracteres")}</small></div>{fieldIssue("description")}</label><label className="field">{tx("Fotografías del problema")+' '}<small>{tx("Opcional · hasta 3 imágenes de 2 MB cada una")}</small><div className="upload-control"><span>{tx("Seleccionar imágenes")}</span><input className="upload-native" aria-label={tx("Seleccionar imágenes")} {...fieldProps("attachments")} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={files} disabled={busy}/></div>{fieldIssue("attachments")}</label>{attachments.length>0&&<div className="attachment-list">{attachments.map((a,i)=><div className="attachment-item" key={i}><img src={a.data} alt={tx("Vista previa de {0}",{0:a.name})}/><span>{a.name}</span><button type="button" aria-label={tx("Quitar {0}",{0:a.name})} onClick={()=>setAttachments(x=>x.filter((_,j)=>j!==i))}>{tx("Quitar")}</button></div>)}</div>}</>}
 {step===1&&<>{profile.data?.service_address&&<Button type="button" variant="outline" onClick={reuseAddress}>{tx("Usar mi dirección habitual")}</Button>}<label className="field">{tx("Dirección")}<input ref={addressInput} {...fieldProps("address")} maxLength={200} autoComplete="street-address" value={v.address} onChange={e=>update('address',e.target.value)} placeholder={tx("Av. Micaela Bastidas 245")}/>{fieldIssue("address")}</label><label className="field">{tx("Distrito y ciudad")}<input {...fieldProps("district")} maxLength={100} autoComplete="address-level2" value={v.district} onChange={e=>update('district',e.target.value)}/>{fieldIssue("district")}</label><label className="field">{tx("Referencia")+' '}<small>{tx("Opcional")}</small><input {...fieldProps("reference")} maxLength={250} value={v.reference} onChange={e=>update('reference',e.target.value)} placeholder={tx("Casa verde, frente al parque")}/>{fieldIssue("reference")}</label><details className="wizard-map" onToggle={e=>setMapOpen(e.currentTarget.open)}><summary {...fieldProps("destination")}>{tx(destination?"Ubicación marcada":"Marcar ubicación en el mapa (opcional)")}</summary>{mapOpen&&<DestinationPicker point={destination} onChange={setDestination}/>}</details>{fieldIssue("destination")}<fieldset style={{border:0,padding:0,margin:0,display:'grid',gap:12}}><legend style={{fontSize:15,fontWeight:600,marginBottom:12}}>{tx("¿Cuándo necesitas la atención?")}</legend><label className="radio-row"><input type="radio" name="when" checked={v.preferred_when==='soon'} onChange={()=>update('preferred_when','soon')}/>{tx("Atención inmediata")}<small>{tx("El profesional confirmará cuándo puede atenderte.")}</small></label><label className="radio-row"><input type="radio" name="when" checked={v.preferred_when==='scheduled'} onChange={()=>update('preferred_when','scheduled')}/>{tx("Atención programada")}<small>{tx("La hora quedará confirmada al contratar.")}</small></label></fieldset>{v.preferred_when==='scheduled'&&<div className="form-grid"><label className="field">{tx("Fecha")}<input {...fieldProps("preferred_date")} type="date" min={new Date().toLocaleDateString('sv-SE',{timeZone:'America/Lima'})} value={v.preferred_date} onChange={e=>update('preferred_date',e.target.value)}/>{fieldIssue("preferred_date")}</label><label className="field">{tx("Hora propuesta")}<input {...fieldProps("preferred_time")} type="time" value={v.preferred_time} onChange={e=>update('preferred_time',e.target.value)}/>{fieldIssue("preferred_time")}</label></div>}{v.preferred_when==='scheduled'&&slots.data&&<><div className="slot-options">{slots.data.slots.slice(0,6).map(timeOption)}</div>{slots.data.slots.length>6&&<details className="wizard-more-slots" open={slots.data.slots.slice(6).includes(v.preferred_time)||undefined}><summary>{tx("Ver más horarios")}</summary><div className="slot-options">{slots.data.slots.slice(6).map(timeOption)}</div></details>}</>}{v.preferred_when==='scheduled'&&<p className="section-description">{tx("Horarios orientativos de una hora. La cotización confirmará duración y disponibilidad.")}</p>}<div className="notice info">{tx("El profesional revisará tu solicitud y enviará una cotización antes de contratar.")}</div></>}
 {step===2&&<><section className="summary-section"><header><h3>{tx("Servicio y profesional")}</h3><button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={()=>goTo(0)}>{tx("Cambiar servicio o profesional")}</button></header><p>{categoryName(category)} · <strong>{chosen?.name}</strong></p><p className="section-description">{tx("Solo este profesional recibirá tu solicitud. Puedes cambiarlo antes de enviar.")}</p><p className="section-description">{tx('Por privacidad, el chat directo y el teléfono del profesional se habilitan al enviar o confirmar tu solicitud.')}</p></section><section className="summary-section"><h3>{tx("Lo que necesitas")}</h3><p>{v.description}</p><p className="section-description">{attachments.length} {attachments.length===1?tx("imagen adjunta"):tx("imágenes adjuntas")}</p></section><section className="summary-section"><header><h3>{tx("Domicilio y horario")}</h3><button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={()=>goTo(1)}>{tx("Editar domicilio y horario")}</button></header><p>{v.address}<br/>{v.district}{v.reference&&<><br/>{v.reference}</>}<br/>{v.preferred_when==='soon'?tx("Atención inmediata"):tx("Horario propuesto")+": "+formatAppointment(v.preferred_date,v.preferred_time,language)}</p>{destination&&<p>{tx("Ubicación del domicilio marcada.")}</p>}</section><div className="notice info">{tx("Al enviar se creará una solicitud pendiente. No se realiza ningún cobro.")}</div></>}
 <div className="wizard-actions">{step>0?<Button type="button" variant="outline" className="wizard-back-btn" disabled={busy} onClick={()=>goTo(step-1)}>{tx("Atrás")}</Button>:<a href="/servicios" className="btn btn-outline">{tx("Volver a servicios")}</a>}<>{step===2?children:<Button type="submit" disabled={busy}>{busy?tx("Procesando…"):[tx("Continuar con domicilio"),tx("Revisar solicitud"),tx("Enviar solicitud")][step]}</Button>}</></div></form></section></div></>;
}

function requestAction(request:ServiceRequest,professional:boolean){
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

function RequestCard({r,user}:{r:ServiceRequest;user:User}){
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
export { RequestDetail } from './RequestDetail';

export function ProfessionalPanel({user,onAvailability}:{user:User;onAvailability:(available:boolean)=>void}){
 const {tx,categoryName,language}=useI18n();
 const list=useResource<{requests:ServiceRequest[]}>('/requests');
 const profile=useResource<{professional:Professional}>('/professionals/'+user.id);
 const specialty=profile.data?.professional.categories.find(category=>isServiceScene(category.slug));
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [lastUpdated,setLastUpdated]=useState<Date|null>(null);
 useEffect(()=>{if(!list.loading&&!list.error&&list.data)setLastUpdated(new Date());},[list.loading,list.error,list.data]);
 const rs=list.data?.requests||[],pending=rs.filter(r=>r.status==='pending');
 const activeStatuses = ["en_route", "arrived", "in_progress", "awaiting_confirmation"];
 const active = rs.filter(r=>activeStatuses.includes(r.status));
 const now = Date.now();
 const upcoming = rs.filter(r => ["accepted", "contracted"].includes(r.status) && r.booking_start
  && new Date(r.booking_start.replace(" ", "T") + "-05:00").getTime() >= now)
  .sort((a,b)=>(a.booking_start || "").localeCompare(b.booking_start || ""));
 const needsSchedule = rs.filter(r => r.status === "accepted" && !r.booking_start);
 const attention = active[0] || upcoming[0];
 const quoted=rs.filter(r=>r.status==='quoted');

 const ready=!list.loading&&!list.error;
 const pausedPrompt=ready&&!user.available&&!pending.length&&!attention&&!needsSchedule.length;
 const priority=ready&&active.length?'appointment':ready&&pending.length?'requests':ready&&attention?'appointment':pausedPrompt?'availability':'idle';
 const switchRef=useRef<HTMLButtonElement>(null);
 const primaryLabel=pending.length===1?tx("Preparar cotización"):tx("Revisar {0} solicitudes",{0:pending.length});
 const idleView=ready&&pending.length===0&&!attention&&!needsSchedule.length&&!pausedPrompt;
 async function toggle(){setBusy(true);setError('');try{const r=await api<{available:boolean}>('/me/availability',{method:'PATCH',body:{available:!user.available}});onAvailability(r.available);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <div className="professional-dashboard compact-dashboard" data-priority={priority} data-paused-prompt={pausedPrompt?'true':undefined}>
  <div className="dashboard-heading"><p className="eyebrow">{tx("MI ESPACIO PROFESIONAL")}</p><div className="dashboard-refresh-meta">{lastUpdated&&<small className="dashboard-updated-at" role="status">{tx("Actualizado a las {0}",{0:formatTime(lastUpdated,language)})}</small>}<Button variant="outline" className="btn-sm" disabled={list.loading} onClick={list.retry}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/></svg>{tx("Actualizar")}</Button></div></div>
  <section className="dashboard-welcome">
   <div className="dashboard-intro"><div className="pro-title-badges"><p className="welcome-greeting">{user.name.split(' ')[0]}{specialty&&<> · {categoryName(specialty)}</>}</p><RecognitionBadge level={user.recognition_level ?? profile.data?.professional.recognition_level}/></div><h1>{pausedPrompt?tx("Activa tu disponibilidad"):<>{tx("Tu trabajo,")} <span className="work-accent">{tx("organizado.")}</span></>}</h1>
    <p className="welcome-description">{list.loading?tx("Consultando tus solicitudes…"):list.error?tx("Actualiza para consultar tus atenciones."):pausedPrompt?tx("Al activarla, los clientes podrán enviarte nuevas solicitudes. Tus atenciones confirmadas se mantienen."):active.length?tx("Tienes una atención en curso. Consulta el estado y el siguiente paso."):pending.length?tx("Tienes {0} {1} para revisar.",{0:pending.length,1:pending.length===1?tx("nueva solicitud"):tx("nuevas solicitudes")}):upcoming.length?tx("Tu próxima atención ya está confirmada. Revisa sus detalles antes de salir."):needsSchedule.length?tx("Tienes solicitudes aceptadas sin horario confirmado."):tx("Tu espacio para recibir y organizar tus servicios.")}</p>
    {priority==='appointment'&&attention?.booking_start&&<p className="welcome-booking"><BookingTime start={attention.booking_start} end={attention.booking_end??undefined}/></p>}
    <div className="welcome-actions">{priority==='requests'?<a className="btn btn-primary" href={pending.length===1?`/solicitud?id=${pending[0].id}`:'/mis-solicitudes?estado=pending'}>{primaryLabel}<span aria-hidden="true"> →</span></a>:pausedPrompt?<Button variant="outline" onClick={()=>switchRef.current?.focus()}>{tx("Ir al interruptor de disponibilidad")}</Button>:ready&&attention?<a className="btn btn-primary" href={`/solicitud?id=${attention.id}`}>{tx(active.length?"Ver atención en curso":"Ver próxima atención")}<span aria-hidden="true"> →</span></a>:ready&&needsSchedule.length?<a className="btn btn-primary" href="/mis-solicitudes?estado=accepted">{tx("Ver solicitudes aceptadas")}</a>:<a className="btn btn-primary" href="/mensajes">{tx("Abrir mensajes")}<span aria-hidden="true"> →</span></a>}
    {idleView?<a className="btn btn-outline btn-sm" href="/perfil">{tx("Editar perfil")}</a>:<a className="btn btn-outline btn-sm" href="/mensajes">{tx("Mensajes")}</a>}</div>
   </div>
   {specialty&&isServiceScene(specialty.slug)&&<picture className="dashboard-scene"><source media="(min-width: 901px)" srcSet={servicePhoto(specialty.slug,320)}/><img width="320" height="200" alt="" decoding="async"/></picture>}
   <div className={`dashboard-availability ${user.available?'is-available':''} ${pausedPrompt?'needs-activation':''}`}><div className="availability-label"><span className="availability-dot" aria-hidden="true"/><span>{tx("Tu disponibilidad")}</span></div><div className="availability-control"><div><strong>{user.available?tx("Disponible"):tx("No disponible")}</strong><p id="availability-help">{busy?tx("Guardando…"):pausedPrompt?tx("Activa el interruptor para recibir nuevas solicitudes."):user.available?tx("Puedes recibir solicitudes"):tx("Las nuevas solicitudes están pausadas")}</p></div><button ref={switchRef} type="button" role="switch" aria-label={tx("Disponibilidad para recibir solicitudes")} aria-describedby="availability-help" aria-checked={Boolean(user.available)} className={`toggle ${user.available?'on':''}`} disabled={busy} onClick={toggle}><span/></button></div><a href="/agenda#horarios" className="text-link">{tx("Ajustar mis horarios")}<span aria-hidden="true"> →</span></a></div>
  </section>
  {error&&<ErrorBox message={error}/>}
  {list.partial&&<PartialStateBanner loading={list.loading} onRefresh={list.retry}/>}
  <div className="dashboard-metrics">
   <a className="metric-card metric-pending" href="/mis-solicitudes?estado=pending"><div className="metric-label"><span className="metric-dot" aria-hidden="true"/>{tx("Solicitudes nuevas")}</div><strong>{!ready?'—':pending.length}</strong><span className="metric-caption">{tx("Por revisar")}<span aria-hidden="true">↗</span></span></a>
   <a className="metric-card metric-booked" href="/mis-solicitudes?estado=contracted"><div className="metric-label"><span className="metric-dot" aria-hidden="true"/>{tx("Próximas atenciones")}</div><strong>{!ready?'—':upcoming.length}</strong><span className="metric-caption">{tx("Ver confirmadas")}<span aria-hidden="true">↗</span></span></a>
   <a className="metric-card metric-rating" href={`/profesional?id=${user.id}`}><div className="metric-label"><span className="metric-dot" aria-hidden="true"/>{tx("Tu calificación")}</div><strong>{Number(user.review_count)>0?<><span className="rating-star" aria-hidden="true">★</span> {Number(user.rating).toFixed(1)}</>:tx("Nuevo")}</strong><span className="metric-caption">{Number(user.review_count)>0?tx(Number(user.review_count)===1?"1 reseña":"{0} reseñas",{0:Number(user.review_count)}):tx("Aún no tiene reseñas")}<span aria-hidden="true">↗</span></span></a>
  </div>
  {quoted.length>0&&<section className="quote-awaiting"><div><strong>{tx("En espera de respuesta del cliente")}: {quoted.length}</strong><p>{tx("Tus clientes aún están revisando estas propuestas.")}</p></div><a className="btn btn-outline" href="/mis-solicitudes?estado=quoted">{tx("Ver cotizaciones")}</a></section>}
  <div className="dashboard-columns">
   <section className="dashboard-inbox"><div className="dashboard-section-heading"><div><p className="eyebrow">{tx("RECIÉN RECIBIDAS")}</p><h2>{tx("Solicitudes por responder")}</h2></div><a href="/mis-solicitudes" className="text-link">{tx("Ver todas →")}</a></div>
    {list.loading?<Skeleton variant="requests" count={2}/>:list.error?<ErrorBox message={list.error.message} retry={list.retry}/>:pending.length?<div className="request-list">{pending.slice(0,3).map(r=><RequestCard r={r} user={user} key={r.id}/>)}</div>:<div className="dashboard-empty"><span className="inbox-check" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m7 12 3 3 7-7"/><circle cx="12" cy="12" r="10"/></svg></span><h3>{tx("Todo al día")}</h3><p>{tx("Cuando un cliente solicite tu ayuda, podrás revisarla aquí y responder desde el detalle.")}</p><a className="btn btn-outline btn-sm" href="/perfil">{tx("Editar perfil")}</a></div>}
   </section>
   <section className="dashboard-upcoming"><div className="dashboard-section-heading"><h2>{tx("Próximas atenciones")}</h2><a className="text-link" href="/agenda">{tx("Mi agenda")}<span aria-hidden="true"> →</span></a></div>{list.loading?<Skeleton variant="requests" count={2}/>:list.error?<p>{tx("Actualiza para consultar tus atenciones.")}</p>:upcoming.length?<div className="upcoming-list">{upcoming.slice(0,3).map(r=><a className="upcoming-item" href={`/solicitud?id=${r.id}`} key={r.id}><Badge status={r.status}/><h3>{r.client_name}</h3><p className="upcoming-service">{tx(r.category_name)}</p>{r.booking_start?<BookingTime start={r.booking_start}/>:<p>{tx("Atención anterior pendiente de coordinar horario.")}</p>}<span className="text-link">{tx("Ver solicitud →")}</span></a>)}</div>:<div className="upcoming-empty"><p>{tx("Tu próxima atención empieza con una buena organización.")}</p><small>{tx("Aquí verás los servicios que tus clientes confirmen.")}</small><a className="btn btn-outline" href="/mensajes">{tx("Abrir mensajes")}</a></div>}</section>
  </div>
 </div>;
}

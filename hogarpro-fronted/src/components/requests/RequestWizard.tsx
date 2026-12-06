import { useEffect, useState, useRef, type ReactNode, type FormEvent, type ChangeEvent } from 'react';
import { useI18n } from '../../i18n/I18n';
import { formatAppointment } from '../../i18n/format';
import { playActionSound } from '../../lib/actionSound';
import { api, ApiError, type Category, type Professional, type ProfileExtras, type User } from '../../lib/api';
import { useQuery, useResource } from '../../lib/hooks';
import { emitFeedback } from '../../lib/multimodal';
import { clearDraft, enqueueRequest, loadDraft, saveDraft } from '../../lib/offlineStore';
import { DestinationPicker, type MapPoint } from '../ServiceTracking';
import { Breadcrumbs, Button, Empty, ErrorBox, FieldError, Skeleton } from '../UI';
import { defaultDescriptionGuide, descriptionGuides } from './descriptionGuides';

interface Attachment { name:string; data:string }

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

export default RequestWizard;

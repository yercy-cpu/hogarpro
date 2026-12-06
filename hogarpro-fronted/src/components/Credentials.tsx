import {useRef,useState,type FormEvent} from 'react';
import {api,dateTime} from '../lib/api';
import {useQuery,useResource} from '../lib/hooks';
import {useI18n} from '../i18n/I18n';
import {Button,Empty,ErrorBox,FieldError,Skeleton,StatusBadge} from './UI';

const kinds={identity:'Identidad',experience:'Experiencia',certificate:'Certificado profesional'} as const;
const states={pending:'Pendiente de revisión',approved:'Aprobado',rejected:'Rechazado',correction:'Requiere corrección'} as const;
type Kind=keyof typeof kinds;
type Status=keyof typeof states;
type Decision=Exclude<Status,'pending'>;
type Credential={
 id:number;kind:Kind;status:Status;note:string;created_at:string;reviewed_at:string|null;
 professional_name?:string;reviewer_name?:string|null;
};

function CredentialStatus({status}:{status:Status}){
 return <StatusBadge tone={status==='approved'?'success':status==='rejected'?'danger':'warning'} icon={status==='approved'?'accepted':status==='rejected'?'rejected':'pending'} label={states[status]}/>;
}

function Download({id}:{id:number}){
 const {tx}=useI18n();
 return <a className="btn btn-outline" href={`/api/credentials/${id}/file`}>{tx('Descargar documento')}</a>;
}

export function ProfessionalCredentials(){
 const {tx,language}=useI18n();
 const list=useResource<{documents:Credential[]}>('/me/credentials');
 const [kind,setKind]=useState<Kind>('identity');
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [saved,setSaved]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const documents=list.data?.documents??[];
 const latest=documents.find(document=>document.kind===kind);
 const blocked=latest?.status==='pending'||latest?.status==='approved';
 async function upload(event:FormEvent){
  event.preventDefault();
  if(busy||!file||blocked)return;
  setError('');setSaved(false);
  if(!['application/pdf','image/jpeg','image/png'].includes(file.type)||file.size>2*1024*1024||file.size===0){
   setError(tx('Sube un documento PDF, JPG o PNG válido de hasta 2 MB.'));
   return;
  }
  setBusy(true);
  try{
   const content=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',',2)[1]||'');
    reader.onerror=()=>reject(new Error(tx('No se pudo leer el documento.')));
    reader.readAsDataURL(file);
   });
   await api('/me/credentials',{method:'POST',body:{kind,mime:file.type,data:content}});
   setFile(null);if(input.current)input.current.value='';
   setSaved(true);list.retry();
  }catch(problem){setError((problem as Error).message);}
  finally{setBusy(false);}
 }
 return <section className="card credential-panel">
  <h2>{tx('Documentos de verificación')}</h2>
  <p>{tx('Solo tú y administración pueden consultar los archivos. Aquí verás el estado y las observaciones de cada revisión.')}</p>
  {list.loading?<Skeleton variant="cards" count={3}/>:list.error?<ErrorBox message={list.error.message} retry={list.retry}/>:<>
   <form className="credential-form form-stack" onSubmit={upload}>
    <label className="field">{tx('Tipo de documento')}<select value={kind} onChange={event=>{setKind(event.target.value as Kind);setError('');}} disabled={busy}>
     {Object.entries(kinds).map(([value,label])=><option key={value} value={value}>{tx(label)}</option>)}
    </select></label>
    {blocked?<p>{tx('Ya tienes un documento pendiente o aprobado de este tipo.')}</p>:<>
     <label className="field">{tx('Archivo PDF, JPG o PNG de hasta 2 MB')}
      <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" required disabled={busy}
       onChange={event=>{setFile(event.target.files?.[0]??null);setError('');}}/>
     </label>
     {error&&<ErrorBox message={error}/>}
     <Button type="submit" disabled={busy||!file}>{tx('Enviar a revisión')}</Button>
    </>}
   </form>
   {documents.length>0?<ul className="credential-list">{documents.map(document=><li key={document.id}>
    <strong>{tx(kinds[document.kind])}</strong><CredentialStatus status={document.status}/>
    <small>{dateTime(document.created_at,language)}</small>
    {document.note&&<p className="preserve-lines">{document.note}</p>}
    <Download id={document.id}/>
   </li>)}</ul>:<p>{tx('Todavía no has enviado documentos.')}</p>}
  </>}
  {saved&&<p role="status" className="notice success">{tx('Documento enviado a revisión.')}</p>}
 </section>;
}

export default function AdminCredentials(){
 const {tx}=useI18n();
 const params=useQuery();
 if(!params)return <Skeleton variant="cards" count={3}/>;
 const value=params.get('filter')||'pending';
 const filter=value==='all'||Object.hasOwn(states,value)?value:'pending';
 const requested=Number(params.get('page'));
 const page=Number.isInteger(requested)&&requested>=1&&requested<=10000?requested:1;
 return <section className="admin-credentials">
  <p className="section-description">{tx('Revisa primero los documentos pendientes y registra tu decisión.')}</p>
  <form className="card admin-search" action="/admin/credentials">
   <label className="field">{tx('Estado')}<select name="filter" defaultValue={filter}>
    <option value="all">{tx('Todos')}</option>
    {Object.entries(states).map(([value,label])=><option value={value} key={value}>{tx(label)}</option>)}
   </select></label>
   <Button type="submit">{tx('Filtrar')}</Button>
  </form>
  <CredentialQueue key={filter+page} filter={filter} page={page}/>
 </section>;
}

function CredentialQueue({filter,page}:{filter:string;page:number}){
 const {tx}=useI18n();
 const href=(number:number)=>'/admin/credentials?'+new URLSearchParams({filter,page:String(number)});
 const queue=useResource<{documents:Credential[];hasNext:boolean;total?:number;pendingCount?:number}>(href(page));
 const [reviewed,setReviewed]=useState(false);
 const totalPages=Math.max(1,Math.ceil((queue.data?.total??0)/25));
 return <>
  {queue.data&&<p className="card admin-credentials-summary" role="status"><strong>{tx('Documentos pendientes')} · {queue.data.pendingCount??0}</strong></p>}
  {reviewed&&<p className="notice success" role="status">{tx('Decisión registrada.')}</p>}
  {queue.loading?<Skeleton variant="cards" count={3}/>:queue.error?<ErrorBox message={queue.error.message} retry={queue.retry}/>:queue.data&&<>
   {queue.data.documents.length?<ul className="credential-list admin-credential-list">
    {queue.data.documents.map(document=><li className="card" key={document.id}>
     <CredentialReview document={document} onReview={()=>{setReviewed(true);queue.retry();}}/>
    </li>)}
   </ul>:<Empty title={tx('No hay documentos con este filtro.')}>{tx('Los nuevos documentos aparecerán en Pendiente de revisión.')}</Empty>}
   {(page>1||queue.data.hasNext)&&<div className="admin-pagination">
    {page>1&&<a className="btn btn-outline" href={href(page-1)}>{tx('Anterior')}</a>}
    <span>{tx('Página {0} de {1}',{0:page,1:totalPages})}</span>
    {queue.data.hasNext&&page<10000&&<a className="btn btn-outline" href={href(page+1)}>{tx('Siguiente')}</a>}
   </div>}
  </>}
 </>;
}

function CredentialReview({document,onReview}:{document:Credential;onReview:()=>void}){
 const {tx,language}=useI18n();
 const [decision,setDecision]=useState<Decision|''>('');
 const [note,setNote]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [fields,setFields]=useState<{decision?:string;note?:string}>({});
 const decisionRef=useRef<HTMLSelectElement>(null);
 const noteRef=useRef<HTMLTextAreaElement>(null);
 const requiresNote=decision==='correction'||decision==='rejected';
 async function review(event:FormEvent){
  event.preventDefault();
  if(busy)return;
  const nextFields:{decision?:string;note?:string}={};
  if(!decision)nextFields.decision=tx('Selecciona una decisión antes de guardar.');
  if(requiresNote&&note.trim().length<5)nextFields.note=tx('Ingresa una observación de al menos 5 caracteres explicando el motivo al profesional.');
  if(nextFields.decision||nextFields.note){
   setFields(nextFields);
   if(nextFields.decision)decisionRef.current?.focus();
   else noteRef.current?.focus();
   return;
  }
  setBusy(true);setError('');setFields({});
  try{await api('/admin/credentials/'+document.id,{method:'PATCH',body:{status:decision,note}});onReview();}
  catch(problem){setError((problem as Error).message);}
  finally{setBusy(false);}
 }
 return <>
  <div className="credential-heading"><h3>{document.professional_name} · {tx(kinds[document.kind])}</h3><CredentialStatus status={document.status}/></div>
  <small>{dateTime(document.created_at,language)}</small>
  <Download id={document.id}/>
  {document.status==='pending'?<details>
   <summary>{tx('Registrar revisión')}</summary>
   <form className="form-stack credential-form" noValidate onSubmit={review}>
    <label className="field">{tx('Decisión')} *
     <select ref={decisionRef} id={`cred-decision-${document.id}`} value={decision}
      aria-invalid={Boolean(fields.decision)} aria-describedby={fields.decision?`cred-decision-err-${document.id}`:undefined}
      onChange={event=>{setDecision(event.target.value as Decision|'');setFields(f=>({...f,decision:undefined,note:undefined}));}}>
      <option value="" disabled>{tx('Selecciona una decisión')}</option>
      <option value="approved">{tx('Aprobar documento')}</option>
      <option value="correction">{tx('Solicitar corrección')}</option>
      <option value="rejected">{tx('Rechazar documento')}</option>
     </select>
     <FieldError id={`cred-decision-err-${document.id}`} message={fields.decision}/>
    </label>
    <label className="field">{tx('Observación para el profesional')}{requiresNote?' *':''}
     <textarea ref={noteRef} id={`cred-note-${document.id}`} value={note}
      aria-invalid={Boolean(fields.note)}
      aria-describedby={fields.note?`cred-note-help-${document.id} cred-note-err-${document.id}`:`cred-note-help-${document.id}`}
      onChange={event=>{setNote(event.target.value);setFields(f=>({...f,note:undefined}));}}
      maxLength={1000}/>
     <small id={`cred-note-help-${document.id}`}>
      {tx(requiresNote?'Obligatorio al rechazar o solicitar corrección (mínimo 5 caracteres) para explicar qué debe corregir.':'Opcional al aprobar; obligatorio (mínimo 5 caracteres) si rechazas o solicitas corrección.')}
     </small>
     <FieldError id={`cred-note-err-${document.id}`} message={fields.note}/>
    </label>
    {error&&<ErrorBox message={error}/>}
    <Button type="submit" disabled={busy}>{tx('Guardar decisión')}</Button>
   </form>
  </details>:<>
   {document.note&&<p className="preserve-lines">{document.note}</p>}
   {document.reviewed_at&&<small>{tx('Revisado por {0}',{0:document.reviewer_name||tx('Administrador')})} · {dateTime(document.reviewed_at,language)}</small>}
  </>}
 </>;
}

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useI18n} from '../i18n/I18n';
import {api,ApiError,type User} from '../lib/api';
import {useResource} from '../lib/hooks';
import {useConfirmation} from './ConfirmationDialog';
import {Button,ErrorBox,FieldError,Skeleton} from './UI';

type Delivery={delivery:'sent'|'failed'|'limited'|'idle'|'unavailable';retryAfter:number};
type Pending=Delivery&{pending:true};
const storageKey='hogarpro-email-delivery';
const hints={
 sent:'Enviamos un código a tu correo.',
 failed:'No pudimos enviar el código. Puedes volver a intentarlo.',
 unavailable:'El envío de códigos por correo no está disponible temporalmente.',
 limited:'El reenvío está limitado. Espera antes de intentarlo otra vez.',
 idle:'Ingresa el código que recibiste o solicita uno nuevo.',
};
const isEmail=(value:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export function goToVerification(result:Pending){
 try{
  sessionStorage.setItem(storageKey,JSON.stringify({delivery:result.delivery,until:Date.now()+1000*result.retryAfter}));
 }catch{}
 const next=new URLSearchParams(window.location.search).get('next');
 window.location.assign('/verificar-correo'+(next?'?'+new URLSearchParams({next}):''));
}

export default function EmailVerification({destination}:{destination:(user:User)=>string}){
 const {tx}=useI18n();
 const {ask,confirmation}=useConfirmation();
 const current=useResource<{email:string}>('/auth/verification');
 const [code,setCode]=useState('');
 const [codeError,setCodeError]=useState('');
 const [delivery,setDelivery]=useState<Delivery['delivery']>('idle');
 const [until,setUntil]=useState(0);
 const [now,setNow]=useState(0);
 const [busy,setBusy]=useState<'verify'|'resend'|'email'|'cancel'|null>(null);
 const [error,setError]=useState('');
 const [statusMessage,setStatusMessage]=useState('');
 const [sessionExpired,setSessionExpired]=useState(false);
 const [editingEmail,setEditingEmail]=useState(false);
 const [newEmail,setNewEmail]=useState('');
 const [emailError,setEmailError]=useState('');
 const [emailOverride,setEmailOverride]=useState('');
 const codeInput=useRef<HTMLInputElement>(null);
 const newEmailInput=useRef<HTMLInputElement>(null);
 const wait=Math.max(0,Math.ceil((until-now)/1000));
 const activeEmail=emailOverride||current.data?.email||'';

 useEffect(()=>{
  setNow(Date.now());
  try{
   const stored=JSON.parse(sessionStorage.getItem(storageKey)||'null');
   if(stored&&Object.hasOwn(hints,stored.delivery)){
    setDelivery(stored.delivery);
    if(Number.isFinite(stored.until))setUntil(stored.until);
   }
  }catch{}
  const timer=setInterval(()=>setNow(Date.now()),1000);
  return ()=>clearInterval(timer);
 },[]);

 async function verify(event:FormEvent){
  event.preventDefault();
  if(busy||sessionExpired)return;
  setError('');
  if(!/^[0-9]{6}$/.test(code)){
   setCodeError(tx('Ingresa el código de 6 dígitos.'));
   codeInput.current?.focus();
   return;
  }
  setCodeError('');
  setBusy('verify');
  try{
   const {user}=await api<{user:User}>('/auth/verification/verify',{method:'POST',body:{code}});
   try{sessionStorage.removeItem(storageKey);}catch{}
   window.location.assign(destination(user));
  }catch(problem){
   setError((problem as Error).message);
   if(problem instanceof ApiError&&problem.status===401)setSessionExpired(true);
  }
  finally{setBusy(null);}
 }

 async function resend(){
  if(busy||sessionExpired||wait)return;
  setBusy('resend');setError('');setStatusMessage('');
  try{
   const result=await api<Delivery>('/auth/verification/resend',{method:'POST'});
   const time=Date.now();
   const retryAt=time+1000*result.retryAfter;
   setNow(time);setUntil(retryAt);setDelivery(result.delivery);
   if(result.delivery==='sent')setCode('');
   try{sessionStorage.setItem(storageKey,JSON.stringify({delivery:result.delivery,until:retryAt}));}catch{}
  }catch(problem){
   setError((problem as Error).message);
   if(problem instanceof ApiError&&problem.status===401)setSessionExpired(true);
  }
  finally{setBusy(null);}
 }

 async function changeEmail(event:FormEvent){
  event.preventDefault();
  if(busy||sessionExpired)return;
  const trimmed=newEmail.trim().toLowerCase();
  if(!trimmed){
   setEmailError(tx('Completa este campo.'));
   newEmailInput.current?.focus();
   return;
  }
  if(!isEmail(trimmed)){
   setEmailError(tx('Ingresa un correo válido.'));
   newEmailInput.current?.focus();
   return;
  }
  if(trimmed===activeEmail.toLowerCase()){
   setEmailError(tx('Ingresa un correo diferente al actual.'));
   newEmailInput.current?.focus();
   return;
  }
  setBusy('email');setError('');setEmailError('');setStatusMessage('');
  try{
   const result=await api<{email:string}&Delivery>('/auth/verification/email',{method:'PATCH',body:{email:trimmed}});
   const time=Date.now();
   const retryAt=time+1000*result.retryAfter;
   setEmailOverride(result.email);
   setNewEmail('');
   setEditingEmail(false);
   setCode('');
   setCodeError('');
   setNow(time);setUntil(retryAt);setDelivery(result.delivery);
   setStatusMessage(tx('Actualizamos tu correo y enviamos un nuevo código.'));
   try{sessionStorage.setItem(storageKey,JSON.stringify({delivery:result.delivery,until:retryAt}));}catch{}
  }catch(problem){
   const message=(problem as Error).message;
   if(problem instanceof ApiError&&problem.fields.email){
    setEmailError(problem.fields.email);
    newEmailInput.current?.focus();
   }else{
    setEmailError(message);
   }
   if(problem instanceof ApiError&&problem.status===401)setSessionExpired(true);
  }finally{
   setBusy(null);
  }
 }

 async function cancelRegistration(){
  if(busy||sessionExpired)return;
  const confirmed=await ask('¿Quieres cancelar este registro pendiente? Podrás crear tu cuenta de nuevo cuando lo necesites.','Cancelar registro');
  if(!confirmed)return;
  setBusy('cancel');setError('');
  try{
   await api('/auth/verification',{method:'DELETE'});
   try{sessionStorage.removeItem(storageKey);}catch{}
   window.location.assign('/registro');
  }catch(problem){
   setError((problem as Error).message);
   if(problem instanceof ApiError&&problem.status===401)setSessionExpired(true);
   setBusy(null);
  }
 }

 const back=<a className="text-link" href="/ingresar">{tx('Volver a ingresar')}</a>;
 return <div className="auth-layout">
  <aside className="auth-aside"><span className="logo">HogarPro</span></aside>
  <section className="card account-profile-form form-stack">
   <div className="form-title"><h1>{tx('Verifica tu correo')}</h1></div>
   {current.loading?<Skeleton count={1}/>:current.error?<><ErrorBox message={current.error.message}/>{back}</>:current.data&&<>
    <p role="status">{tx(hints[delivery])} <strong>{activeEmail}</strong></p>
    {statusMessage&&<p className="notice success" role="status">{statusMessage}</p>}
    <p id="verification-help">{tx('El código tiene 6 dígitos y vence en 10 minutos.')}</p>
    <form className="form-stack" noValidate onSubmit={verify}>
     <label className="field">{tx('Código de verificación')}
      <input ref={codeInput} id="verification-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
       maxLength={6} value={code} aria-invalid={Boolean(codeError)}
       onChange={event=>{setCode(event.target.value.replace(/[^0-9]/g,'').slice(0,6));setCodeError('');}}
       onPaste={event=>{const digits=event.clipboardData.getData('text').replace(/[^0-9]/g,'');if(digits.length===6){event.preventDefault();setCode(digits);setCodeError('');}}}
       aria-describedby={codeError?'verification-help verification-code-error':'verification-help'}/>
      <FieldError id="verification-code-error" message={codeError}/>
     </label>
     {error&&<ErrorBox message={error}/>}
     <Button type="submit" disabled={!!busy||sessionExpired}>{busy==='verify'?tx('Un momento…'):tx('Verificar')}</Button>
     <Button type="button" variant="outline" disabled={!!busy||sessionExpired||wait>0} onClick={()=>void resend()}>{busy==='resend'?tx('Enviando…'):tx('Reenviar código')}</Button>
     {wait>0&&<small>{tx('Puedes reenviar el código en {0} s.',{0:wait})}</small>}
    </form>
    {!sessionExpired&&<div className="form-stack">
     {!editingEmail?<Button type="button" variant="quiet" disabled={!!busy} onClick={()=>{setEditingEmail(true);setNewEmail(activeEmail);setEmailError('');requestAnimationFrame(()=>newEmailInput.current?.focus());}}>{tx('Cambiar correo')}</Button>:
     <form className="card form-stack" noValidate onSubmit={changeEmail}>
      <label className="field">{tx('Nuevo correo electrónico')}
       <input ref={newEmailInput} id="verification-new-email" name="new_email" type="email" autoComplete="email" maxLength={190} value={newEmail}
        aria-invalid={Boolean(emailError)} aria-describedby={emailError?'verification-new-email-error':undefined}
        onChange={event=>{setNewEmail(event.target.value);setEmailError('');}} placeholder="nombre@correo.com"/>
       <FieldError id="verification-new-email-error" message={emailError}/>
      </label>
      <div className="wizard-actions">
       <Button type="submit" disabled={!!busy}>{busy==='email'?tx('Guardando…'):tx('Guardar y enviar código')}</Button>
       <Button type="button" variant="quiet" disabled={!!busy} onClick={()=>{setEditingEmail(false);setEmailError('');}}>{tx('Cancelar')}</Button>
      </div>
     </form>}
     <Button type="button" variant="quiet" disabled={!!busy} onClick={()=>void cancelRegistration()}>{tx('Cancelar registro')}</Button>
    </div>}
    {back}
   </>}
   {confirmation}
  </section>
 </div>;
}

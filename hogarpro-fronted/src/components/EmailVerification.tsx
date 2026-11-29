import {useEffect,useState,type FormEvent} from 'react';
import {useI18n} from '../i18n/I18n';
import {api,ApiError,type User} from '../lib/api';
import {useResource} from '../lib/hooks';
import {Button,ErrorBox,Skeleton} from './UI';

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

export function goToVerification(result:Pending){
 try{
  sessionStorage.setItem(storageKey,JSON.stringify({delivery:result.delivery,until:Date.now()+1000*result.retryAfter}));
 }catch{}
 const next=new URLSearchParams(window.location.search).get('next');
 window.location.assign('/verificar-correo'+(next?'?'+new URLSearchParams({next}):''));
}

export default function EmailVerification({destination}:{destination:(user:User)=>string}){
 const {tx}=useI18n();
 const current=useResource<{email:string}>('/auth/verification');
 const [code,setCode]=useState('');
 const [delivery,setDelivery]=useState<Delivery['delivery']>('idle');
 const [until,setUntil]=useState(0);
 const [now,setNow]=useState(0);
 const [busy,setBusy]=useState<'verify'|'resend'|null>(null);
 const [error,setError]=useState('');
 const [sessionExpired,setSessionExpired]=useState(false);
 const wait=Math.max(0,Math.ceil((until-now)/1000));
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
  if(busy||sessionExpired||!/^[0-9]{6}$/.test(code))return;
  setBusy('verify');setError('');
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
  setBusy('resend');setError('');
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
 const back=<a className="text-link" href="/ingresar">{tx('Volver a ingresar')}</a>;
 return <div className="auth-layout">
  <aside className="auth-aside"><span className="logo">HogarPro</span></aside>
  <section className="card account-profile-form form-stack">
   <div className="form-title"><h1>{tx('Verifica tu correo')}</h1></div>
   {current.loading?<Skeleton count={1}/>:current.error?<><ErrorBox message={current.error.message}/>{back}</>:current.data&&<>
    <p role="status">{tx(hints[delivery])} <strong>{current.data.email}</strong></p>
    <p id="verification-help">{tx('El código tiene 6 dígitos y vence en 10 minutos.')}</p>
    <form className="form-stack" onSubmit={verify}>
     <label className="field">{tx('Código de verificación')}
      <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
       maxLength={6} required value={code} onChange={event=>setCode(event.target.value.replace(/[^0-9]/g,'').slice(0,6))}
       onPaste={event=>{const digits=event.clipboardData.getData('text').replace(/[^0-9]/g,'');if(digits.length===6){event.preventDefault();setCode(digits);}}}
       aria-describedby="verification-help"/>
     </label>
     {error&&<ErrorBox message={error}/>}
     <Button type="submit" disabled={!!busy||sessionExpired||code.length!==6}>{tx('Verificar')}</Button>
     <Button type="button" variant="outline" disabled={!!busy||sessionExpired||wait>0} onClick={()=>void resend()}>{tx('Reenviar código')}</Button>
     {wait>0&&<small>{tx('Puedes reenviar el código en {0} s.',{0:wait})}</small>}
    </form>
    {back}
   </>}
  </section>
 </div>;
}

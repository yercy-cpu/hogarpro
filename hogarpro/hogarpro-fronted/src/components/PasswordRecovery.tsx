import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { useI18n } from '../i18n/I18n';
import { Button, ErrorBox, FieldError } from './UI';

export default function PasswordRecovery() {
  const { tx } = useI18n();
  const [stage, setStage] = useState<'email'|'code'|'done'>('email');
  const [email, setEmail] = useState(''), [code, setCode] = useState('');
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string,string>>({}), [status, setStatus] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [stage]);
  function fail(problem: unknown) { if (problem instanceof ApiError && Object.keys(problem.fields).length) setFields(problem.fields); else setError((problem as Error).message); }
  async function request(event: FormEvent) { event.preventDefault(); if (busy) return; setBusy(true); setError(''); setFields({}); try { const result=await api<{message:string}>('/auth/password/request',{method:'POST',body:{email}}); setEmail(email.trim().toLowerCase()); setStatus(result.message); setStage('code'); } catch(problem){fail(problem);} finally{setBusy(false);} }
  async function reset(event: FormEvent) { event.preventDefault(); if (busy) return; setError(''); setFields({}); if(password!==confirmation){setFields({confirmation:'Las contraseñas no coinciden.'});return;} setBusy(true); try{await api('/auth/password/reset',{method:'POST',body:{email,code,password}});setStage('done');}catch(problem){fail(problem);}finally{setBusy(false);} }
  return <main className="auth-layout auth-entry"><section className="auth-content">
    <div className="form-title"><h1 ref={heading} tabIndex={-1}>{tx(stage==='done'?'Contraseña actualizada':stage==='code'?'Cambia tu contraseña':'Recupera tu contraseña')}</h1><p>{tx(stage==='email'?'Ingresa el correo que usas en HogarPro.':stage==='code'?'Ingresa el código recibido y elige una nueva contraseña.':'Ya puedes volver a tu cuenta.')}</p></div>
    {error&&<ErrorBox message={error}/>} 
    {stage==='email'&&<form className="form-stack" onSubmit={request}><label className="field">{tx('Correo electrónico')}<input type="email" autoComplete="email" required maxLength={190} value={email} onChange={event=>setEmail(event.target.value)}/><FieldError message={fields.email}/></label><Button disabled={busy}>{tx(busy?'Enviando código…':'Enviar código')}</Button></form>}
    {stage==='code'&&<form className="form-stack" onSubmit={reset}><p role="status">{tx(status)}</p><label className="field">{tx('Código de recuperación')}<input inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{8}" maxLength={8} value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,'').slice(0,8))}/><small>{tx('Tiene 8 dígitos y vence en 20 minutos.')}</small><FieldError message={fields.code}/></label><label className="field">{tx('Nueva contraseña')}<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={event=>setPassword(event.target.value)}/><FieldError message={fields.password}/></label><label className="field">{tx('Confirma la contraseña')}<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={confirmation} onChange={event=>setConfirmation(event.target.value)}/><FieldError message={fields.confirmation}/></label><Button disabled={busy}>{tx(busy?'Cambiando contraseña…':'Cambiar contraseña')}</Button></form>}
    <p className="auth-switch"><a href="/ingresar">{tx(stage==='done'?'Iniciar sesión':'Volver a ingresar')}</a></p>
  </section></main>;
}

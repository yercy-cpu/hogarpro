import {goToVerification} from './EmailVerification';
import { useI18n } from '../i18n/I18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type User, type Category } from '../lib/api';
import { useResource } from '../lib/hooks';
import { Button, ErrorBox, FieldError } from './UI';
import MobileField from './MobileField';
import { HomeScenes } from './HomeScenes';
import type { PhotoScene } from '../lib/service-photos';

const signInScenes: readonly PhotoScene[] = ['ingreso','limpieza','electricidad','carpinteria'];

const coverage = [
 {value:'Abancay',label:'Abancay'},
 {value:'Tamburco, Abancay',label:'Tamburco'},
];
export function destination(user:User){if(user.role==='admin')return '/admin';const next=new URLSearchParams(window.location.search).get('next');return next&&/^\/(solicitar|mis-solicitudes|profesional|solicitud|agenda)(\?|$)/.test(next)?next:user.role==='professional'?'/panel-profesional':'/';}
export function Auth({register=false,adminAccess=false}:{register?:boolean;adminAccess?:boolean}) {const {t,tx,categoryName}=useI18n();
 const generalSignIn=!register&&!adminAccess;
 const [role,setRole]=useState<'client'|'professional'>('client'),[step,setStep]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[show,setShow]=useState(false),[fields,setFields]=useState<Record<string,string>>({});
 const [values,setValues]=useState({name:'',email:'',phone:'',password:'',district:'',category_id:'',experience_years:'0',bio:''});
 const errorRef=useRef<HTMLDivElement>(null);
 const titleRef=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(error)errorRef.current?.focus();},[error]);
 function goTo(step:number){
  setStep(step);
  requestAnimationFrame(()=>titleRef.current?.focus());
 }
 const cats=useResource<{categories:Category[]}>(register?'/categories':null);
 const update=(key:keyof typeof values,value:string)=>{setValues(v=>({...v,[key]:value}));setFields(v=>({...v,[key]:''}));setError('');};
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;setError('');if(register&&role==='professional'&&step===0){goTo(1);return;}setBusy(true);try{const body=register?{...values,role,category_id:values.category_id?Number(values.category_id):undefined,experience_years:role==='professional'?Number(values.experience_years):undefined,bio:role==='professional'?values.bio:undefined}:{email:values.email,password:values.password,access:adminAccess?"admin":undefined};const result=await api<{user:User}|Parameters<typeof goToVerification>[0]>(register?'/auth/register':'/auth/login',{method:'POST',body});if('pending' in result)goToVerification(result);else window.location.assign(destination(result.user));}catch(e){setError((e as Error).message);if(e instanceof ApiError){setFields(e.fields);if(register&&Object.keys(e.fields).some(k=>['name','email','phone','password','district'].includes(k)))setStep(0);}}finally{setBusy(false);}}
 return <div className={`auth-layout auth-entry ${register?'auth-register':'auth-signin'} ${adminAccess?'':'auth-editorial'}`}>
  {generalSignIn?<HomeScenes scenes={signInScenes} variant="signin" className="signin-media signin-scenes"/>:!adminAccess?<picture className="signin-media">
   <source media="(min-width: 851px)" sizes="50vw" srcSet="/assets/escenas/ingreso-960.webp 960w, /assets/escenas/ingreso-1440.webp 1440w"/>
   <img alt="" width={1440} height={900} decoding="async"/>
  </picture>:<aside className="auth-aside">
   <span className="logo">{tx('HogarPro')}</span>
   <h2>{tx('Panel de administración')}</h2>
  </aside>}
  <div className="auth-content">
   <div className="form-title">
    {register&&<p className="eyebrow">{tx('EMPIEZA CON HOGARPRO')}</p>}
    <h1 ref={titleRef} tabIndex={-1}>{generalSignIn?t('home.signInTitle'):tx(adminAccess?'Acceso de administrador':step?'Cuéntanos sobre tu trabajo':'Crea tu cuenta')}</h1>
    <p>{generalSignIn?t('home.signInBody'):tx(adminAccess?'Esta sección requiere una cuenta administradora.':step?'Completa tu perfil para recibir solicitudes de clientes.':'Elige cómo quieres usar HogarPro.')}</p>
   </div>
   <form onSubmit={submit} className="form-stack">
 {error&&<div ref={errorRef} tabIndex={-1}><ErrorBox message={error}/></div>}
 {register&&step===0&&<fieldset style={{border:0,padding:0,margin:0}}><legend style={{fontSize:15,fontWeight:600,marginBottom:10}}>{tx("Quiero usar HogarPro como")}</legend><div className="role-choices"><label className="role-option"><input type="radio" name="role" checked={role==='client'} onChange={()=>setRole('client')}/>{tx("Cliente")}</label><label className="role-option"><input type="radio" name="role" checked={role==='professional'} onChange={()=>setRole('professional')}/>{tx("Profesional")}</label></div></fieldset>}
 {step===0&&<fieldset className="auth-field-group">{register&&<legend>{tx('Datos de cuenta')}</legend>}
 {register&&<label className="field">{tx("Nombre completo")}<input name="name" autoComplete="name" value={values.name} onChange={e=>update('name',e.target.value)} required minLength={3} maxLength={100} placeholder={tx("Tu nombre y apellidos")}/><FieldError message={fields.name}/></label>}
 <label className="field">{tx("Correo electrónico")}<input name="email" type="email" autoComplete="email" required maxLength={190} value={values.email} onChange={e=>update('email',e.target.value)} placeholder="nombre@correo.com"/><FieldError message={fields.email}/></label>
 <label className="field">{tx("Contraseña")}<div className="password-wrap"><input id="auth-password" name="password" type={show?'text':'password'} autoComplete={register?'new-password':'current-password'} required minLength={register?8:1} maxLength={72} value={values.password} onChange={e=>update('password',e.target.value)} placeholder={register?tx("Al menos 8 caracteres"):tx("Ingresa tu contraseña")}/><button type="button" aria-controls="auth-password" aria-label={show?tx("Ocultar contraseña"):tx("Mostrar contraseña")} onClick={()=>setShow(!show)}>{show?tx("Ocultar"):tx("Mostrar")}</button></div><FieldError message={fields.password}/>{register&&<small>{tx("Usa una contraseña de 8 a 72 caracteres.")}</small>}</label>
 {!register&&<a className="text-link auth-forgot" href="/recuperar-contrasena">{tx('¿Olvidaste tu contraseña?')}</a>}
 </fieldset>}
 {register&&step===0&&<fieldset className="auth-field-group">
  <legend>{tx('Datos de contacto')}</legend>
  <MobileField id="register-phone" value={values.phone} onChange={phone=>update('phone',phone)} error={fields.phone}/>
  <label className="field">{tx('Distrito y ciudad')}<select name="district" required value={values.district} aria-invalid={Boolean(fields.district)} aria-describedby={fields.district?'register-district-error':undefined} onChange={e=>update('district',e.target.value)}>
   <option value="">{tx('Selecciona tu zona')}</option>{coverage.map(area=><option key={area.value} value={area.value}>{area.label}</option>)}
  </select><FieldError id="register-district-error" message={fields.district}/></label>
 </fieldset>}
 {register&&step===1&&<>
 {cats.error&&<ErrorBox message={cats.error.message} retry={cats.retry}/>}
 <label className="field">{tx("Especialidad")}<select name="category_id" required value={values.category_id} onChange={e=>update('category_id',e.target.value)} disabled={cats.loading}><option value="">{cats.loading?tx("Cargando categorías…"):tx("Selecciona tu especialidad")}</option>{cats.data?.categories.map(c=><option value={c.id} key={c.id}>{categoryName(c)}</option>)}</select><FieldError message={fields.category_id}/></label>
 <label className="field">{tx("Años de experiencia")}<input name="experience_years" type="number" required min={0} max={60} value={values.experience_years} onChange={e=>update('experience_years',e.target.value)}/><FieldError message={fields.experience_years}/></label>
 <label className="field">{tx("Descripción de tu servicio")}<textarea name="bio" required minLength={10} maxLength={1500} value={values.bio} onChange={e=>update('bio',e.target.value)} placeholder={tx("Cuéntanos qué trabajos realizas y cómo puedes ayudar.")}/><FieldError message={fields.bio}/></label>
 <Button type="button" variant="quiet" onClick={()=>goTo(0)}>{tx("← Volver a mis datos")}</Button>
 </>}
 {register&&(step===1||role==='client')&&<p className="auth-verification-note">{tx("Después del registro recibirás un código para verificar tu correo.")}</p>}
 <Button type="submit" disabled={busy||Boolean(register&&step===1&&(cats.loading||cats.error))}>{busy?tx("Un momento…"):register?(role==='professional'&&step===0?tx("Continuar con mi especialidad"):tx("Crear mi cuenta")):tx("Ingresar")}</Button>
 {adminAccess?<p className="auth-switch"><a href="/ingresar">{tx("Volver al acceso general")}</a></p>:<p className="auth-switch">{register?tx("¿Ya tienes una cuenta? "):tx("¿Aún no tienes cuenta? ")}<a href={register?'/ingresar':'/registro'}>{register?tx("Inicia sesión"):tx("Crea una cuenta")}</a></p>}
 {!register&&!adminAccess&&<a className="text-link auth-admin-link" href="/ingresar-admin">{tx("Acceso de administrador")}</a>}
 </form></div></div>;
}

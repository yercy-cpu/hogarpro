import {goToVerification} from './EmailVerification';
import {destination} from '../lib/authDestination';
export {destination};
import { useI18n } from '../i18n/I18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type User, type Category } from '../lib/api';
import { useResource } from '../lib/hooks';
import { Button, ErrorBox, FieldError } from './UI';
import MobileField, { isMobileNumber } from './MobileField';
import { HomeScenes } from './HomeScenes';
import type { PhotoScene } from '../lib/service-photos';

const signInScenes: readonly PhotoScene[] = ['ingreso','limpieza','electricidad','carpinteria'];

const coverage = [
 {value:'Abancay',label:'Abancay'},
 {value:'Tamburco, Abancay',label:'Tamburco'},
];
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export function Auth({register=false,adminAccess=false}:{register?:boolean;adminAccess?:boolean}) {const {t,tx,categoryName}=useI18n();
 const generalSignIn=!register&&!adminAccess;
 const [role,setRole]=useState<'client'|'professional'>('client'),[step,setStep]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[show,setShow]=useState(false),[fields,setFields]=useState<Record<string,string>>({});
 const [values,setValues]=useState({name:'',email:'',phone:'',password:'',district:'',category_id:'',experience_years:'',bio:''});
 const errorRef=useRef<HTMLDivElement>(null);
 const titleRef=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(error)errorRef.current?.focus();},[error]);
 function goTo(step:number){
  setStep(step);
  requestAnimationFrame(()=>titleRef.current?.focus());
 }
 const cats=useResource<{categories:Category[]}>(register?'/categories':null);
 const update=(key:keyof typeof values,value:string)=>{setValues(v=>({...v,[key]:value}));setFields(v=>({...v,[key]:''}));setError('');};
 const focusFirst=(nextFields:Record<string,string>,order:string[])=>{
  const first=order.find(k=>nextFields[k]);
  if(!first)return;
  const ids:Record<string,string>={name:'auth-name',email:'auth-email',password:'auth-password',phone:'register-phone',district:'auth-district',category_id:'auth-category',experience_years:'auth-experience',bio:'auth-bio'};
  document.getElementById(ids[first])?.focus();
 };
 function validateStep():Record<string,string>{
  const next:Record<string,string>={};
  if(step===0){
   if(register&&values.name.trim().length<3)next.name=values.name.trim()?tx('Ingresa al menos 3 caracteres.'):tx('Completa este campo.');
   const emailTrimmed=values.email.trim();
   if(!emailTrimmed)next.email=tx('Completa este campo.');
   else if(!isEmail(emailTrimmed))next.email=tx('Ingresa un correo válido.');
   if(!values.password)next.password=tx('Completa este campo.');
   else if(register&&(values.password.length<8||values.password.length>72))next.password=tx('Usa una contraseña de 8 a 72 caracteres.');
   if(register){
    if(!values.phone)next.phone=tx('Completa este campo.');
    else if(!isMobileNumber(values.phone))next.phone=tx('Ingresa un celular peruano válido de 9 dígitos que inicie con 9.');
    if(!values.district)next.district=tx('Selecciona tu zona.');
   }
  }else if(register&&step===1){
   if(!values.category_id)next.category_id=tx('Selecciona tu especialidad.');
   const expStr=values.experience_years.trim();
   const exp=Number(expStr);
   if(!expStr)next.experience_years=tx('Completa este campo.');
   else if(!Number.isInteger(exp)||exp<0||exp>60)next.experience_years=tx('Ingresa un número entre 0 y 60.');
   if(values.bio.trim().length<10)next.bio=values.bio.trim()?tx('Describe tu trabajo con al menos 10 caracteres.'):tx('Completa este campo.');
  }
  return next;
 }
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  setError('');
  const nextFields=validateStep();
  if(Object.keys(nextFields).length){
   setFields(nextFields);
   focusFirst(nextFields,['name','email','password','phone','district','category_id','experience_years','bio']);
   return;
  }
  if(register&&role==='professional'&&step===0){goTo(1);return;}
  setBusy(true);
  try{
   const body=register?{...values,role,category_id:values.category_id?Number(values.category_id):undefined,experience_years:role==='professional'?Number(values.experience_years):undefined,bio:role==='professional'?values.bio:undefined}:{email:values.email,password:values.password,access:adminAccess?"admin":undefined};
   const result=await api<{user:User}|Parameters<typeof goToVerification>[0]>(register?'/auth/register':'/auth/login',{method:'POST',body});
   if('pending' in result)goToVerification(result);else window.location.assign(destination(result.user));
  }catch(e){
   setError((e as Error).message);
   if(e instanceof ApiError){
    setFields(e.fields);
    if(register&&Object.keys(e.fields).some(k=>['name','email','phone','password','district'].includes(k)))setStep(0);
   }
  }finally{setBusy(false);}
 }
 return <div className={`auth-layout auth-entry ${register?'auth-register':'auth-signin'} ${register&&step===1?'auth-step-2':''} ${adminAccess?'':'auth-editorial'}`}>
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
    {register&&role==='professional'&&<p className="auth-step-indicator" aria-current="step">{tx('Paso {0} de 2',{0:step+1})}</p>}
    <h1 ref={titleRef} tabIndex={-1}>{generalSignIn?t('home.signInTitle'):tx(adminAccess?'Acceso de administrador':step?'Cuéntanos sobre tu trabajo':'Crea tu cuenta')}</h1>
    <p>{generalSignIn?t('home.signInBody'):tx(adminAccess?'Esta sección requiere una cuenta administradora.':step?'Completa tu perfil para recibir solicitudes de clientes.':'Elige cómo quieres usar HogarPro.')}</p>
   </div>
   <form noValidate onSubmit={submit} className="form-stack">
 {error&&<div ref={errorRef} tabIndex={-1}><ErrorBox message={error}/></div>}
 {register&&step===0&&<fieldset style={{border:0,padding:0,margin:0}}><legend style={{fontSize:15,fontWeight:600,marginBottom:10}}>{tx("Quiero usar HogarPro como")}</legend><div className="role-choices"><label className="role-option"><input type="radio" name="role" checked={role==='client'} onChange={()=>setRole('client')}/><span className="role-option-text"><span>{tx("Cliente")}</span><small>{tx("Busca y contrata servicios para tu hogar.")}</small></span></label><label className="role-option"><input type="radio" name="role" checked={role==='professional'} onChange={()=>setRole('professional')}/><span className="role-option-text"><span>{tx("Profesional")}</span><small>{tx("Ofrece tus servicios y recibe solicitudes.")}</small></span></label></div></fieldset>}
 {step===0&&<fieldset className="auth-field-group">{register&&<legend>{tx('Datos de cuenta')}</legend>}
 {register&&<label className="field">{tx("Nombre completo")}<input id="auth-name" name="name" autoComplete="name" value={values.name} aria-invalid={Boolean(fields.name)} aria-describedby={fields.name?'auth-name-error':undefined} onChange={e=>update('name',e.target.value)} maxLength={100} placeholder={tx("Tu nombre y apellidos")}/><FieldError id="auth-name-error" message={fields.name}/></label>}
 <label className="field">{tx("Correo electrónico")}<input id="auth-email" name="email" type="email" autoComplete="email" maxLength={190} value={values.email} aria-invalid={Boolean(fields.email)} aria-describedby={fields.email?'auth-email-error':undefined} onChange={e=>update('email',e.target.value)} placeholder="nombre@correo.com"/><FieldError id="auth-email-error" message={fields.email}/></label>
 <label className="field">{tx("Contraseña")}<div className="password-wrap"><input id="auth-password" name="password" type={show?'text':'password'} autoComplete={register?'new-password':'current-password'} maxLength={72} value={values.password} aria-invalid={Boolean(fields.password)} aria-describedby={register?(fields.password?'auth-password-help auth-password-error':'auth-password-help'):(fields.password?'auth-password-error':undefined)} onChange={e=>update('password',e.target.value)} placeholder={register?tx("Al menos 8 caracteres"):tx("Ingresa tu contraseña")}/><button type="button" aria-controls="auth-password" aria-label={show?tx("Ocultar contraseña"):tx("Mostrar contraseña")} onClick={()=>setShow(!show)}>{show?tx("Ocultar"):tx("Mostrar")}</button></div><FieldError id="auth-password-error" message={fields.password}/>{register&&<small id="auth-password-help">{tx("Usa una contraseña de 8 a 72 caracteres.")}</small>}</label>
 </fieldset>}
 {register&&step===0&&<fieldset className="auth-field-group">
  <legend>{tx('Datos de contacto')}</legend>
  <MobileField id="register-phone" value={values.phone} onChange={phone=>update('phone',phone)} error={fields.phone}/>
  <label className="field">{tx('Distrito y ciudad')}<select id="auth-district" name="district" value={values.district} aria-invalid={Boolean(fields.district)} aria-describedby={fields.district?'register-district-error':undefined} onChange={e=>update('district',e.target.value)}>
   <option value="">{tx('Selecciona tu zona')}</option>{coverage.map(area=><option key={area.value} value={area.value}>{area.label}</option>)}
  </select><FieldError id="register-district-error" message={fields.district}/></label>
 </fieldset>}
 {register&&step===1&&<>
 {cats.error&&<ErrorBox message={cats.error.message} retry={cats.retry}/>}
 <p className="auth-required-note"><small>{tx('Los campos con * son obligatorios.')}</small></p>
 <label className="field"><span>{tx("Especialidad")}<span className="required-mark" aria-hidden="true">*</span></span><select id="auth-category" name="category_id" value={values.category_id} aria-invalid={Boolean(fields.category_id)} aria-describedby={fields.category_id?'auth-category-error':undefined} onChange={e=>update('category_id',e.target.value)} disabled={cats.loading}><option value="">{cats.loading?tx("Cargando categorías…"):tx("Selecciona tu especialidad")}</option>{cats.data?.categories.map(c=><option value={c.id} key={c.id}>{categoryName(c)}</option>)}</select><FieldError id="auth-category-error" message={fields.category_id}/></label>
 <label className="field"><span>{tx("Años de experiencia")}<span className="required-mark" aria-hidden="true">*</span></span><input id="auth-experience" name="experience_years" type="number" inputMode="numeric" min={0} max={60} value={values.experience_years} placeholder={tx('Ej. 3 (usa 0 si estás empezando)')} aria-invalid={Boolean(fields.experience_years)} aria-describedby={fields.experience_years?'auth-experience-error':undefined} onChange={e=>update('experience_years',e.target.value)}/><FieldError id="auth-experience-error" message={fields.experience_years}/></label>
 <label className="field"><span>{tx("Descripción de tu servicio")}<span className="required-mark" aria-hidden="true">*</span></span><textarea id="auth-bio" name="bio" maxLength={1500} value={values.bio} aria-invalid={Boolean(fields.bio)} aria-describedby={fields.bio?'auth-bio-help auth-bio-error':'auth-bio-help'} onChange={e=>update('bio',e.target.value)} placeholder={tx("Cuéntanos qué trabajos realizas y cómo puedes ayudar.")}/><div className="field-meta-row" id="auth-bio-help"><small>{tx('Mínimo 10 caracteres. Indica qué trabajos realizas y tu experiencia.')}</small><small className="char-counter" aria-live="polite">{tx('{0} / 1500 caracteres',{0:values.bio.length})}</small></div><FieldError id="auth-bio-error" message={fields.bio}/></label>
 </>}
 {register&&(step===1||role==='client')&&<p className="auth-verification-note">{tx("Después del registro recibirás un código para verificar tu correo.")}</p>}
 {register&&step===1?<div className="auth-step-buttons">
  <Button type="button" variant="quiet" onClick={()=>goTo(0)}>{tx("← Volver a mis datos")}</Button>
  <Button type="submit" disabled={busy||Boolean(cats.loading||cats.error)}>{busy?tx("Un momento…"):tx("Crear mi cuenta")}</Button>
 </div>:<Button type="submit" disabled={busy}>{busy?tx("Un momento…"):register?(role==='professional'&&step===0?tx("Continuar con mi especialidad"):tx("Crear mi cuenta")):tx("Ingresar")}</Button>}
 {adminAccess?<p className="auth-switch"><a href="/ingresar">{tx("Volver al acceso general")}</a></p>:register?<div className="auth-footer-links"><p className="auth-switch">{tx("¿Ya tienes una cuenta? ")}<a href="/ingresar">{tx("Inicia sesión")}</a></p><a className="text-link auth-cancel-link" href="/">{tx("Cancelar y volver al inicio")}</a></div>:<p className="auth-switch">{tx("¿Aún no tienes cuenta? ")}<a href="/registro">{tx("Crea una cuenta")}</a></p>}
 {!register&&!adminAccess&&<p className="auth-switch"><a href="/recuperar-contrasena">{tx("¿Olvidaste tu contraseña?")}</a></p>}
 </form></div></div>;
}

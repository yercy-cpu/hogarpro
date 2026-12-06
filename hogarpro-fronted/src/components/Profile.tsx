import { ProfessionalCredentials } from './Credentials';
import { LanguageSelector, useI18n } from '../i18n/I18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type Category, type Professional, type ProfileExtras, type User } from '../lib/api';
import { useResource } from '../lib/hooks';
import { Avatar, Breadcrumbs, Button, ErrorBox, FieldError } from './UI';
import MobileField, { editableMobileNumber, isMobileNumber } from './MobileField';
import ThemeToggle from './ThemeToggle';
import AccessibilityToggle from './AccessibilityToggle';

function readPhoto(file: File): Promise<string> {
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(reader.error);
  reader.readAsDataURL(file);
 });
}

export function Profile({user}:{user:User}){
 const {t,tx,categoryName}=useI18n();
 const professional=user.role==='professional';
 const client=user.role==='client';
 const administrator=user.role==='admin';
 const extras=useResource<ProfileExtras>(administrator?null:'/me/profile-extras');
 const specialty=useResource<{professional:Professional}>(professional?'/professionals/'+user.id:null);
 const allCategories=useResource<{categories:Category[]}>(professional?'/categories':null);
 const [saved,setSaved]=useState({name:user.name,phone:editableMobileNumber(user.phone),district:user.district,bio:user.bio||'',experience_years:user.experience_years||0});
 const [savedCategoryIds,setSavedCategoryIds]=useState<number[]>([]);
 const [selectedCategories,setSelectedCategories]=useState<number[]>([]);
 const [categoriesReady,setCategoriesReady]=useState(false);
 const [v,setV]=useState(saved),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(''),[fields,setFields]=useState<Record<string,string>>({});
 const [address,setAddress]=useState<string>(),[storedAddress,setStoredAddress]=useState<string>();
 const [photo,setPhoto]=useState<string|null>(),[storedPhoto,setStoredPhoto]=useState<boolean>(),[photoVersion,setPhotoVersion]=useState(0);
 const [reading,setReading]=useState(false);
 const [available,setAvailable]=useState(Boolean(user.available)),[savingAvailability,setSavingAvailability]=useState(false),[availabilityError,setAvailabilityError]=useState('');
 const fileInput=useRef<HTMLInputElement>(null);
 const fileSequence=useRef(0);
 useEffect(()=>{
  if(!professional||categoriesReady||!specialty.data?.professional.categories)return;
  const ids=specialty.data.professional.categories.map(c=>c.id).sort((a,b)=>a-b);
  setSavedCategoryIds(ids);
  setSelectedCategories(ids);
  setCategoriesReady(true);
 },[professional,categoriesReady,specialty.data]);
 const savedAddress=storedAddress??extras.data?.service_address??'';
 const hasPhoto=storedPhoto??extras.data?.has_photo??false;
 const photoSrc=photo===undefined?(hasPhoto?'/api/me/photo?v='+photoVersion:undefined):photo??undefined;
 const categoriesChanged=professional&&categoriesReady&&(selectedCategories.length!==savedCategoryIds.length||selectedCategories.some((id,idx)=>id!==savedCategoryIds[idx]));
 const changed=(Object.keys(v) as (keyof typeof v)[]).some(key=>v[key]!==saved[key])||photo!==undefined||(address!==undefined&&address!==savedAddress)||categoriesChanged;
 const valid=v.name.trim().length>=3&&isMobileNumber(v.phone)&&v.district.trim().length>=3&&(!professional||(v.bio.trim().length>=10&&Number.isInteger(v.experience_years)&&v.experience_years>=0&&v.experience_years<=60&&(!categoriesReady||selectedCategories.length>=1)));
 const clearFeedback=(key:string)=>{setSuccess('');setError('');setFields(current=>({...current,[key]:''}));};
 function validateFields():Record<string,string>{
  const next:Record<string,string>={};
  if(v.name.trim().length<3)next.name=v.name.trim()?tx('Ingresa al menos 3 caracteres.'):tx('Completa este campo.');
  if(!v.phone)next.phone=tx('Completa este campo.');
  else if(!isMobileNumber(v.phone))next.phone=tx('Ingresa un celular peruano válido de 9 dígitos que inicie con 9.');
  if(v.district.trim().length<3)next.district=v.district.trim()?tx('Ingresa al menos 3 caracteres.'):tx('Completa este campo.');
  if(client&&address!==undefined&&address.trim().length>0&&address.trim().length<5)next.service_address=tx('Ingresa al menos 5 caracteres.');
  if(professional){
   if(categoriesReady&&!selectedCategories.length)next.category_ids=tx('Elige al menos una especialidad.');
   if(!Number.isInteger(v.experience_years)||v.experience_years<0||v.experience_years>60)next.experience_years=tx('Revisa el valor ingresado.');
   if(v.bio.trim().length<10)next.bio=v.bio.trim()?tx('Describe tu trabajo con al menos 10 caracteres.'):tx('Completa este campo.');
  }
  return next;
 }
 function update(key:keyof typeof v,value:string|number){setV(current=>({...current,[key]:value}));clearFeedback(key);}
 async function choosePhoto(file?:File){
  if(!file)return;
  const sequence=++fileSequence.current;
  clearFeedback('photo');
  setReading(false);
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>1024*1024){
   setFields(current=>({...current,photo:tx('Elige una foto JPG, PNG o WebP de hasta 1 MB.')}));
   return;
  }
  setReading(true);
  try{
   const image=await readPhoto(file);
   if(sequence===fileSequence.current)setPhoto(image);
  }catch{
   if(sequence===fileSequence.current)setFields(current=>({...current,photo:tx('No se pudo leer la foto.')}));
  }finally{if(sequence===fileSequence.current)setReading(false);}
 }
 function removePhoto(){
  fileSequence.current+=1;
  setReading(false);
  setPhoto(hasPhoto?null:undefined);
  clearFeedback('photo');
 }
 function resetChanges(){
  fileSequence.current+=1;
  setReading(false);
  setV(saved);
  setSelectedCategories(savedCategoryIds);
  setAddress(undefined);
  setPhoto(undefined);
  if(fileInput.current)fileInput.current.value='';
  setFields({});
  setError('');
  setSuccess('');
 }
 async function toggleAvailability(){
  setSavingAvailability(true);
  setAvailabilityError('');
  try{
   const result=await api<{available:boolean}>('/me/availability',{method:'PATCH',body:{available:!available}});
   setAvailable(result.available);
  }catch(error){setAvailabilityError((error as Error).message);}
  finally{setSavingAvailability(false);}
 }
 async function submit(event:FormEvent){
  event.preventDefault();
  if(busy||reading||!changed)return;
  const nextFields=validateFields();
  if(!valid||Object.keys(nextFields).length){
   setFields(nextFields);
   setError(tx('Revisa los campos y vuelve a intentarlo.'));
   const first=['name','phone','district','service_address','experience_years','bio'].find(k=>nextFields[k]);
   if(first)document.getElementById('profile-'+first)?.focus();
   return;
  }
  setBusy(true);setError('');setSuccess('');
  try{
   await api('/me',{method:'PUT',visualFeedback:false,body:{...v,bio:professional?v.bio:undefined,experience_years:professional?v.experience_years:undefined,category_ids:professional&&categoriesReady?selectedCategories:undefined,service_address:client?address:undefined,photo}});
   setSaved(v);
   if(professional&&categoriesReady){setSavedCategoryIds([...selectedCategories].sort((a,b)=>a-b));specialty.retry();}
   if(address!==undefined){setStoredAddress(address.trim());setAddress(undefined);}
   if(photo!==undefined){setStoredPhoto(Boolean(photo));setPhoto(undefined);setPhotoVersion(value=>value+1);}
   setFields({});setSuccess('Tu perfil se guardó correctamente.');
  }catch(error){setError((error as Error).message);if(error instanceof ApiError)setFields(error.fields);}
  finally{setBusy(false);}
 }
 const title=tx(professional?'Mi perfil profesional':administrator?'Mi perfil de administrador':'Mis datos personales');
 return <div className="account-profile">
  <Breadcrumbs items={[{label:t(professional?'nav.panel':'nav.home'),href:administrator?'/admin':professional?'/panel-profesional':'/'},{label:title}]} />
  <div className="page-head"><p className="eyebrow">{tx('MI CUENTA')}</p><h1>{title}</h1><p>{tx(administrator?'Actualiza los datos de tu cuenta administrativa.':'Mantén tus datos actualizados para coordinar tus servicios.')}</p></div>
  {!administrator&&<nav aria-label={title} className="profile-section-links">
   <a className="chip" href="#datos-perfil">{tx(professional?'Datos de contacto':'Datos personales')}</a>
   {client?<><a className="chip" href="#direccion-perfil">{tx('Dirección de servicio')}</a><a className="chip" href="#preferencias-perfil">{tx('Preferencias')}</a></>:<>
    <a className="chip" href="#experiencia-perfil">{tx('Información profesional')}</a><a className="chip" href="#disponibilidad-perfil">{tx('Disponibilidad')}</a><a className="chip" href="#documentos-perfil">{tx('Documentos de verificación')}</a>
   </>}
  </nav>}
  <form className="card account-profile-form form-stack" noValidate onSubmit={submit}>
   <div className="account-identity">
    <Avatar name={saved.name} src={photoSrc}/>
    <div><h2>{saved.name}</h2><p>{user.email}</p>{!administrator&&<div className="profile-photo-actions">
     <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>{void choosePhoto(e.target.files?.[0]);e.target.value='';}}/>
     <Button type="button" variant="outline" disabled={busy||reading} onClick={()=>fileInput.current?.click()}>{tx(photoSrc?'Cambiar foto':'Cargar foto')}</Button>
     {photoSrc&&<Button type="button" variant="quiet" disabled={busy} onClick={removePhoto}>{tx('Quitar foto')}</Button>}
     <FieldError message={fields.photo}/>
    </div>}</div>
    <span className="badge">{tx(professional?'Profesional':administrator?'Administrador':'Cliente')}</span>
   </div>
   {!administrator&&extras.error&&<ErrorBox message={extras.error.message} retry={extras.retry}/>}
   {error&&<ErrorBox message={error}/>}
   <fieldset className="account-fields" id="datos-perfil">
    <legend>{tx(client?'Datos personales':'Datos de contacto')}</legend>
    <label className="field">{tx('Nombre completo')}<input id="profile-name" name="name" maxLength={100} autoComplete="name" value={v.name} aria-invalid={Boolean(fields.name)} aria-describedby={fields.name?'profile-name-error':undefined} onChange={e=>update('name',e.target.value)}/><FieldError id="profile-name-error" message={fields.name}/></label>
    <MobileField id="profile-phone" value={v.phone} onChange={phone=>update('phone',phone)} error={fields.phone}/>
    <label className="field">{tx('Distrito y ciudad')}<input id="profile-district" maxLength={100} value={v.district} aria-invalid={Boolean(fields.district)} aria-describedby={fields.district?'profile-district-error':undefined} onChange={e=>update('district',e.target.value)}/><FieldError id="profile-district-error" message={fields.district}/></label>
   </fieldset>
   {client&&<fieldset className="account-fields" id="direccion-perfil"><legend>{tx('Dirección de servicio')}</legend>
    <label className="field account-bio">{tx('Dirección habitual')} <small>{tx('Opcional')}</small>
     <input id="profile-service_address" name="service_address" maxLength={200} autoComplete="street-address" value={address??savedAddress} disabled={extras.loading} aria-invalid={Boolean(fields.service_address)} aria-describedby={fields.service_address?'profile-address-help profile-service_address-error':'profile-address-help'} onChange={e=>{setAddress(e.target.value);clearFeedback('service_address');}}/>
     <small id="profile-address-help">{tx('Puedes reutilizarla y editarla al solicitar un servicio.')}</small>
     <FieldError id="profile-service_address-error" message={fields.service_address}/>
    </label>
   </fieldset>}
   {professional&&<fieldset className="account-fields" id="experiencia-perfil"><legend>{tx('Información profesional')}</legend>
    <div className="field"><strong>{tx('Especialidad')}</strong><p>{specialty.data?.professional.categories.map(categoryName).join(' · ')||'—'}</p></div>
    {allCategories.data?.categories&&<fieldset className="category-checklist"><legend>{tx('Especialidades que atiendes')}</legend>{allCategories.data.categories.map(c=>{const checked=selectedCategories.includes(c.id);return <label className="category-check-option" key={c.id}><input type="checkbox" checked={checked} onChange={()=>{const next=checked?selectedCategories.filter(id=>id!==c.id):[...selectedCategories,c.id];setSelectedCategories(next.sort((a,b)=>a-b));clearFeedback('category_ids');if(!next.length)setFields(f=>({...f,category_ids:tx('Elige al menos una especialidad.')}));}}/><span>{categoryName(c)}</span></label>;})}<FieldError message={fields.category_ids}/></fieldset>}
    <label className="field">{tx('Años de experiencia')}<input id="profile-experience_years" type="number" min={0} max={60} value={v.experience_years} aria-invalid={Boolean(fields.experience_years)} aria-describedby={fields.experience_years?'profile-experience_years-error':undefined} onChange={e=>update('experience_years',Number(e.target.value))}/><FieldError id="profile-experience_years-error" message={fields.experience_years}/></label>
    <label className="field account-bio">{tx('Descripción de tu servicio')}<textarea id="profile-bio" maxLength={1500} value={v.bio} aria-invalid={Boolean(fields.bio)} aria-describedby={fields.bio?'profile-bio-error':undefined} onChange={e=>update('bio',e.target.value)}/><FieldError id="profile-bio-error" message={fields.bio}/></label>
   </fieldset>}
   <div className="account-actions"><Button type="button" variant="outline" disabled={busy||reading||!changed} onClick={resetChanges}>{tx('Cancelar cambios')}</Button><Button type="submit" disabled={busy||reading||!changed}>{busy?tx('Guardando…'):tx('Guardar cambios')}</Button>{success&&<p className="profile-saved" role="status">{tx(success)}</p>}</div>
  </form>
  {client&&<section className="card profile-preferences" id="preferencias-perfil"><h2>{tx('Preferencias')}</h2><div className="profile-preference-controls"><LanguageSelector/><ThemeToggle/><AccessibilityToggle/></div></section>}
  {professional&&<><section className="card profile-preferences" id="disponibilidad-perfil">
   <h2>{tx('Disponibilidad')}</h2>
   {availabilityError&&<ErrorBox message={availabilityError}/>}
   <div className="profile-preference-controls"><Button type="button" variant="outline" role="switch" aria-checked={available} aria-label={tx('Disponibilidad para recibir solicitudes')} disabled={savingAvailability} onClick={toggleAvailability}>{tx(available?'Disponible':'No disponible')}</Button><a className="text-link" href="/agenda#horarios">{tx('Ajustar mis horarios')}</a></div>
  </section><div id="documentos-perfil"><ProfessionalCredentials/></div></>}
 </div>;
}

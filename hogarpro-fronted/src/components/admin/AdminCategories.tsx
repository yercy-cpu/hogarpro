import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '../../lib/api';
import {useI18n} from '../../i18n/I18n';
import {Button,ErrorBox,FieldError} from '../UI';

type Category={id:number;name:string;description:string;enabled:boolean};
export default function CategoryEditor({category,onSaved}:{category?:Category;onSaved?:()=>void}){
 const {tx}=useI18n();
 const [open,setOpen]=useState(false);
 const [name,setName]=useState(category?.name??'');
 const [description,setDescription]=useState(category?.description??'');
 const [enabled,setEnabled]=useState(category?.enabled??true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [saved,setSaved]=useState(false);
 const [fields,setFields]=useState<{name?:string;description?:string}>({});
 const dialogRef=useRef<HTMLDialogElement>(null);
 const nameRef=useRef<HTMLInputElement>(null);
 const descRef=useRef<HTMLTextAreaElement>(null);
 const idSuffix=category?String(category.id):'new';
 const slug=name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 useEffect(()=>{
  if(!open)return;
  const dialog=dialogRef.current;
  if(dialog&&!dialog.open&&typeof dialog.showModal==='function')dialog.showModal();
  nameRef.current?.focus();
 },[open]);
 function resetForm(){
  setName(category?.name??'');
  setDescription(category?.description??'');
  setEnabled(category?.enabled??true);
  setError('');
  setFields({});
 }
 function openModal(){
  resetForm();
  setSaved(false);
  setOpen(true);
 }
 function closeModal(){
  if(busy)return;
  dialogRef.current?.close?.();
  setOpen(false);
  resetForm();
 }
 async function save(event:FormEvent){
  event.preventDefault();
  if(busy)return;
  const nextFields:{name?:string;description?:string}={};
  if(name.trim().length<2||(!category&&!slug))nextFields.name=tx('Ingresa un nombre válido de al menos 2 caracteres.');
  if(description.trim().length<3)nextFields.description=tx('Ingresa una descripción de al menos 3 caracteres.');
  if(nextFields.name||nextFields.description){
   setFields(nextFields);
   if(nextFields.name)nameRef.current?.focus();
   else descRef.current?.focus();
   return;
  }
  setError('');setSaved(false);setFields({});setBusy(true);
  try{
   await api('/admin/categories'+(category?'/'+category.id:''),{method:category?'PATCH':'POST',body:{name,description,enabled,...(!category&&{slug})}});
   setSaved(true);
   dialogRef.current?.close?.();
   setOpen(false);
   resetForm();
   onSaved?.();
  }catch(problem){setError((problem as Error).message);}
  finally{setBusy(false);}
 }
 return <>
  <div className={category?'category-edit-inline':'admin-category-actions'}>
   <Button type="button" variant={category?'outline':'primary'} onClick={openModal}>{tx(category?'Editar categoría':'Agregar categoría')}</Button>
   {saved&&!category&&<p className="notice success" role="status">{tx('Categoría guardada.')}</p>}
  </div>
  <dialog ref={dialogRef} className="confirmation-dialog category-dialog" aria-labelledby={`cat-dialog-title-${idSuffix}`} onCancel={event=>{event.preventDefault();closeModal();}}>
   {open&&<>
    <h2 id={`cat-dialog-title-${idSuffix}`}>{tx(category?'Editar categoría':'Agregar categoría')}</h2>
    <form className="form-stack credential-form" noValidate onSubmit={save}>
     <label className="field">{tx('Nombre')} *
      <input ref={nameRef} id={`cat-name-${idSuffix}`} maxLength={80} value={name}
       aria-invalid={Boolean(fields.name)} aria-describedby={fields.name?`cat-name-help-${idSuffix} cat-name-err-${idSuffix}`:`cat-name-help-${idSuffix}`}
       onChange={event=>{setName(event.target.value);setFields(f=>({...f,name:undefined}));}}/>
      <small id={`cat-name-help-${idSuffix}`}>{tx('Campo obligatorio (mínimo 2 caracteres).')}</small>
      <FieldError id={`cat-name-err-${idSuffix}`} message={fields.name}/>
     </label>
     <label className="field">{tx('Descripción')} *
      <textarea ref={descRef} id={`cat-desc-${idSuffix}`} maxLength={150} value={description}
       aria-invalid={Boolean(fields.description)} aria-describedby={fields.description?`cat-desc-help-${idSuffix} cat-desc-err-${idSuffix}`:`cat-desc-help-${idSuffix}`}
       onChange={event=>{setDescription(event.target.value);setFields(f=>({...f,description:undefined}));}}/>
      <small id={`cat-desc-help-${idSuffix}`}>{tx('Campo obligatorio (mínimo 3 caracteres).')}</small>
      <FieldError id={`cat-desc-err-${idSuffix}`} message={fields.description}/>
     </label>
     <label className="radio-row"><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>{tx('Disponible para nuevas solicitudes')}</label>
     {error&&<ErrorBox message={error}/>}
     <div className="dialog-actions">
      <Button type="button" variant="outline" disabled={busy} onClick={closeModal}>{tx('Cancelar')}</Button>
      <Button type="submit" disabled={busy}>{tx(category?'Guardar cambios':'Crear categoría')}</Button>
     </div>
    </form>
   </>}
  </dialog>
 </>;
}

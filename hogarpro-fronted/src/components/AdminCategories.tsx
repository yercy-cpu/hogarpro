import {useState,type FormEvent} from 'react';
import {api} from '../lib/api';
import {useI18n} from '../i18n/I18n';
import {Button,ErrorBox} from './UI';

type Category={id:number;name:string;description:string;enabled:boolean};
export default function CategoryEditor({category,onSaved}:{category?:Category;onSaved?:()=>void}){
 const {tx}=useI18n();
 const [name,setName]=useState(category?.name??'');
 const [description,setDescription]=useState(category?.description??'');
 const [enabled,setEnabled]=useState(category?.enabled??true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [saved,setSaved]=useState(false);
 const slug=name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 async function save(event:FormEvent){
  event.preventDefault();
  if(busy||(!category&&!slug))return;
  setError('');setSaved(false);setBusy(true);
  try{
   await api('/admin/categories'+(category?'/'+category.id:''),{method:category?'PATCH':'POST',body:{name,description,enabled,...(!category&&{slug})}});
   setSaved(true);
   if(!category){setName('');setDescription('');setEnabled(true);}
   onSaved?.();
  }catch(problem){setError((problem as Error).message);}
  finally{setBusy(false);}
 }
 return <details className={category?'category-edit-inline':'card credential-panel'}>
  <summary>{tx(category?'Editar categoría':'Agregar categoría')}</summary>
  <form className="form-stack credential-form" onSubmit={save}>
   <label className="field">{tx('Nombre')}<input required minLength={2} maxLength={80} value={name} onChange={event=>setName(event.target.value)}/></label>
   <label className="field">{tx('Descripción')}<textarea required minLength={3} maxLength={150} value={description} onChange={event=>setDescription(event.target.value)}/></label>
   <label className="radio-row"><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>{tx('Disponible para nuevas solicitudes')}</label>
   {error&&<ErrorBox message={error}/>}
   {saved&&<p className="notice success" role="status">{tx('Categoría guardada.')}</p>}
   <Button type="submit" disabled={busy||(!category&&!slug)}>{tx('Guardar cambios')}</Button>
  </form>
 </details>;
}

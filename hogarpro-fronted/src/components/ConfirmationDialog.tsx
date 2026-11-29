import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/I18n';
import { Button } from './UI';

export function ConfirmationDialog({message,confirmLabel,onAnswer}:{message:string;confirmLabel:string;onAnswer:(answer:boolean)=>void}){
 const {tx}=useI18n();const titleId=useId(),descriptionId=useId();
 const dialog=useRef<HTMLDialogElement>(null),cancelButton=useRef<HTMLButtonElement>(null),answered=useRef(false);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  const element=dialog.current;if(!element)return;
  element.showModal();cancelButton.current?.focus();
  return()=>{element.close();if(previous?.isConnected)previous.focus();};
 },[]);
 function answer(value:boolean){if(answered.current)return;answered.current=true;onAnswer(value);}
 const content=<dialog ref={dialog} className="dialog confirmation-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
  onCancel={event=>{event.preventDefault();answer(false);}}>
  <p className="confirmation-brand">{tx('HogarPro')}</p>
  <h2 id={titleId}>{tx(confirmLabel)}</h2><p id={descriptionId}>{tx(message)}</p>
  <div className="dialog-actions"><button ref={cancelButton} type="button" className="btn btn-outline" onClick={()=>answer(false)}>{tx('Volver sin cambios')}</button><Button type="button" onClick={()=>answer(true)}>{tx(confirmLabel)}</Button></div>
 </dialog>;
 return typeof document==='undefined'?content:createPortal(content,document.body);
}

// One pending decision per view. Closing/unmounting never performs the operation.
export function useConfirmation(){
 const [pending,setPending]=useState<{message:string;label:string}|null>(null);
 const resolve=useRef<((answer:boolean)=>void)|null>(null);
 useEffect(()=>()=>{resolve.current?.(false);resolve.current=null;},[]);
 function ask(message:string,label:string):Promise<boolean>{
  resolve.current?.(false);
  return new Promise(answer=>{resolve.current=answer;setPending({message,label});});
 }
 function settle(answer:boolean){const callback=resolve.current;resolve.current=null;setPending(null);callback?.(answer);}
 return {ask,confirmation:pending?<ConfirmationDialog message={pending.message} confirmLabel={pending.label} onAnswer={settle}/>:null};
}

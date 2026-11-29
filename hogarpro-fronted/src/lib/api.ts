import { emitFeedback, getFeedbackPreferences } from './multimodal';
import { formatDate, formatTime, formatAppointment, type Language } from '../i18n/format';
import { tx, getLanguage } from '../i18n/messages';
export type RecognitionLevel = 'verified'|'featured'|'expert'|null;
export interface Category { id:number; name:string; slug:string; description?:string }
export interface User { id:number; name:string; email:string; phone:string; role:'client'|'professional'|'admin'; district:string; bio?:string; experience_years?:number; available?:boolean; rating?:number; review_count?:number; approved_credentials?:number; recognition_level?:RecognitionLevel }
export interface Professional { id:number; name:string; district:string; bio:string; experience_years:number; available:boolean; rating:number; review_count:number; approved_credentials?:number; recognition_level?:RecognitionLevel; categories:Category[]; has_photo?:boolean }
export interface AppNotification { id:number; request_id:number|null; kind:'request'|'quote'|'status'|'review'|'message'|'credential'|'incident'|'system'; title:string; body:string; link:string; is_read:boolean; created_at:string }
export interface RequestMessage { id:number; request_id:number; sender_id:number; sender_name:string; sender_role:'client'|'professional'|'admin'; body:string; read_at:string|null; created_at:string }
export interface ConversationSummary { request_id:number; status:RequestStatus; category_name:string; counterparty_id:number; counterparty_name:string; counterparty_role:'client'|'professional'; counterparty_has_photo:boolean; last_message:string|null; last_message_at:string|null; last_sender_id:number|null; unread_count:number; updated_at:string }
export interface ProfileExtras {service_address:string;has_photo:boolean}
export type RequestStatus = 'pending'|'accepted'|'rejected'|'cancelled'|'completed'|'quoted'|'contracted'|'en_route'|'arrived'|'in_progress'|'awaiting_confirmation';
export interface Quote {id:number;amount:number;scope:string;conditions:string;starts_at:string;ends_at:string;status:'pending'|'accepted'|'rejected'|'superseded'}
export interface Review {id:number;rating:number;comment:string;client_name?:string;created_at:string}
export interface ServiceRequest { has_review?:0|1; updated_at?:string; booking_start?:string|null;booking_end?:string|null;quotes?:Quote[];review?:Review|null; id:number; client_id:number; professional_id:number; category_id:number; description:string; address:string; district:string; reference:string; preferred_when:'soon'|'scheduled'; preferred_date:string|null; preferred_time:string|null; status:RequestStatus; created_at:string; category_name:string; client_name:string; professional_name:string; client_phone:string; professional_phone:string; events?:{id:number;status:RequestStatus;note:string;created_at:string;actor_name:string}[]; attachments?:{id:number;filename:string;mime_type:string}[] }
export class ApiError extends Error { status:number; fields:Record<string,string>; constructor(status:number,message:string,fields:Record<string,string>={}) {super(message);this.status=status;this.fields=fields;} }
export async function api<T>(path:string,options:{method?:string;body?:unknown;signal?:AbortSignal;feedback?:boolean;visualFeedback?:boolean}={}):Promise<T> {
 const audible=options.feedback??!['GET','HEAD'].includes((options.method||'GET').toUpperCase());
 const notify=(state:string)=>{if(audible&&options.visualFeedback!==false&&!['GET','HEAD'].includes((options.method||'GET').toUpperCase())&&typeof window!=='undefined')window.dispatchEvent(new CustomEvent('hogarpro:action-feedback',{detail:{state,status:(options.body as {status?:string}|undefined)?.status}}));};
 const complete=async()=>{if(!audible)return;const status=(options.body as {status?:string}|undefined)?.status;const state=status==='cancelled'||status==='rejected'?'cancelled':'success';emitFeedback(state);notify(state);if(['/auth/login','/auth/register','/auth/logout'].includes(path)&&getFeedbackPreferences().sound)await new Promise(resolve=>setTimeout(resolve,500));};
 if(audible){emitFeedback('progress');notify('progress');}
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);
 const abort=()=>controller.abort();options.signal?.addEventListener('abort',abort,{once:true});
 try { const response=await fetch('/api'+path,{method:options.method||'GET',credentials:'include',headers:options.body===undefined?{}:{'Content-Type':'application/json'},body:options.body===undefined?undefined:JSON.stringify(options.body),signal:controller.signal});
  if(response.status===204){await complete();return undefined as T;}
  const data=await response.json().catch(()=>({error:'El servidor no devolvió una respuesta válida.'}));if(!response.ok)throw new ApiError(response.status,data.error||'No se pudo completar la operación.',data.fields||{});await complete();return data as T;
 } catch(e) {if(audible&&!options.signal?.aborted)emitFeedback('error');notify('error');if(e instanceof ApiError)throw e;if(options.signal?.aborted)throw e;throw new ApiError(0,'No pudimos conectar con HogarPro. Inténtalo de nuevo en unos momentos.');}
 finally{clearTimeout(timer);options.signal?.removeEventListener('abort',abort);}
}
export const statuses:Record<RequestStatus,string>={pending:'Pendiente de respuesta',accepted:'Aceptada',rejected:'Rechazada',cancelled:'Cancelada',completed:'Finalizada',quoted:'Cotización recibida',contracted:'Contratada',en_route:'En camino',arrived:'Profesional en el domicilio',in_progress:'En ejecución',awaiting_confirmation:'Por confirmar finalización'};
export const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const interfaceLanguage=():Language=>getLanguage();
export const dateTime=(s:string,language:Language=interfaceLanguage())=>{const date=new Date(s.replace(' ','T')+(/Z$|[+-]\d{2}:\d{2}$/.test(s)?'':'Z'));return `${formatDate(date)} · ${formatTime(date,language)}`;};
export const appointment=(r:Pick<ServiceRequest,'booking_start'|'booking_end'|'preferred_when'|'preferred_date'|'preferred_time'>,language:Language=interfaceLanguage())=>{
 if(r.booking_start){const label=formatAppointment(r.booking_start.slice(0,10),r.booking_start.slice(11,16),language);return r.booking_end?label+' – '+formatTime(new Date(r.booking_end.replace(' ','T')+'-05:00'),language):label;}
 return r.preferred_when==='soon'?tx('Lo antes posible',{},language):formatAppointment(r.preferred_date!,r.preferred_time!,language);
};

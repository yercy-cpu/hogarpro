import type { RequestStatus, ServiceRequest } from './api';

export function nextStep(status:RequestStatus,role:'client'|'professional'):string {
 const client:Record<RequestStatus,string>={pending:'El profesional está revisando tu solicitud.',quoted:'Revisa el precio y las condiciones para confirmar tu contratación.',contracted:'Tu horario está reservado. Consulta los detalles de la atención.',accepted:'Coordina los detalles de esta atención anterior con el profesional.',en_route:'El profesional se dirige a tu domicilio.',arrived:'El profesional llegó. La atención comenzará pronto.',in_progress:'El trabajo está en curso.',awaiting_confirmation:'Confirma la finalización si recibiste el servicio.',completed:'Puedes consultar el detalle y compartir tu experiencia.',rejected:'Consulta el motivo y busca otro profesional.',cancelled:'La solicitud se conserva en tu historial.'};
 const professional:Partial<Record<RequestStatus,string>>={pending:'Revisa el problema y prepara tu cotización.',quoted:'En espera de respuesta del cliente',accepted:'Revisa los datos de la atención e inicia el desplazamiento cuando salgas.',completed:'La atención terminó. Consulta los datos y la reseña cuando esté disponible.',rejected:'La solicitud fue rechazada. Puedes consultar el motivo en el historial.',contracted:'Consulta la dirección y el horario antes de iniciar el desplazamiento.',en_route:'Confirma tu llegada al domicilio.',arrived:'Inicia el trabajo cuando comience la atención.',in_progress:'Solicita la confirmación del cliente al terminar.',awaiting_confirmation:'Esperando la confirmación del cliente.'};
 return role==='professional'?professional[status]||client[status]:client[status];
}
export function activeRequest<T extends Pick<ServiceRequest,'status'|'updated_at'|'created_at'>>(requests:T[]):T|undefined {
 const priority:Partial<Record<RequestStatus,number>>={awaiting_confirmation:0,quoted:1,en_route:2,arrived:3,in_progress:4,contracted:5,accepted:6,pending:7};
 return requests.filter(r=>r.status in priority).sort((a,b)=>(priority[a.status]!-priority[b.status]!)||(b.updated_at||b.created_at).localeCompare(a.updated_at||a.created_at))[0];
}

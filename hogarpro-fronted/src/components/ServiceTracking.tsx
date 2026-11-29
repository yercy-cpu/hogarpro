import {useCallback, useEffect, useRef, useState} from 'react';
import type {FeatureGroup, Map as LeafletMap} from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../styles/tracking.css';
import {api, ApiError, type RequestStatus} from '../lib/api';
import {useI18n} from '../i18n/I18n';
import {Button} from './UI';

export type MapPoint = {lat:number;lng:number};
type Position = MapPoint & {accuracy:number|null;updatedAt:string};
type Line = [number,number][];
type Tracking = {status:RequestStatus;destination:MapPoint|null;position:Position|null;routingConfigured:boolean};
const center:MapPoint = {lat:-13.632,lng:-72.879};
const follow = new Set<RequestStatus>(['accepted','contracted','en_route','arrived','in_progress','awaiting_confirmation','completed']);
const pollingStates = new Set<RequestStatus>(['accepted','contracted','en_route']);

function haversineKm(a: MapPoint, b: MapPoint): number {
 const toRad = (deg: number) => (deg * Math.PI) / 180;
 const dLat = toRad(b.lat - a.lat);
 const dLng = toRad(b.lng - a.lng);
 const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
 return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function estimateEtaMinutes(km: number): number {
 return Math.max(2, Math.round((km / 20) * 60));
}

function makeMarkerHtml(kind: 'destination' | 'professional'): string {
 if (kind === 'destination') {
  return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/></svg>';
 }
 return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';
}

function VisitMap({destination,position,line,onPick}:{
 destination:MapPoint|null;position?:Position|null;line?:Line|null;onPick?:(point:MapPoint)=>void;
}){
 const {tx}=useI18n();
 const container=useRef<HTMLDivElement>(null);
 const map=useRef<LeafletMap|null>(null);
 const layers=useRef<FeatureGroup|null>(null);
 const library=useRef<typeof import('leaflet')|null>(null);
 const picker=useRef(onPick);
 const start=useRef(destination||center);
 const fitted=useRef('');
 const [ready,setReady]=useState(false);
 const [error,setError]=useState(false);

 useEffect(()=>{picker.current=onPick;},[onPick]);
 useEffect(()=>{
  let active=true;
  import('leaflet').then(L=>{
   if(!active||!container.current)return;
   const instance=L.map(container.current,{scrollWheelZoom:false}).setView(start.current,15);
   map.current=instance;
   library.current=L;
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
   }).on('tileerror',()=>{if(active)setError(true);}).addTo(instance);
   layers.current=L.featureGroup().addTo(instance);
   instance.on('click',event=>picker.current?.({lat:event.latlng.lat,lng:event.latlng.lng}));
   setReady(true);
  }).catch(()=>{if(active)setError(true);});
  return ()=>{active=false;map.current?.remove();map.current=null;};
 },[]);

 const recenter = useCallback(() => {
  const group = layers.current;
  const instance = map.current;
  if (!instance || !ready) return;
  if (group && group.getLayers().length) {
   instance.fitBounds(group.getBounds(), { padding: [32, 32], maxZoom: 16 });
  } else {
   instance.setView(destination || center, 15);
  }
 }, [destination, ready]);

 useEffect(()=>{
  const L=library.current,group=layers.current,instance=map.current;
  if(!ready||!L||!group||!instance)return;
  group.clearLayers();
  if(line?.length){
   L.polyline(line,{className:'visit-route'}).addTo(group);
  } else if (destination && position) {
   L.polyline([[position.lat, position.lng], [destination.lat, destination.lng]], { className: 'visit-route-fallback', dashArray: '6 8' }).addTo(group);
  }
  if(destination){
   const icon = L.divIcon({ className: 'visit-div-marker is-destination', html: makeMarkerHtml('destination'), iconSize: [34, 34], iconAnchor: [17, 17] });
   L.marker(destination,{icon}).addTo(group).bindTooltip(tx('Domicilio del servicio'));
  }
  if(position){
   const icon = L.divIcon({ className: 'visit-div-marker is-professional', html: makeMarkerHtml('professional'), iconSize: [34, 34], iconAnchor: [17, 17] });
   L.marker(position,{icon}).addTo(group).bindTooltip(tx('Profesional en camino'));
  }
  const signature=String(Boolean(destination))+String(Boolean(position));
  if(!picker.current&&group.getLayers().length&&fitted.current!==signature){
   instance.fitBounds(group.getBounds(),{padding:[32,32],maxZoom:16});
   fitted.current=signature;
  }
 },[destination,position,line,ready,tx]);

 return <div className={`visit-map-box ${onPick?'visit-map-picker':''}`}>
  <div className="visit-map" ref={container} aria-label={tx('Mapa de la atención')}/>
  <div className="visit-legend" aria-label={tx('Leyenda del mapa')}>
   <div className="visit-legend-items">
    <span className="visit-legend-item"><span className="visit-legend-dot is-destination" aria-hidden="true"/>{tx('Domicilio del servicio')}</span>
    {position && <span className="visit-legend-item"><span className="visit-legend-dot is-professional" aria-hidden="true"/>{tx('Profesional en camino')}</span>}
   </div>
   <Button type="button" variant="quiet" disabled={!ready} onClick={recenter}>{tx('Centrar mapa')}</Button>
  </div>
  {error&&<p className="notice warning" role="status">{tx('El mapa base no está disponible en este momento. Conservamos la dirección escrita y las coordenadas.')}</p>}
  {onPick&&<Button type="button" variant="outline" disabled={!ready} onClick={()=>{
   const point=map.current?.getCenter();
   if(point)onPick({lat:point.lat,lng:point.lng});
  }}>{tx('Marcar el centro del mapa')}</Button>}
 </div>;
}

export function DestinationPicker({point,onChange}:{point:MapPoint|null;onChange:(point:MapPoint|null)=>void}){
 const {tx}=useI18n();
 const [open,setOpen]=useState(Boolean(point));
 const [locating,setLocating]=useState(false);
 const [geoError,setGeoError]=useState('');

 function useCurrentLocation(){
  if(locating)return;
  if(typeof navigator==='undefined'||!navigator.geolocation){
   setGeoError(tx('Tu navegador no permite obtener la ubicación actual.'));
   return;
  }
  setLocating(true);
  setGeoError('');
  navigator.geolocation.getCurrentPosition(
   pos=>{
    setLocating(false);
    setOpen(true);
    onChange({lat:pos.coords.latitude,lng:pos.coords.longitude});
   },
   ()=>{
    setLocating(false);
    setGeoError(tx('No pudimos obtener tu ubicación actual. Puedes marcarla tocando el mapa.'));
   },
   {enableHighAccuracy:true,timeout:10000}
  );
 }

 return <section className="visit-destination-picker">
  <p>{tx('Puedes marcar el domicilio para facilitar la llegada. La dirección escrita se mantiene.')}</p>
  <div className="visit-map-actions">
   <Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(!open)}>
    {tx(open?'Ocultar mapa':'Marcar ubicación en el mapa')}
   </Button>
   <Button type="button" variant="quiet" disabled={locating} onClick={useCurrentLocation}>
    {tx(locating?'Buscando ubicación…':'Usar mi ubicación actual')}
   </Button>
  </div>
  {geoError&&<p role="status">{geoError}</p>}
  {open&&<VisitMap destination={point} onPick={onChange}/>}
  {point&&<div className="visit-map-actions"><span role="status">{tx('Ubicación del domicilio marcada.')}</span>
   <Button type="button" variant="quiet" onClick={()=>onChange(null)}>{tx('Quitar ubicación')}</Button></div>}
 </section>;
}

export default function ServiceTracking({id,status,professional}:{id:number;status:RequestStatus;professional:boolean}){
 const {tx,language}=useI18n();
 const [state,setState]=useState<Tracking|null>(null);
 const [line,setLine]=useState<Line|null>(null);
 const [error,setError]=useState('');
 const [sharing,setSharing]=useState(false);
 const [published,setPublished]=useState(false);
 const watch=useRef<number|null>(null);
 const upload=useRef<Promise<unknown>|null>(null);
 const last=useRef(0);
 const path=`/requests/${id}/tracking`;
 const activeStatus=professional?status:(state?.status||status);
 const isFresh=!!state?.position&&Date.now()-Date.parse(state.position.updatedAt)<=45000;
 const position=activeStatus==='en_route'?state?.position:null;

 useEffect(()=>{
  if(!follow.has(status)||!(!professional||status==='en_route'||status==='contracted'||status==='accepted'))return;
  let stopped=false;
  let timer:ReturnType<typeof setTimeout>;
  const controller=new AbortController();
  async function read(){
   let again=pollingStates.has(status);
   try {
    const data=await api<Tracking>(path,{signal:controller.signal,feedback:false});
    if(stopped)return;
    setState(data);
    if(!professional)setError('');
    again=pollingStates.has(data.status);
    if(!professional&&data.position&&data.routingConfigured&&Date.now()-Date.parse(data.position.updatedAt)<=45000){
     const route=await api<{line:Line|null}>(path+'/route',{signal:controller.signal,feedback:false});
     if(!stopped)setLine(route.line);
    }else setLine(null);
   }catch{
    if(!stopped&&!professional)setError('No se pudo actualizar el seguimiento.');
   }finally{
    if(!stopped&&again)timer=setTimeout(read,5000);
   }
  }
  void read();
  return ()=>{stopped=true;clearTimeout(timer);controller.abort();};
 },[path,professional,status]);

 useEffect(()=>{
  return ()=>{
   if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);
   watch.current=null;
  };
 },[status,id]);

 function start(){
  if(watch.current!==null)return;
  if(!navigator.geolocation||!window.isSecureContext){setError('La ubicación requiere abrir HogarPro en un contexto seguro.');return;}
  setSharing(true);setPublished(false);setError('');last.current=0;
  watch.current=navigator.geolocation.watchPosition(({coords})=>{
   if(watch.current===null||upload.current||Date.now()-last.current<5000)return;
   if(coords.accuracy>300){setError('Buscando una ubicación más precisa…');return;}
   last.current=Date.now();
   upload.current=api(path,{method:'PUT',body:{lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy},feedback:false})
    .then(()=>{if(watch.current!==null){setPublished(true);setError('');}})
    .catch((problem:unknown)=>{
     if(watch.current===null)return;
     if(problem instanceof ApiError&&problem.status===409){
      navigator.geolocation.clearWatch(watch.current);watch.current=null;setSharing(false);
     }
     setError('No se pudo enviar tu ubicación.');
    }).finally(()=>{upload.current=null;});
  },problem=>{
   if(problem.code===1){
    if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);
    watch.current=null;setSharing(false);setError('El navegador no tiene permiso para compartir la ubicación.');
   }else setError('Buscando señal de ubicación…');
  },{enableHighAccuracy:true,maximumAge:3000,timeout:12000});
 }
 async function stop(){
  if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);
  watch.current=null;setPublished(false);setError('');
  await upload.current;
  try{await api(path,{method:'DELETE',feedback:false});}
  catch{setError('No pudimos retirar la última ubicación. Dejó de enviarse desde este dispositivo.');}
  finally{setSharing(false);}
 }

 if(!follow.has(status)||!state)return null;
 if(!state.destination){
  return activeStatus==='en_route'?<p>{tx('El cliente no marcó un destino en el mapa.')}</p>:null;
 }
 const formatted=position?new Intl.DateTimeFormat(language==='en'?'en-PE':'es-PE',{
  timeStyle:'short',timeZone:'America/Lima',
 }).format(new Date(position.updatedAt)).replace(/\.$/,''):null;
 const distanceKm = position && state.destination ? haversineKm(position, state.destination) : null;
 const distanceLabel = distanceKm === null ? null : distanceKm < 1
  ? `${Math.max(50, Math.round(distanceKm * 1000))} m`
  : `${new Intl.NumberFormat(language === 'en' ? 'en-PE' : 'es-PE', { maximumFractionDigits: 1 }).format(distanceKm)} km`;
 const etaLabel = distanceKm === null ? null : `~${estimateEtaMinutes(distanceKm)} min`;

 return <section className="visit-tracking">
  <h3>{tx('Mapa de la atención')}</h3>
  {professional&&activeStatus==='en_route'&&<>
   <p>{tx('Comparte tu ubicación solo durante esta visita. Se detendrá al confirmar la llegada. Si hay un proveedor configurado, recibirá los puntos para calcular la ruta.')}</p>
   <Button type="button" variant="outline" onClick={sharing?()=>void stop():start}>
    {tx(sharing?'Dejar de compartir':'Compartir ubicación')}
   </Button>
   {sharing&&<p role="status">{tx(published?'Compartiendo ubicación':'Esperando señal de ubicación…')}</p>}
  </>}
  {distanceLabel && etaLabel && (
   <dl className="visit-summary-card" aria-label={tx('Resumen de recorrido')}>
    <div><dt>{tx('Distancia estimada')}</dt><dd>{distanceLabel}</dd></div>
    <div><dt>{tx('Tiempo aproximado')}</dt><dd>{etaLabel}</dd></div>
   </dl>
  )}
  <VisitMap destination={state.destination} position={position} line={isFresh?line:null}/>
  {!professional&&activeStatus==='en_route'&&<p role="status">
   {position?tx(isFresh?'Última ubicación recibida a las {0}.':'Señal sin actualizar. Última ubicación a las {0}.',{0:formatted||''})
    :tx('El profesional todavía no comparte su ubicación.')}
  </p>}
  {!professional&&position&&(!state.routingConfigured||!line)&&
   <p>{tx(state.routingConfigured?'La ruta por calles no está disponible. El marcador muestra la última posición recibida.':'La ruta por calles requiere configurar el servicio de rutas.')}</p>}
  {error&&<p role="status">{tx(error)}</p>}
 </section>;
}

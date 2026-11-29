import { useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { getCached, getCachedSync, setCached } from './offlineStore';

export function useResource<T>(path:string|null, initialData?:T) {
 const [data,setData]=useState<T|null>(initialData??null);
 const [loading,setLoading]=useState(Boolean(path)&&initialData===undefined);
 const [error,setError]=useState<ApiError|null>(null);
 const [partial,setPartial]=useState(false);
 const [version,setVersion]=useState(0);

 useEffect(()=>{
  if(!path||(!version&&initialData!==undefined)){setLoading(false);setPartial(false);return;}
  const controller=new AbortController();
  const cached=getCachedSync<T>(path);
  let activeFallback=cached??data;
  if(cached!==undefined&&data===null){
   setData(cached);
  }else if(cached===undefined){
   void getCached<T>(path).then(idbValue=>{
    if(!controller.signal.aborted&&idbValue!==undefined&&activeFallback===null){
     activeFallback=idbValue;
     setData(idbValue);
     setLoading(false);
    }
   });
  }
  setLoading(cached===undefined);
  setError(null);
  api<T>(path,{signal:controller.signal,feedback:version>0})
   .then(value=>{
    if(controller.signal.aborted)return;
    setData(value);
    setPartial(typeof navigator!=='undefined'&&navigator.onLine===false);
    void setCached(path,value);
   })
   .catch(async e=>{
    if(controller.signal.aborted)return;
    let fallback=activeFallback;
    if(fallback===null||fallback===undefined){
     fallback=(await getCached<T>(path))??null;
    }
    if(controller.signal.aborted)return;
    if(fallback!==null&&fallback!==undefined&&(e instanceof ApiError?e.status===0||e.status>=500:true)){
     setData(fallback);
     setPartial(true);
     setError(null);
    }else{
     setPartial(false);
     setError(e);
    }
   })
   .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[path,version,initialData]);

 useEffect(()=>{
  if(!partial||typeof window==='undefined')return;
  const onOnline=()=>setVersion(v=>v+1);
  window.addEventListener('online',onOnline);
  return()=>window.removeEventListener('online',onOnline);
 },[partial]);

 return {data,loading,error,partial,retry:()=>setVersion(v=>v+1)};
}

export function useQuery(){const [query,setQuery]=useState<URLSearchParams|null>(null);useEffect(()=>setQuery(new URLSearchParams(window.location.search)),[]);return query;}

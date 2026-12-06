import { z } from 'zod';

export const pointSchema = z.object({
 lat: z.number().min(-90).max(90),
 lng: z.number().min(-180).max(180),
});
const locationSchema = pointSchema.extend({ accuracy: z.number().min(0).max(300).optional() });
const destinationStates = new Set(['contracted','accepted','en_route','arrived','in_progress','awaiting_confirmation','completed']);
const clear = 'live_lat=NULL, live_lng=NULL, live_accuracy=NULL, live_updated_at=NULL';
const freshMs = 45000;

export async function clearTracking(db,id) {
 await db.execute(`UPDATE request_tracking SET ${clear} WHERE request_id=?`, [id]);
}

function asUtc(value) {
 return value ? new Date(String(value).replace(' ','T')+'Z').toISOString() : null;
}

export function registerTracking(app,db,{auth,owned,ApiError}) {
 const routeCache = new Map();
 const pendingRoutes = new Map();
 const key = () => process.env.OPENROUTESERVICE_API_KEY?.trim();

 async function visibility(req) {
  const request = await owned(req);
  const [[row]] = await db.execute(`
   SELECT r.status,t.destination_lat,t.destination_lng,t.live_lat,t.live_lng,t.live_accuracy,t.live_updated_at
   FROM requests r LEFT JOIN request_tracking t ON t.request_id=r.id WHERE r.id=?`,[request.id]);
  if (!row) throw new ApiError(404,'No encontramos esta solicitud en tu cuenta.');
  const canSee = req.user.role === 'client' || destinationStates.has(row.status);
  const updatedAt = row.status === 'en_route' ? asUtc(row.live_updated_at) : null;
  return {
   id:request.id, status:row.status,
   destination:canSee&&row.destination_lat!==null?{lat:row.destination_lat,lng:row.destination_lng}:null,
   position:updatedAt?{lat:row.live_lat,lng:row.live_lng,accuracy:row.live_accuracy,updatedAt}:null,
   routingConfigured:Boolean(key()),
  };
 }

 app.get('/api/requests/:id/tracking',auth(),async(req,res)=>{
  res.json(await visibility(req));
 });

 app.put('/api/requests/:id/tracking',auth('professional'),async(req,res)=>{
  const request=await owned(req);
  const point=locationSchema.parse(req.body);
  const [result]=await db.execute(`
   UPDATE requests r JOIN request_tracking t ON t.request_id=r.id
   SET t.live_lat=?,t.live_lng=?,t.live_accuracy=?,t.live_updated_at=UTC_TIMESTAMP(3)
   WHERE r.id=? AND r.professional_id=? AND r.status='en_route'
     AND (t.live_updated_at IS NULL OR t.live_updated_at<=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 3 SECOND))`,
  [point.lat,point.lng,point.accuracy??null,request.id,req.user.id]);
  if(!result.affectedRows){
   const current=await visibility(req);
   if(current.status!=='en_route'||!current.destination)throw new ApiError(409,'El seguimiento requiere un destino y una atención en camino.');
  }
  res.status(204).end();
 });

 app.delete('/api/requests/:id/tracking',auth('professional'),async(req,res)=>{
  const request=await owned(req);
  await clearTracking(db,request.id);
  routeCache.delete(request.id);
  res.status(204).end();
 });

 app.get('/api/requests/:id/tracking/route',auth('client'),async(req,res)=>{
  const current=await visibility(req);
  const {id,destination,position}=current;
  if(!destination||!position||Date.now()-Date.parse(position.updatedAt)>freshMs||!key()){
   return res.json({line:null});
  }
  const cached=routeCache.get(id);
  const moved=cached?Math.hypot(position.lat-cached.origin.lat,position.lng-cached.origin.lng):Infinity;
  if(cached&&Date.now()-cached.time<120000&&(moved<0.001||Date.now()-cached.time<30000)){
   return res.json({line:cached.line});
  }
  if(!pendingRoutes.has(id)){
   const work=(async()=>{
    let line=null;
    try {
     const response=await fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson',{
      method:'POST',headers:{Authorization:key(),'Content-Type':'application/json'},
      body:JSON.stringify({coordinates:[[position.lng,position.lat],[destination.lng,destination.lat]]}),
      signal:AbortSignal.timeout(5000),
     });
     if(response.ok){
      const data=await response.json();
      const geometry=data.features?.[0]?.geometry;
      const pairs=z.array(z.tuple([z.number().min(-180).max(180),z.number().min(-90).max(90)])).min(2).max(20000);
      if(geometry?.type==='LineString'){
       const points=pairs.safeParse(geometry.coordinates);
       if(points.success)line=points.data.map(([lng,lat])=>[lat,lng]);
      }
     }
    } catch {
     // The last GPS position remains usable during a routing outage.
    }
    if(routeCache.size>=200)routeCache.delete(routeCache.keys().next().value);
    routeCache.set(id,{line,time:Date.now(),origin:{lat:position.lat,lng:position.lng}});
    return line;
   })().finally(()=>pendingRoutes.delete(id));
   pendingRoutes.set(id,work);
  }
  const line=await pendingRoutes.get(id);
  const after=await visibility(req);
  res.json({line:after.position?line:null});
 });
}

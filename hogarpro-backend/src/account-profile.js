import { z } from 'zod';

export const profileExtrasSchema=z.object({
 service_address:z.union([z.literal(''),z.string().trim().min(5).max(200)]).optional(),
 photo:z.string().max(1_400_000).nullable().optional()
});

function decodePhoto(value,ApiError){
 if(value===null)return null;
 const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match)throw new ApiError(422,'Adjunta una foto JPG, PNG o WebP.','photo');
 const mime=match[1],data=Buffer.from(match[2],'base64');
 const signature=mime==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
  mime==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:
  data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
 if(!signature||data.length>1024*1024)throw new ApiError(422,'La foto debe ser válida y pesar como máximo 1 MB.','photo');
 return {mime,data};
}

export async function saveProfileExtras(db,user,input,ApiError){
 if(input.service_address!==undefined&&user.role!=='client')throw new ApiError(403,'Solo un cliente puede guardar una dirección de servicio.');
 if(input.photo!==undefined&&user.role==='admin')throw new ApiError(403,'Esta cuenta no puede guardar una foto.');
 if(input.service_address===undefined&&input.photo===undefined)return;
 const photo=input.photo===undefined?undefined:decodePhoto(input.photo,ApiError);
 await db.execute('INSERT IGNORE INTO user_profile_extras(user_id) VALUES(?)',[user.id]);
 if(input.service_address!==undefined)await db.execute('UPDATE user_profile_extras SET service_address=? WHERE user_id=?',[input.service_address||null,user.id]);
 if(photo!==undefined)await db.execute('UPDATE user_profile_extras SET photo_mime=?,photo_data=? WHERE user_id=?',[photo?.mime??null,photo?.data??null,user.id]);
}

export function registerProfileExtras(app,pool,auth,ApiError,parseId){
 app.get('/api/me/profile-extras',auth(),async(req,res)=>{
  const [[profile]]=await pool.execute('SELECT service_address,photo_mime IS NOT NULL has_photo FROM user_profile_extras WHERE user_id=?',[req.user.id]);
  res.json({service_address:req.user.role==='client'?profile?.service_address??'':'',has_photo:Boolean(profile?.has_photo)});
 });
 async function photo(res,userId,publicProfile){
  const query=publicProfile
   ? "SELECT e.photo_mime,e.photo_data FROM user_profile_extras e JOIN users u ON u.id=e.user_id AND u.role='professional' AND u.email_verified=1 WHERE e.user_id=?"
   : 'SELECT photo_mime,photo_data FROM user_profile_extras WHERE user_id=?';
  const [[row]]=await pool.execute(query,[userId]);
  if(!row?.photo_data)throw new ApiError(404,'Foto no encontrada.');
  res.type(row.photo_mime).send(row.photo_data);
 }
 app.get('/api/me/photo',auth(),(req,res)=>photo(res,req.user.id,false));
 app.get('/api/professionals/:id/photo',(req,res)=>photo(res,parseId(req.params.id),true));
}

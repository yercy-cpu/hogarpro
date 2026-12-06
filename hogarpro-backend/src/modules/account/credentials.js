import {z} from 'zod';

const kinds=z.enum(['identity','experience','certificate']);
const states=z.enum(['pending','approved','rejected','correction']);
const idSchema=z.coerce.number().int().positive().max(4294967295);
const fileSchema=z.object({
 kind:kinds,
 mime:z.enum(['application/pdf','image/jpeg','image/png']),
 data:z.string().min(8).max(2796204).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
const reviewSchema=z.object({
 status:z.enum(['approved','rejected','correction']),
 note:z.string().trim().max(1000).default(''),
}).refine(value=>value.status==='approved'||value.note.length>=5,
 {message:'Explica el motivo de tu decisión.',path:['note']});
const signatures={
 'application/pdf':Buffer.from('%PDF-'),
 'image/jpeg':Buffer.from([255,216,255]),
 'image/png':Buffer.from([137,80,78,71,13,10,26,10]),
};
const extensions={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'};
const metadata='d.id,d.kind,d.mime_type,d.status,d.note,d.created_at,d.reviewed_at';

export function registerCredentials(app,pool,{auth,ApiError}){
 const admin=auth('admin');
 const professional=auth('professional');

 app.get('/api/me/credentials',professional,async(req,res)=>{
  const [documents]=await pool.execute(
   `SELECT ${metadata} FROM professional_credentials d WHERE d.professional_id=? ORDER BY d.id DESC`,
   [req.user.id]);
  res.json({documents});
 });

 app.post('/api/me/credentials',professional,async(req,res)=>{
  const input=fileSchema.parse(req.body);
  const data=Buffer.from(input.data,'base64');
  const signature=signatures[input.mime];
  if(data.length>2*1024*1024||!data.subarray(0,signature.length).equals(signature)||
    data.toString('base64')!==input.data){
   throw new ApiError(422,'Sube un documento PDF, JPG o PNG válido de hasta 2 MB.');
  }
  const conn=await pool.getConnection();
  try{
   await conn.beginTransaction();
   const [[profile]]=await conn.execute('SELECT user_id FROM professional_profiles WHERE user_id=? FOR UPDATE',[req.user.id]);
   if(!profile)throw new ApiError(404,'No encontramos tu perfil profesional.');
   const [[last]]=await conn.execute(
    'SELECT status FROM professional_credentials WHERE professional_id=? AND kind=? ORDER BY id DESC LIMIT 1',
    [req.user.id,input.kind]);
   if(last&&['pending','approved'].includes(last.status)){
    throw new ApiError(409,'Ya tienes un documento pendiente o aprobado de este tipo.');
   }
   const [result]=await conn.execute(
    'INSERT INTO professional_credentials(professional_id,kind,mime_type,file_data) VALUES(?,?,?,?)',
    [req.user.id,input.kind,input.mime,data]);
   await conn.commit();
   res.status(201).json({id:result.insertId});
  }catch(error){
   await conn.rollback();
   throw error;
  }finally{
   conn.release();
  }
 });

 app.get('/api/admin/credentials',admin,async(req,res)=>{
  const {filter,page}=z.object({
   filter:states.or(z.literal('all')).default('pending'),
   page:z.coerce.number().int().min(1).max(10000).default(1),
  }).parse(req.query);
  const where=filter==='all'?'':'WHERE d.status=?';
  const args=filter==='all'?[]:[filter];
  const [rows]=await pool.execute(`
   SELECT ${metadata},u.name professional_name,reviewer.name reviewer_name
   FROM professional_credentials d JOIN users u ON u.id=d.professional_id
   LEFT JOIN users reviewer ON reviewer.id=d.reviewer_id
   ${where} ORDER BY d.id DESC LIMIT 26 OFFSET ?`,[...args,(page-1)*25]);
  const [[totalRow]]=await pool.execute(`SELECT COUNT(*) total FROM professional_credentials d ${where}`,args);
  const [[pendingRow]]=await pool.query("SELECT COUNT(*) pending_total FROM professional_credentials WHERE status='pending'");
  res.json({documents:rows.slice(0,25),hasNext:rows.length>25,total:Number(totalRow.total),pendingCount:Number(pendingRow.pending_total)});
 });

 app.get('/api/credentials/:id/file',auth(),async(req,res)=>{
  const id=idSchema.parse(req.params.id);
  if(!['admin','professional'].includes(req.user.role))throw new ApiError(403,'Tu cuenta no tiene acceso a esta acción.');
  const own=req.user.role==='professional';
  const [[document]]=await pool.execute(
   'SELECT mime_type,file_data FROM professional_credentials WHERE id=?'+(own?' AND professional_id=?':''),
   own?[id,req.user.id]:[id]);
  if(!document)throw new ApiError(404,'No encontramos este documento.');
  res.attachment(`documento-${id}.${extensions[document.mime_type]}`).type('application/octet-stream').send(document.file_data);
 });

 app.patch('/api/admin/credentials/:id',admin,async(req,res)=>{
  const id=idSchema.parse(req.params.id);
  const input=reviewSchema.parse(req.body);
  const [updated]=await pool.execute(`
   UPDATE professional_credentials SET status=?,note=?,reviewer_id=?,reviewed_at=UTC_TIMESTAMP()
   WHERE id=? AND status='pending'`,[input.status,input.note,req.user.id,id]);
  if(!updated.affectedRows)throw new ApiError(409,'El documento ya no está pendiente. Actualiza la lista.');
  res.status(204).end();
 });
}

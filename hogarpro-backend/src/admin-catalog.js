import {z} from 'zod';

const details=z.object({
 name:z.string().trim().min(2).max(80),
 description:z.string().trim().min(3).max(150),
 enabled:z.boolean(),
});
const create=details.extend({slug:z.string().trim().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)});
const idSchema=z.coerce.number().int().positive().max(4294967295);

export function registerCatalogManagement(app,pool,{auth,ApiError}){
 const admin=auth('admin');
 app.post('/api/admin/categories',admin,async(req,res)=>{
  const category=create.parse(req.body);
  try{
   const [result]=await pool.execute('INSERT INTO categories(name,slug,description,enabled) VALUES(?,?,?,?)',
    [category.name,category.slug,category.description,category.enabled]);
   res.status(201).json({id:result.insertId});
  }catch(error){
   if(error.code==='ER_DUP_ENTRY')throw new ApiError(409,'Ya existe una categoría con ese identificador.');
   throw error;
  }
 });
 app.patch('/api/admin/categories/:id',admin,async(req,res)=>{
  const id=idSchema.parse(req.params.id),category=details.parse(req.body);
  const [result]=await pool.execute('UPDATE categories SET name=?,description=?,enabled=? WHERE id=?',
   [category.name,category.description,category.enabled,id]);
  if(!result.affectedRows)throw new ApiError(404,'No encontramos esta categoría.');
  res.status(204).end();
 });
}

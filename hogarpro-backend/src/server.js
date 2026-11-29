import { makePool } from './db.js';
import { createApp } from './app.js';
const pool=makePool();
const origins=(process.env.FRONTEND_ORIGINS||'').split(',').map(origin=>origin.trim()).filter(Boolean);
if(process.env.NODE_ENV==='production'&&(!origins.length||origins.some(origin=>{
 try{const url=new URL(origin);return url.protocol!=='https:'||url.origin!==origin;}catch{return true;}
}))){
 console.error('Configura FRONTEND_ORIGINS con los orígenes HTTPS públicos, sin barra final.');
 await pool.end();
 process.exit(1);
}
try { await pool.query('SELECT 1'); } catch(e) { console.error('No se pudo conectar a MySQL. Revisa las variables DB_* y el estado de la base.'); await pool.end(); process.exit(1); }
const port=Number(process.env.PORT||3001);
const host=process.env.API_HOST||'127.0.0.1';
const server=createApp(pool,{origins:origins.length?origins:undefined}).listen(port,host,()=>console.log(`HogarPro API en puerto ${port}`));
server.on('error',e=>{console.error(`No se pudo iniciar la API (${e.code}). Comprueba si el puerto ${port} está ocupado.`);pool.end();process.exitCode=1;});
let closing=false;async function close(){if(closing)return;closing=true;server.close(async()=>{await pool.end();process.exit(0);});}
process.on('SIGINT',close);process.on('SIGTERM',close);

# Despliegue de HogarPro

HogarPro necesita dos procesos Node.js y una base MySQL o MariaDB. El frontend usa el servidor standalone de Astro. La API usa Express. El alojamiento debe permitir procesos persistentes, acceso a MySQL y salida al servidor SMTP. La topología de referencia usa un dominio HTTPS y un proxy inverso que comparte el dominio entre la app y `/api`. [Adaptador Node de Astro](https://docs.astro.build/en/guides/integrations-guide/node/) · [Express detrás de un proxy](https://expressjs.com/en/guide/behind-proxies.html)

## Instalación y compilación

Ejecuta desde la raíz del proyecto con una versión de Node compatible con `engines` en ambos paquetes. La versión mínima que declara el proyecto es Node 22.23.4.

```sh
npm ci --prefix hogarpro-backend
npm ci --prefix hogarpro-fronted
npm run build --prefix hogarpro-fronted
```

## Variables de entorno

Configura las variables en el gestor de secretos del alojamiento o en un archivo privado del servicio. Las de la API también se pueden cargar desde `hogarpro-backend/.env`. Las del frontend se deben proporcionar al proceso Node que sirve el build.

| Servicio | Variables | Uso |
|---|---|---|
| API | `NODE_ENV=production`, `API_HOST`, `PORT` | Activa cookies seguras (`Secure`) y define la interfaz de escucha. Usa `127.0.0.1` detrás de Nginx local o `0.0.0.0` en contenedores/PaaS (Render, Railway). |
| API | `FRONTEND_ORIGINS` | Orígenes HTTPS públicos exactos, separados por comas y sin barra final (ej. `https://hogarpro.onrender.com`). |
| API | `TRUST_PROXY` | Proxy confiable: `loopback` para Nginx en el mismo servidor, o `1` en Render/Railway/Cloudflare. |
| API | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED` | Conexión a MySQL. En nubes gestionadas (Aiven, TiDB Cloud, Railway) activa `DB_SSL=true`. Usa `DB_SSL_REJECT_UNAUTHORIZED=false` solo si el proveedor usa certificado autofirmado sin CA montada. |
| API | `EMAIL_VERIFICATION_SECRET` | Secreto privado (`>= 32` caracteres aleatorios), estable entre reinicios y compartido entre réplicas. |
| API | `SMTP_MODE`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `BREVO_API_KEY`, `RESEND_API_KEY` | En producción pública usa `SMTP_MODE=smtp` (`465` TLS o `587` STARTTLS) **o**, en plataformas como Railway Trial/Hobby donde los puertos SMTP están bloqueados, define `BREVO_API_KEY` (o `RESEND_API_KEY`) junto con `SMTP_FROM` para enviar vía API HTTPS (puerto 443). |
| Astro | `NODE_ENV=production`, `HOST`, `PORT`, `HOGARPRO_API_ORIGIN` | En PaaS/contenedores usa `HOST=0.0.0.0`. `HOGARPRO_API_ORIGIN` apunta a la URL interna o pública de la API Express (sin barra final); el proxy SSR en `/api/*` reenvía cookies y cabeceras manteniendo todo bajo el mismo dominio HTTPS (`SameSite=Lax`). |

## Despliegue rápido HTTPS en PaaS (Render / Railway + MySQL gestionado)

1. **Base de datos MySQL gratuita (`Aiven for MySQL` o `TiDB Cloud Starter`):**
   - Crea una instancia MySQL 8 e importa el respaldo completo:
     ```sh
     mysql -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p <DB_NAME> < database/hogarpro_entrega_final.sql
     ```
2. **Backend API (`hogarpro-backend`) en Render (Web Service, plan Free) o Railway:**
   - Root Directory: `hogarpro-backend`
   - Build Command: `npm ci`
   - Start Command: `npm start`
   - Variables: `NODE_ENV=production`, `API_HOST=0.0.0.0`, `TRUST_PROXY=1`, `FRONTEND_ORIGINS=https://<tu-frontend>.onrender.com`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`, `EMAIL_VERIFICATION_SECRET`, `SMTP_MODE=smtp` (o `console` para pruebas iniciales) y credenciales SMTP.
3. **Frontend Astro SSR (`hogarpro-fronted`) en Render (Web Service, plan Free) o Railway:**
   - Root Directory: `hogarpro-fronted`
   - Build Command: `npm ci && npm run build`
   - Start Command: `npm start`
   - Variables: `NODE_ENV=production`, `HOST=0.0.0.0`, `HOGARPRO_API_ORIGIN=https://<tu-backend>.onrender.com` (o DNS privado interno).
4. **Verificación PWA y HTTPS:**
   - Abre `https://<tu-frontend>/api/health` y confirma `{"status":"ok","database":"connected"}`.
   - En Chrome/Edge (PC y Android) verifica en DevTools → Application → Manifest/Service Workers que el manifiesto y `sw.js` registran sin errores y aparece el icono de instalación de la app (`HogarPro`).

## Base y primera cuenta administrativa

Provisiona una base vacía desde el hosting. Desde la raíz, con las credenciales de migración apuntando a esa base, prepara tablas y categorías.

```sh
npm run db:init --prefix hogarpro-backend -- --existing-db --schema-only
```

El comando también aplica las migraciones de perfiles, verificación de correo, catálogo, administración, agenda, seguimiento, incidencias, documentos y registro de reintentos. En una base existente toma primero una copia y comprueba qué usuarios quedaron de pruebas antes de exponer el catálogo. El modo de solo esquema agrega categorías y conserva los datos existentes. Para una instalación vacía, crea el administrador con secretos `HOGARPRO_ADMIN_NAME`, `HOGARPRO_ADMIN_EMAIL` y `HOGARPRO_ADMIN_PASSWORD`.

```sh
npm run admin:create --prefix hogarpro-backend
```

Después registra una cuenta profesional real, configura especialidad y disponibilidad y comprueba que aparece en el catálogo. Usa credenciales específicas de producción.

## Arranque y TLS

Configura los dos comandos como servicios supervisados, cada uno con su propio conjunto de variables y puerto.

```sh
npm start --prefix hogarpro-backend
npm start --prefix hogarpro-fronted
```

> `npm start --prefix hogarpro-fronted` ejecuta `node server.mjs`, que inicia el servidor standalone de Astro con compresión Brotli/Gzip y cabeceras de caché para `/_astro/*` y `/assets/*` listas para producción.

Este fragmento va dentro del bloque HTTPS de Nginx para la topología de un solo servidor. Ajusta los puertos a tus servicios. En el bloque público de HTTP configura una redirección a HTTPS.

```nginx
client_max_body_size 10m;

location /api/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Host $host;
}

location / {
    proxy_pass http://127.0.0.1:4321;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Host $host;
}
```

## Persistencia y verificación del dominio

- Conserva la base y sus copias. Usuarios, sesiones, fotos de perfil, adjuntos, documentos profesionales, solicitudes y reseñas residen en MySQL. Los WebP del catálogo se despliegan con los archivos del frontend. Las preferencias de interfaz se guardan en el navegador. Mantén los secretos del servicio entre reinicios.
- Verifica los límites de tamaño en el proxy, en la API y en MySQL. La API admite cuerpos JSON de 9 MB. Para soportar adjuntos, comprueba que `max_allowed_packet` tenga margen para el mayor archivo admitido.
- Abre `/api/health` por el dominio HTTPS y confirma que MySQL responde. Recarga `/servicios?categoria=limpieza`, `/perfil`, `/agenda` y `/panel-profesional`. Comprueba que el navegador solo solicita recursos del dominio público y las integraciones externas previstas.
- Registra una cuenta de prueba con un correo que puedas recibir. Valida envío, reenvío y activación. Comprueba que las cookies tengan `Secure`, `HttpOnly` y `SameSite=Lax`. Reinicia ambos procesos y vuelve a abrir la sesión, las fotos y los documentos de prueba.
- Desde una sesión ajena comprueba que una solicitud y sus adjuntos no sean accesibles. Repite con un documento profesional y confirma que su titular y Administración tienen el acceso previsto.
- Completa una atención con dos cuentas y un horario de prueba. La contratación reserva el turno y confirma la cotización. El flujo actual no realiza un cobro en línea.

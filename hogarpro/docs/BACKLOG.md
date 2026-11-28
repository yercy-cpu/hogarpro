# Backlog de preparación de HogarPro

Actualizado: 2026-11-28. Rama: `codex/product-readiness-20261128`.

## Supuestos

- El trabajo se ejecuta solo en local, con una base cuyo nombre comienza por `hogarpro_test`.
- Los proveedores externos se sustituyen por adaptadores locales. No se envían correos, SMS ni pagos reales.
- Los cambios locales encontrados al iniciar pertenecen al usuario y se conservan.
- Publicación, hosting, APK, instalación PWA y reorganización arquitectónica quedan fuera.
- La rama actual declara Astro 7. La copia aislada validada anteriormente con Astro 5 no se integra sin una verificación explícita de diferencias.

## Inventario y avance

| Función | Rol | Estado actual | Prioridad | Criterio de aceptación | Estado de avance |
|---|---|---:|---:|---|---|
| Registro y validación | Cliente, profesional | Completa | P0 | Valida en servidor, cifra contraseña y no crea duplicados | Verificado en código, falta recorrido final |
| Verificación de correo | Cliente, profesional | Completa | P0 | Código limitado, caducable, reenviable y probado con correo local | Implementada, pendiente prueba final conjunta |
| Inicio, cierre y sesión | Todos | Parcial | P0 | Cookie segura, expiración, renovación controlada y cierre invalida sesión | Falta renovación y prueba de sesión vencida |
| Recuperación de contraseña | Todos | Completa | P0 | Respuesta uniforme, token hasheado, 15–30 min, uso único, límites e invalidación | Hecho y prueba de integración superada |
| Cambio de contraseña y correo | Todos | No existe | P1 | Reautenticación, verificación del nuevo correo y auditoría | Pendiente |
| Desactivar cuenta | Todos | No existe | P1 | Confirmación, sesión invalidada, datos privados inaccesibles | Pendiente |
| CSRF, XSS y cabeceras | Todos | Parcial | P0 | Origen permitido, Helmet, cookies y validación en servidor | Auditar y completar |
| Subidas seguras | Cliente, profesional | Parcial | P0 | Tipo, tamaño, nombre y autorización comprobados en servidor | Auditar pruebas negativas |
| Auditoría sensible | Administración | Parcial | P1 | Registra cuentas, credenciales, incidencias y cambios sensibles | Pendiente ampliar |
| Búsqueda y filtros | Visitante, cliente | Parcial | P1 | Categoría, zona, disponibilidad, calificación, precio, orden y paginación | Falta precio y paginación real |
| Perfil público profesional | Visitante, cliente | Parcial | P1 | Presentación, cobertura, especialidades, reseñas, trabajos y verificación | Falta portafolio y trabajos reales |
| Favoritos y contratar de nuevo | Cliente | No existe | P1 | Persisten y permiten iniciar nueva solicitud | Pendiente |
| Solicitud y adjuntos | Cliente | Parcial | P0 | Descripción, zona, horario, fotos y doble envío idempotente | Falta borrador persistente en esta rama |
| Ciclo de estados | Cliente, profesional | Parcial | P0 | Transiciones válidas y próxima acción inequívoca | Falta vencida y confirmación dual de cierre |
| Cotización | Cliente, profesional | Parcial | P0 | Desglose, condiciones, vigencia, cambios, aceptar y rechazar | Falta desglose, vigencia y contraoferta |
| Agenda y reprogramación | Cliente, profesional | Parcial | P0 | Disponibilidad, reserva única, cambio y cancelación con motivo | Falta flujo explícito de reprogramación |
| Mensajería de atención | Cliente, profesional | No existe | P1 | Mensajes persistentes, permisos, aviso y sin duplicados | Pendiente |
| Registro de pago | Cliente, profesional | No existe | P1 | Método manual, importe, estado y comprobante seguro | Pendiente |
| Cierre de atención | Cliente, profesional | Parcial | P0 | Confirmación de ambas partes antes de reseñar | Pendiente completar |
| Reseñas y respuesta | Cliente, profesional | Parcial | P1 | Solo tras completar, una por trabajo, respuesta profesional | Falta respuesta y moderación |
| Resumen descargable | Cliente, profesional | No existe | P2 | Documento accesible con datos de atención | Pendiente |
| Disputas e incidencias | Cliente, profesional, admin | Parcial | P1 | Apertura, seguimiento, respuesta y auditoría | Existe incidencia, falta UX y SLA |
| Bandeja de notificaciones | Cliente, profesional | Completa para eventos de atención | P0 | Eventos reales, destinatario, contador, lectura persistente y deduplicación | Hecho y prueba con dos cuentas superada; ampliar al sumar mensajes y pagos |
| Preferencias de avisos | Cliente, profesional | No existe | P1 | Preferencias persistentes por canal y evento | Pendiente |
| Correos transaccionales | Todos | Parcial | P1 | Plantillas y buzón local para eventos críticos | Solo verificación de correo |
| Métricas administrativas | Admin | Parcial | P1 | Métricas de usuarios, trabajos, incidencias y estados | Completar |
| Verificación profesional | Profesional, admin | Parcial | P1 | Carga, revisión, decisión, motivo y auditoría | Implementada, falta recorrido final |
| Moderación y suspensión | Admin | Parcial | P1 | Modera reseñas, resuelve reportes y suspende cuentas | Falta reseñas y suspensión |
| Categorías y zonas | Admin | Parcial | P1 | CRUD aditivo y bloqueo seguro de categorías/zonas en uso | Falta zonas |
| Alta guiada profesional | Profesional | No existe | P1 | Indicador de avance y siguiente dato útil | Pendiente |
| Servicios, precios y portafolio | Profesional | No existe | P1 | CRUD persistente y visible públicamente | Pendiente |
| Resumen de trabajos e ingresos | Profesional | No existe | P1 | Totales derivados de trabajos y pagos | Pendiente |
| Términos y privacidad | Público | No existe | P0 | Páginas accesibles y consentimiento versionado al registrarse | Pendiente |
| Ayuda, FAQ y contacto | Público | Parcial | P1 | Responde tareas comunes y permite solicitar soporte local | Pendiente |
| Cómo funciona | Público | Parcial | P1 | Explica siguiente paso por rol | Revisar contenido |
| 404 y 500 | Público | Completa | P1 | Mensaje útil y salida clara | Pendiente revisión visual |
| Estados de interfaz | Todos | Parcial | P0 | Carga, vacío, error y éxito accionables en cada flujo | Auditar por pantalla |
| Accesibilidad | Todos | Parcial | P0 | Teclado, foco, contraste, lector, reducción de movimiento y 200% | Pendiente matriz final |
| Idiomas y textos largos | Todos | Parcial | P1 | ES/EN/QU sin roturas y con fallback | Pendiente break-ui |
| Rendimiento y metadatos | Público | Parcial | P1 | Imágenes dimensionadas, carga diferida, títulos y sin CLS notable | Pendiente medición |
| Datos semilla | Pruebas | Parcial | P0 | Cubren ciclo completo, vacíos, errores y roles en Abancay/Tamburco | Pendiente ampliar |
| Pruebas API y navegador | Equipo | Parcial | P0 | Build limpio y recorridos críticos repetibles | Pendiente ampliar |
| Configuración y secretos | Equipo | Parcial | P0 | Variables documentadas y ningún secreto versionado | Pendiente auditoría |
| README operativo | Equipo | Parcial | P1 | Inicio, pruebas, migraciones y cuentas vigentes | Desactualizado, pendiente |

## Evidencia de inventario

- API principal: `hogarpro-backend/src/app.js`.
- Cotizaciones, agenda y reseñas: `hogarpro-backend/src/marketplace.js`.
- Administración: `hogarpro-backend/src/admin.js`, `admin-catalog.js`, `credentials.js`, `incidents.js`.
- Esquema base: `database/01-schema.sql` y migraciones aditivas en `hogarpro-backend/scripts/`.
- Enrutamiento web: `hogarpro-fronted/src/components/App.tsx`.
- La evidencia de navegador se guardará en `docs/evidence/product-readiness/`.

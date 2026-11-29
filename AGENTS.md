# Reglas Permanentes de Calidad IHC y Entrega — HogarPro

Estas normas aplican a cualquier modificación de código, estilos, componentes o entregables del proyecto **HogarPro**:

1. **Cero Hardcoding de Estilos:**
   - Prohibido escribir colores hexadecimales (`#...`) fuera de `hogarpro-fronted/src/styles/tokens.css`.
   - Todo color, espaciado (múltiplos de **8px**, `--space-*`), radio (`--radius-*`), tipografía (`--font-*`, `--fs-*`) y sombra debe consumirse mediante **Design Tokens** (variables CSS semánticas) y utilidades de **Tailwind CSS v4** (`@theme`).
2. **Accesibilidad e Inclusión (WCAG 2.2 AA):**
   - Mantener estrictamente áreas táctiles mínimas de **44×44 px** en botones, enlaces de acción, interruptores y controles interactivos.
   - Conservar `:focus-visible` de alto contraste, contraste de texto normal **≥ 4.5:1** (y **≥ 7:1** en modo Alto Contraste `data-contrast="high"`), HTML5 semántico, atributos `aria-*` y `prefers-reduced-motion`.
   - Soportar siempre los 4 modos visuales (**Claro**, **Oscuro**, **Alto Contraste** y `forced-colors`) y mantener sincronizada la internacionalización trilingüe (`src/i18n/es.json`, `en.json`, `qu.json`) sin texto español crudo en JSX.
3. **Responsividad, Estados UI y Rendimiento (Lighthouse ≥ 90):**
   - Validar que no exista desbordamiento horizontal (`scrollWidth <= innerWidth`) en los tres breakpoints oficiales de la guía: **390px** (Mobile), **768px** (Tablet) y **1440px** (Desktop).
   - Toda vista conectada a API debe cubrir los 5 estados de UI (Ideal, Vacío, Carga con **Skeleton Screens** estructurados `aria-busy="true"` para evitar `CLS ≥ 0.1`, Error humanizado y **Estado Parcial** con recuperación guiada).
   - Optimizar islas Astro/React mediante carga diferida (`React.lazy`) y CSS condicional por ruta.
4. **Verificación obligatoria antes de cerrar cada fase:**
   - Ejecutar `npm run build` en `hogarpro-fronted` (usando `ASTRO_TELEMETRY_DISABLED=1` si el entorno restringe escritura en AppData).
   - Ejecutar `npm test` en `hogarpro-backend` y `npm test` en `hogarpro-fronted`, asegurando que todas las pruebas pasen sin regresiones.

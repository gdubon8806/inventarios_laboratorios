# Plan de optimización de Firebase (lecturas y descargas)

Actualizado: 2026-11-29 · Fase 1 en producción (PR #7) · Fase 2: **implementada** (rama `feat/optimizacion-fase2`)

> Para quien continúe (persona o agente de IA): lee todo el documento. La sección 5 describe cómo quedó la fase 2
> (archivos y funciones), la sección 7 lo que queda pendiente y la sección 9 las reglas para quien implemente.

---

## 1. Problema

Desde el despliegue de la v2 de códigos (PR #5, 24/11) las lecturas de Firestore pasaron de casi 0 a
**~500 000 en unas horas** y Firebase empezó a cobrar. El límite gratuito diario es **50 000 lecturas**,
20 000 escrituras y 1 GB de descarga de Storage.

No hay bucles: ningún efecto de React vuelve a leer solo (revisado en todas las páginas y componentes).
El gasto sale del **uso normal multiplicado por lo caro de cada acción**.

## 2. Por qué antes era casi 0

Antes de la v2, la pantalla principal solo leía la colección `laboratorios` (~20 documentos).
La v2 agregó estados de códigos por laboratorio y búsqueda global por nombre, y para eso la pantalla
principal empezó a leer **toda** la colección `items` en cada visita. La fase 2 vuelve a ese costo (~20 lecturas)
sin perder los conteos ni la búsqueda.

## 3. Tabla de eficiencia (medida)

Medido con `npm run medir-lecturas` (sección 8) sobre datos del tamaño de producción: **20 laboratorios, 1 600
registros, 2 639 unidades**. Lecturas como las factura Firestore: 1 por documento devuelto y mínimo 1 por consulta.
«Antes» = fase 1 (lo que está en producción desde el 29/11). Los mismos números se repitieron en Chrome con la app real.

**Niveles:** 🟢 A ≤ 50 lecturas · 🟡 B 51–500 · 🟠 C 501–2 000 · 🔴 D > 2 000.

| Acción | Antes (fase 1) | Ahora (fase 2) | Ahorro | Nivel antes → ahora |
|---|---:|---:|---:|:---:|
| Abrir la app (admin) | 1 684 | **20** | 99 % | 🟠 C → 🟢 A |
| Abrir la app (invitado) | 1 620 | **20** | 99 % | 🟠 C → 🟢 A |
| Volver a la pantalla principal (admin) | 144 | **0** | 100 % | 🟡 B → 🟢 A |
| Volver a la pantalla principal (invitado) | 80 | **0** | 100 % | 🟡 B → 🟢 A |
| Volver tras 10 min (caché vencida) | 1 684 | **20** | 99 % | 🟠 C → 🟢 A |
| Buscar por nombre en la pantalla principal | 0 (cargado al abrir) | **0** | — | 🟢 A |
| Entrar a un laboratorio | 82 | 82 | 0 % | 🟡 B |
| Guardar un cambio en un registro | 82 | 82 (+1 escritura) | 0 % | 🟡 B (ver 7.1) |
| Actualizar tarjeta tras generar códigos o imprimir | 144 | **80** | 44 % | 🟡 B |
| Calcular «Vaciar papelera» (92 en la papelera) | 461 | **285** | 38 % | 🟡 B |
| Abrir `/diagnostico` | 3 220 | **1 620** | 50 % | 🔴 D → 🟠 C |
| Descargar Excel de 1 laboratorio | 247 | 247 | 0 % | 🟡 B |
| Descargar Excel de todos | 4 311 | 4 311 | 0 % | 🔴 D (inevitable, ver 7.3) |
| 1.ª apertura del admin tras desplegar (una sola vez) | 1 684 | 1 620 (+20 escrituras) | — | crea los resúmenes |

**Sesión típica** (abrir la app, entrar a 3 laboratorios y volver cada vez):

| | Lecturas | Ahorro |
|---|---:|---:|
| Antes de la fase 1 (estimado) | ~6 700 | — |
| Fase 1 (admin) | 2 362 | ~65 % |
| **Fase 2 (admin o invitado)** | **266** | **~96 % vs. antes de la fase 1** |

**300 aperturas de la app** (p. ej. 30 personas × 10 visitas): antes ~500 000 lecturas → ahora **~6 000**, muy
por debajo del límite gratuito de 50 000 diarias.

**Fotos (Storage):** una foto de cámara de 11,4 MB se guarda en ~350 KB (fase 1) y su miniatura en ~10–60 KB.
Las tarjetas descargan solo la miniatura (~85–95 % menos descarga por laboratorio visitado). Las fotos viejas no
tienen miniatura hasta que se recompriman (sección 6, paso 2).

## 4. Fase 1 — HECHO (PR #7, en producción desde el 29/11)

1. **Compresión de imágenes** (`components/uploader/uploader.tsx`): `compressorjs`, JPEG 0.8, lado mayor ≤ 1200 px.
2. **Caché de la pantalla principal** (`lib/cache/home-cache.js`): en memoria, 10 min, por pestaña.
3. **Exportar/importar por laboratorio**: `loadSnapshot({ labIds })` en `components/exportData/snapshot.js`.

## 5. Fase 2 — HECHO (rama `feat/optimizacion-fase2`)

### 5.1 Resumen de cada laboratorio en su propio documento

`laboratorios/{id}.resumen` = `{ version, total, sinCodigo, pendienteImprimir, impreso, incongruentes, porValidar,
requiereValidacion, indice, indiceCompleto, actualizado }`.

- **Sin colección ni reglas nuevas**: las reglas actuales ya permiten al admin actualizar `laboratorios`.
- **Índice de búsqueda dentro del resumen** (cambio respecto a la guía original): `indice` guarda, por registro activo,
  `id` + los campos de `SEARCH_FIELDS` (recortados a 500 caracteres). Buscar por nombre cuesta **0 lecturas** y
  encuentra exactamente lo mismo que antes (verificado). Si el índice de un laboratorio pasara de 600 KB no se guarda
  (`indiceCompleto: false`) y la búsqueda lee los registros **solo al buscar** (≥ 2 letras, una vez por pestaña).
- **Código:** lógica pura en `lib/inventory/lab-summary.js` y `lib/codes/status.js`; escritura en
  `components/firebase/lab-summary.js` (`guardarResumenLab`, `recalcularResumenLab`, `recalcularTodosLosResumenes`);
  carga de la pantalla principal en `lib/home/load-home.js`.
- **Pantalla principal** (`pages/index.js`): solo `readLab()`. Respaldo si algún laboratorio no tiene resumen: lee
  `items` una vez; si es admin guarda los resúmenes (pasa una sola vez, en la 1.ª apertura tras desplegar), si es
  invitado los calcula en memoria sin escribir.
- **Cómo se mantiene al día** (cambio respecto a la guía: sin lecturas extra):
  - `pages/inventory.js`: al cargar o refrescar, el admin calcula el resumen con los registros **que ya leyó** y lo
    escribe **solo si cambió** (1 escritura). Así también se **corrige solo** si quedó desactualizado por cualquier
    camino. Al salir, deja el resumen y los registros en la caché de la pantalla principal: volver no lee nada.
  - `pages/index.js` `reloadLabStatus` (generar códigos, marcar impresas): relee ese laboratorio y guarda su resumen.
  - `pages/importar.js`: recalcula los laboratorios del archivo. `pages/bajas.js`: al restaurar un registro o un laboratorio.
  - `create-lab.js` / `addLabCard.js`: el laboratorio nace con resumen vacío.
  - `/diagnostico`: botón **«Recalcular resúmenes»** (usa lo que ya leyó: 0 lecturas, escribe solo lo que cambió).

### 5.2 Caché persistente — no hizo falta

Con 5.1 abrir la app cuesta 20 lecturas; no se implementó `localStorage`.

### 5.3 App Check y usuario invitado

- `firebaseConfig.js` inicia App Check con reCAPTCHA v3 **solo si existe** `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`.
  Sin la clave todo funciona igual. Activarlo es manual (sección 6, paso 4).
- La contraseña del invitado sigue siendo pública (`NEXT_PUBLIC_GUEST_PASSWORD`): cambiarla solo expulsa a quien ya la
  tiene. La protección real contra abuso es App Check.

### 5.4 Imágenes: miniaturas y caché del navegador

- `components/firebase/uploadImages.js`: sube la foto con `Cache-Control: public,max-age=31536000,immutable` y una
  miniatura (~400 px) en `images/miniatura_<nombre>` (misma carpeta: la cubren las reglas actuales de Storage).
  Devuelve `[1, url, nombre, urlMiniatura]`; los formularios guardan `imgThumbUrl`.
- `ZoomableImage` (prop `thumb`): tarjetas de registros y laboratorios y panel lateral muestran la miniatura; la foto
  completa solo en el detalle y en «Ver completa». Sin miniatura se muestra la foto completa (fotos viejas).
- Borrar o reemplazar una foto borra también su miniatura (`delete-blob.js`, `delete-item.js`, `delete-lab.js`).

### 5.5 `/diagnostico` más barato

Calcula «visibles» con la misma lectura de `items` (mismo filtro que `readItem`): ~3 200 → ~1 600 lecturas.

### 5.6 Papelera (adicional)

`components/firebase/trash.js` `planTrash`: reportes y fotos compartidas se consultan de 30 en 30 (`in`) en vez de
una consulta por registro. Mismo resultado exacto (verificado); 461 → 285 lecturas con 92 registros en la papelera.

## 6. Pasos manuales después de desplegar (en orden)

1. **Abrir la app como admin una vez** (crea los 20 resúmenes: ~1 600 lecturas, una sola vez). Revisar que los conteos
   de las tarjetas sean los de siempre; si algo no cuadra, `/diagnostico` → «Recalcular resúmenes».
2. **Fotos pesadas** (subidas sin compresión desde el 28/11): en vez de volver a subirlas a mano,
   `node scripts/recomprimir-fotos.js --desde=2026-11-28` (solo lista) y, si la lista está bien,
   `npm install --no-save sharp` y el mismo comando con `--apply`. Requiere `GOOGLE_APPLICATION_CREDENTIALS` y
   `--bucket=<proyecto>.appspot.com`. Respalda los originales en `backups/`, conserva el token (las URLs no cambian)
   y crea las miniaturas. Sin `--desde` revisa todas las fotos > 1 MB.
3. **Contraseña del invitado:** cambiarla en Firebase Authentication y en Vercel (`NEXT_PUBLIC_GUEST_PASSWORD`) + Redeploy.
4. **App Check:** Firebase → App Check → registrar la app web con reCAPTCHA v3 → poner la clave del sitio en Vercel
   (`NEXT_PUBLIC_RECAPTCHA_SITE_KEY`) + Redeploy → dejarlo en *monitorear* unos días → cuando las métricas muestren
   solo tráfico verificado, **aplicar** en Firestore y Storage.
5. **Controles de costo:** alerta de presupuesto en Google Cloud → Facturación → Presupuestos y alertas (p. ej. US$5,
   avisos al 50/90/100 %; avisa, no corta) y revisar **Firestore → Uso** y **Storage → Uso** los próximos días.

## 7. Pendiente / decisiones

1. **Refrescar solo lo editado** (no implementado; propuesto y no elegido por ahora): cada guardado en un registro
   relee todo el laboratorio (~82 lecturas). Releer solo el registro editado bajaría a ~2. Toca `ItemDetail`,
   `RecordCard`, `optionsItemCard` e `ItemComment`. Conviene si el admin hace muchas ediciones seguidas.
2. **Miniaturas de fotos viejas:** las crea el script del paso 6.2.
3. **Excel de todos con `collectionGroup`: descartado.** Se midió: de 4 311 lecturas, 2 639 son unidades que hay que leer
   igual; el cambio ahorraría ~52 lecturas y pediría una regla nueva. Lo que sí ayuda: usar el selector de laboratorios.
4. Mientras tanto: no abrir `/diagnostico` sin necesidad y evitar navegar datos en la consola de Firebase (también cuenta).

## 8. Cómo medir y probar

- `npm test`: pruebas unitarias (incluye resumen, carga de la pantalla principal, caché, miniaturas y el script de fotos).
- `npm run medir-lecturas`: corre los módulos reales contra la base demo (memoria) con datos del tamaño de producción,
  compara antes/después y **verifica** que conteos, avisos, búsqueda y papelera den lo mismo. No toca Firebase.
- `npm run dev:demo`: la app con la base demo. En la consola del navegador, `window.__lecturas()` muestra lecturas y
  escrituras desde que cargó la página (`window.__lecturas.reset()` para empezar de 0).
- Para probar con ~1 600 registros en el navegador: `node --no-warnings --import ./scripts/medir-lecturas/register.mjs
  scripts/medir-lecturas/exportar-datos-demo.mjs datos.json` y guardar el contenido en `localStorage`
  (`inventarios-demo-db-v3`).

## 9. Reglas para quien implemente

- Trabajar en una rama nueva desde `main`; no hacer `--force`, squash ni cambiar autores de commits.
- No publicar `firestore.rules` ni correr `scripts/migrate-v3.js --apply` / `scripts/recomprimir-fotos.js --apply` sin
  confirmación del dueño. (La fase 2 no necesita reglas nuevas.)
- No escribir contraseñas, llaves ni valores de variables de entorno en el repositorio.
- Si cambia la forma del resumen, subir `RESUMEN_VERSION` (`lib/inventory/lab-summary.js`): se recalculan solos.
- Antes de fusionar: `npm test`, `npm run medir-lecturas`, `next build` y probar en la vista previa de Vercel.

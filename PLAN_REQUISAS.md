# Plan: módulo de requisas

Fecha: 2026-12-11 · Estado: **implementado** en la rama `feat/requisas`, con las propuestas de la sección 1 aprobadas. Sin publicar (sección 11)

Crear o gestionar una requisa **nunca** escribe en `items` ni en `laboratorios`: las cantidades del inventario no cambian.

---

## 1. Decisiones (aprobadas: columna «Propuesta»)

| # | Decisión | Propuesta | Alternativa |
|---|---|---|---|
| D1 | ¿Dónde se valida que la cantidad pedida no supere la disponible? | **En la interfaz.** Las reglas de Firestore no pueden recorrer una lista ni consultar más de 10 documentos por escritura. Alguien con conocimientos técnicos podría enviar una cantidad falsa; el coordinador la vería y la rechazaría. No afecta al inventario. | Ruta de servidor `pages/api/requisas` con `firebase-admin`, que relee el inventario y valida todo. Requiere guardar una cuenta de servicio como secreto en Vercel. |
| D2 | ¿Qué requisas carga la lista del coordinador? | Las de uso **desde hace 30 días en adelante, más todas las Pendientes**. Un selector permite cambiar a «3 meses» o «Todas». Filtros y Excel trabajan sobre lo cargado, y la pantalla indica el período. | Cargar siempre todas: más simple, pero cada apertura cuesta 1 lectura por requisa histórica. |
| D3 | ¿Qué significa el filtro «por día»? | El día de **uso**. | El día de creación. |
| D4 | ¿El uso puede pasar de un día a otro? | No: una sola fecha, y la hora de fin debe ser posterior a la de inicio. | Permitir que cruce la medianoche. |
| D5 | ¿El PDF lleva fotos? | No: tabla con nombre, marca, modelo y cantidad. Incluir fotos exige configurar CORS en el bucket y descargarlas de nuevo. | Con fotos. |

Todo lo demás (24 h, estados, permisos, forma de los datos) sí se valida en las reglas.

---

## 2. Estructura de datos

Colección nueva `requisas/{id}`. Todo queda en un solo documento: abrir el detalle no cuesta lecturas extra.

```
requisas/{id}
  docente        string (3–100)
  labs           array (1–10)  [{ id, nombre }]  laboratorios de los ítems, con copia del nombre al crear
  inicio, fin    Timestamp     fecha y horas de uso (hora de Honduras, UTC-6)
  nota           string (0–500)
  items          array (1–50)  [{ id, idLab, nombre, marca, modelo, imagen, disponible, cantidad }]
  estado         'Pendiente' | 'Entregado' | 'Devuelto' | 'Rechazado' | 'Cancelado'
  creadaEn       serverTimestamp
  creadaPor      { uid, email }
  cambios        map           { Entregado: { fecha, por }, Devuelto: { fecha, por }, ... }
  motivo         string (0–500)  solo en Rechazado o Cancelado
  devolucion     { cantidades: { [itemId]: n }, observaciones }   solo en Devuelto
```

- **Los ítems se copian** en la requisa: si después se edita o elimina el registro, la requisa conserva lo que se pidió.
- **`cambios` es un mapa y no una lista** porque Firestore no admite `serverTimestamp()` dentro de listas. Cada estado
  ocurre como máximo una vez, así que el historial queda completo: `creadaEn` + `cambios`.
- **Número visible:** `REQ-` + los 6 primeros caracteres del id. Sirve para relacionar el PDF con la requisa sin un
  contador, que el invitado tendría que poder escribir.
- **Índices:** ninguno nuevo. Las consultas usan un solo campo (`estado` o `inicio`).

---

## 3. Roles

Se mantienen los **custom claims**, que el proyecto ya usa (`role == 'admin'`, leído en `hooks/useRole.js` y en
`firestore.rules`). Una colección de roles costaría una lectura extra en cada operación.

- Admin: cuenta con el claim `role: 'admin'`. Invitado: cualquier otra sesión, igual que en el resto de la app.
- Ningún correo queda escrito en el código.
- Nuevo `scripts/asignar-rol.js`: muestra el rol de una cuenta y, solo con `--apply`, lo cambia. Reemplaza a
  `asignarRoles.js`, que está en `.gitignore` y no existe en el repositorio.

```
node scripts/asignar-rol.js --email=<correo>                       (solo muestra)
node scripts/asignar-rol.js --email=<correo> --rol=admin --apply   (asigna)
```

Tras cambiar un rol hay que cerrar sesión y volver a entrar.

---

## 4. Reglas de seguridad

Bloque **agregado** a `firestore.rules` (allí está la versión completa). El resto no cambia.

```
match /requisas/{requisaId} {
  allow read: if isAdmin();                 // el invitado no lee ninguna, tampoco la que acaba de crear
  allow create: if signedIn() && requisaNuevaValida(request.resource.data);
  allow update: if isAdmin() && cambioDeEstadoValido(resource.data, request.resource.data);
  allow delete: if false;
}
```

`requisaNuevaValida`:
- Solo los campos previstos, con sus tipos y longitudes; `items` entre 1 y 50.
- `estado == 'Pendiente'`, `creadaEn == request.time`, `creadaPor.uid == request.auth.uid`.
- **`inicio >= request.time + duration.value(24, 'h')`** (hora del servidor, no la del navegador) y `fin > inicio`.
- Entre 1 y 10 laboratorios; cada uno existe, no está en la papelera y su nombre coincide. El máximo es 10 porque las
  reglas solo pueden consultar 10 documentos por escritura.

`cambioDeEstadoValido`:
- Solo pueden cambiar `estado`, `cambios`, `motivo` y `devolucion`. Docente, fechas e ítems son inmutables.
- Transiciones: Pendiente → Entregado, Rechazado o Cancelado; Entregado → Devuelto. Ninguna otra.
- `cambios[estadoNuevo].fecha == request.time` y no se altera el historial anterior.
- `devolucion` es obligatoria al pasar a Devuelto y no se admite en los demás casos; `motivo`, solo en Rechazado o Cancelado.

**Publicación.** Las reglas se publican **antes** que la app; si no, toda requisa sería rechazada. No se publican sin tu
confirmación, y antes hay que compararlas con las que están hoy en la consola de Firebase.

---

## 5. Interfaz

### 5.1 Encabezado de `pages/index.js`

| Botón | Admin | Invitado |
|---|:---:|:---:|
| Crear requisa | ✔ | ✔ |
| Requisas (junto a «Agregar laboratorio») | ✔ | — |
| Campana con contador | ✔ | — |

En las páginas de cada laboratorio no se agrega nada.

### 5.2 Modal «Crear requisa»

1. **Elegir laboratorio**, con buscador por nombre. Los que ya tienen ítems elegidos muestran cuántos.
2. **Formulario e ítems.** Encabezado fijo con «Solicitar requisa» y el resumen «3 ítems · 7 unidades · 2 laboratorios».
   Debajo: docente, fecha, hora de inicio, hora de fin, nota, buscador (nombre, marca o modelo) y lista de ítems.
3. **Confirmación** con «Descargar PDF». Al invitado se le avisa que no podrá volver a ver la requisa al cerrar.

- **Una requisa puede llevar ítems de varios laboratorios** (cambio pedido el 2026-12-12; antes era uno solo). El botón
  «Agregar de otro laboratorio» vuelve a la lista sin perder lo elegido, los datos del docente ni el horario.
- Todos los ítems comparten docente, fecha y horario, y la requisa tiene **un solo estado**: se entrega, rechaza o
  devuelve completa, no por laboratorio.
- La selección se guarda aparte de la lista: buscar o cambiar de laboratorio no borra nada. «Ver solo seleccionados»
  muestra los de todos los laboratorios, agrupados.
- El detalle, el PDF y la hoja «Ítems» del Excel indican de qué laboratorio es cada ítem.
- Ítems con cantidad 0 o inválida (p. ej. «doce») aparecen deshabilitados y con el motivo.
- Marca o modelo distintos entre unidades se muestran como «Varía por unidad», igual que hoy en el detalle.
- Las 24 h se validan al escribir y otra vez al enviar.

### 5.3 Modal «Requisas» y detalle (solo admin)

- **Lista:** docente, fecha y horas, «3× Osciloscopio, 2× Multímetro y 4 más», laboratorio y estado. Filtros por docente,
  día y estado; selector de período (D2); botón «Descargar Excel».
- **Detalle:** toda la información, historial y los botones que permite el estado actual. «Descargar PDF» siempre.
- **Rechazar o Cancelar:** diálogo con motivo opcional. **Entregado:** pide confirmación, porque no se puede deshacer.
- **Devuelto:** formulario con un contador por ítem (empieza en la cantidad solicitada) y observaciones. Después, el
  detalle muestra solicitada, devuelta y diferencia.

### 5.4 Campana

Una consulta de las Pendientes y Entregadas por carga de página. Al crear o gestionar una requisa en la misma pestaña el número se
ajusta en memoria. Cada notificación abre el detalle.

---

## 6. Rendimiento

| Requisito | Solución | Costo |
|---|---|---|
| Lista de laboratorios | `index.js` ya los tiene en memoria: se reutilizan nombre e id | 0 lecturas |
| Ítems de un laboratorio | Una lectura puntual al elegirlo, guardada en memoria durante la sesión | ~80 la primera vez, 0 después |
| Clics rápidos entre laboratorios | Se reutiliza la consulta en curso | 0 repetidas |
| Buscadores | Filtran en memoria | 0 |
| Campana y atrasadas | `where('estado', 'in', ['Pendiente', 'Entregado'])` | 1 por requisa abierta |
| Aviso de cruces | Requisas con uso ese mismo día, al abrir el detalle de una Pendiente | 1 por requisa de ese día |
| Laboratorios con muchos ítems | Se dibujan de 30 en 30 al hacer scroll, sobre datos ya cargados | 0 extra |

- El SDK web de Firestore no permite pedir solo algunos campos, pero aquí no hace falta: los laboratorios ya están leídos.
- Un error de lectura **no** se guarda en la caché. `readItem` actual devuelve `[]` ante un error y haría parecer vacío al
  laboratorio; por eso se usa `readLabRecords`, que sí avisa.
- Al salir de un inventario, sus registros recién leídos actualizan esta caché, para no mostrar cantidades viejas.

**Miniaturas.** No hace falta la extensión «Resize Images»: la app **ya crea** una miniatura de ~400 px
(`imgThumbUrl`) al subir una foto, y la forma de subirlas no cambia. Las fotos viejas sin miniatura muestran la original
(con carga diferida). Para crearlas se usa el script que ya existe; por defecto solo revisa fotos de más de 1 MB, así
que hay que indicar `--min-mb=0`:

```
node scripts/recomprimir-fotos.js --min-mb=0     (solo lista; aplicar requiere --apply y tu confirmación)
```

**Imágenes al volver a un laboratorio.** Las fotos viejas no tienen caché de un año y el navegador puede soltarlas de su
memoria al salir de la lista. `lib/imagen/retener.js` conserva las ya vistas (hasta 600) mientras la pestaña esté abierta.

---

## 7. Librerías

- **PDF:** `jspdf` + `jspdf-autotable` (nuevas). Se descargan solo al pulsar el botón, no al abrir la app.
- **Excel:** el `xlsx` que ya está en `vendor/`. Hoja «Requisas» (una fila por requisa) y hoja «Ítems» (una fila por ítem).
- **Pruebas de reglas:** `@firebase/rules-unit-testing` v3 (solo desarrollo), compatible con el Firebase 10 instalado.

---

## 8. Archivos

| Crear | Para qué |
|---|---|
| `lib/requisas/estados.js` | Estados y transiciones permitidas |
| `lib/requisas/validar.js` | 24 h, horario, cantidades y campos |
| `lib/requisas/formato.js` | Número, resumen corto, fechas, filtros y filas de Excel |
| `lib/requisas/*.test.mjs` | Pruebas de lo anterior |
| `lib/imagen/retener.js` | Que las fotos ya vistas no se descarguen otra vez |
| `lib/cache/lab-items-cache.js` (+ prueba) | Caché de ítems por sesión |
| `components/firebase/requisas.js` | Crear, leer y cambiar estado |
| `components/requisas/` | Modales de crear, lista, detalle y devolución; campana |
| `components/exportData/requisa-pdf.js`, `requisas-xlsx.js` | Descargas |
| `scripts/asignar-rol.js` | Ver o asignar roles |
| `tests/firestore-rules.test.mjs` | Reglas contra el emulador |

| Modificar | Cambio |
|---|---|
| `pages/index.js` | Botones, campana y modales |
| `pages/inventory.js` | Actualizar la caché de ítems al salir |
| `firestore.rules` | Bloque `requisas` |
| `demo/firestore.js`, `demo/seed.js` | Permisos de `requisas` y datos de ejemplo en el modo demo |
| `package.json`, `package-lock.json`, `README.md` | Dependencias, scripts y documentación |

---

## 9. Orden de implementación

1. Rama `feat/requisas` desde `main`.
2. Lógica pura (`lib/requisas`, caché) con sus pruebas.
3. Reglas y sus pruebas en el emulador.
4. Acceso a datos y modo demo.
5. Modal «Crear requisa» y PDF.
6. Lista, filtros, detalle, cambios de estado y devolución.
7. Campana y Excel.
8. `scripts/asignar-rol.js` y README.
9. Pruebas completas (sección 10) e informe de resultados.

---

## 10. Pruebas

- **Reglas (emulador):** el invitado crea, pero no lee, lista, edita ni borra; se rechazan 23 h 59 min, transiciones no
  permitidas y cambios de ítems. También se prueban las reglas existentes, que nunca se probaron.
- **Interfaz (modo demo, en navegador):** ambos usuarios, buscadores, encabezado fijo, 24 h, cantidades, estados,
  devolución, campana, PDF y Excel.
- **Inventario intacto:** comparar `items` y `laboratorios` antes y después de todo el recorrido.
- **Lecturas:** con el contador del modo demo (`window.__lecturas()`).
- **Regresión:** `npm test` (164 pruebas hoy en verde) y `next build`.

El emulador necesita una versión de Java más nueva que la 8 de este equipo. Se usará una copia portátil temporal, sin
instalar nada. **No se puede probar desde aquí** contra el Firebase real (no hay `.env`): las descargas de imágenes
reales en Network se comprueban en la vista previa de Vercel.

---

## 11. Pasos manuales del dueño, en orden

1. Comprobar que la cuenta de coordinación tiene el claim `role: 'admin'`.
2. Comparar las reglas de la consola con `firestore.rules` y publicarlas.
3. Publicar la app.
4. Recomendado: desactivar el registro libre de cuentas en Authentication, cambiar la contraseña del invitado (la anterior
   sigue en el historial de git) y activar App Check, que la app ya soporta.
5. Opcional: crear las miniaturas de las fotos viejas (sección 6).

---

## 12. Riesgos

- **Pedidos que se cruzan.** Como no se descuenta inventario, dos docentes pueden pedir las mismas unidades a la misma hora y
  ambas requisas serán válidas. El coordinador recibe un aviso (sección 13), pero nada se reserva ni se bloquea.
- **Cuenta de invitado compartida y pública.** Cualquiera que abra la página puede crear requisas, y el nombre del docente
  es texto libre, sin comprobar. App Check reduce los envíos automáticos, pero no confirma la identidad.
- **Cantidad disponible.** Es el campo `cantidad` del registro: incluye unidades dañadas o reportadas.
- **PDF del invitado.** Si cierra sin descargarlo, no puede recuperarlo; tendría que pedirlo a coordinación.

---

## 13. Avisos para el coordinador (agregados el 2026-12-12)

Se calculan al mostrarlos (`lib/requisas/avisos.js`): no se guardan, no cambian reglas ni índices y **no tocan `cantidad`**.

**Devoluciones atrasadas.** Una requisa Entregada se marca «Atrasada · 2 días» cuando pasa 1 hora desde su hora de fin.
Aparece en la lista (sin importar el período), el detalle, el filtro de estado y una sección propia de la campana, que se
pone roja. El número de la campana sigue siendo solo el de Pendientes. Se actualiza al recargar.

**Pedidos que se cruzan.** Al abrir una Pendiente se avisa de cada ítem que no alcanza, con las requisas que coinciden.
- Cuentan las Pendientes y Entregadas; los horarios seguidos no se cruzan.
- Se compara el momento de más unidades a la vez, no la suma de todo el día.
- Una atrasada sigue ocupando sus unidades hasta que se devuelva.
- La cantidad disponible es la que guardó la requisa más reciente de las que coinciden; no se relee el inventario.
- El docente no ve el aviso al pedir, porque el invitado no puede leer requisas.

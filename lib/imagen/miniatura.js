// Miniaturas de las fotos (PLAN_OPTIMIZACION_FIREBASE.md §5.4). Funciones puras (se prueban con node --test).
// Las tarjetas y listas muestran la miniatura (~400 px, ~30–60 KB); la foto de 1200 px solo se descarga en el detalle
// y en «Ver completa». Las fotos viejas no tienen miniatura: se sigue mostrando la grande.
//
// La miniatura vive en la MISMA carpeta que la foto (`images/`), con el prefijo `miniatura_`: así la cubren las mismas
// reglas de Storage que ya permiten subir y borrar en `images/` (no hacen falta reglas nuevas).

export const PREFIJO_MINIATURA = 'miniatura_';
export const OPCIONES_MINIATURA = { quality: 0.7, maxWidth: 400, maxHeight: 400 };

/** Nombre del archivo de la miniatura de una foto (`imgname`). */
export function nombreMiniatura(imgname) {
  return imgname ? `${PREFIJO_MINIATURA}${imgname}` : '';
}

/** Ruta en Storage de la miniatura que corresponde a una ruta de foto `images/<nombre>` (o null si no aplica). */
export function rutaMiniaturaDe(ruta) {
  const m = /^images\/([^/]+)$/.exec(ruta || '');
  if (!m || m[1].startsWith(PREFIJO_MINIATURA)) return null;
  return `images/${nombreMiniatura(m[1])}`;
}

/** URL para mostrar en tarjetas: la miniatura si existe, si no la foto completa. */
export function urlTarjeta(doc) {
  return doc?.imgThumbUrl || doc?.imgurl || '';
}

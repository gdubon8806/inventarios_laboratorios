// Miniaturas ya vistas en los modales de requisas. Las fotos viejas de Storage no tienen caché larga: si el navegador
// libera de su memoria una imagen que ya no está en pantalla, al volver a ese laboratorio la descargaría otra vez.
// Tener una referencia viva evita esa descarga mientras la pestaña esté abierta.
const MAX = 600; // se sueltan las más antiguas
const vistas = new Map(); // url -> Image

export function retenerImagen(url) {
  if (!url || url.startsWith('data:') || vistas.has(url)) return;
  const img = new Image();
  img.src = url; // ya está en memoria: no se descarga de nuevo
  vistas.set(url, img);
  if (vistas.size > MAX) vistas.delete(vistas.keys().next().value);
}

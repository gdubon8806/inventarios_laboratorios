// Caché en memoria de la pantalla principal (laboratorios con su `resumen` + registros si hubo que leerlos).
// Objetivo: al volver a la pantalla principal en la misma pestaña no leer nada.
// - Vive mientras la pestaña esté abierta (navegación interna de Next.js). Recargar la página la vacía.
// - Caduca a los TTL_MS (después se releen solo los laboratorios: ~20 lecturas).
// - Al salir del inventario de un laboratorio, ese inventario deja aquí su resumen y sus registros ya leídos
//   (patchLabInHomeCache): la pantalla principal muestra el conteo nuevo sin volver a leer.
// - Importar Excel, la papelera u otras acciones masivas invalidan todo (la próxima visita relee).

import { vaciarItemsLab } from './lab-items-cache.js';

export const TTL_MS = 10 * 60 * 1000;

let cache = null; // { at, isAdmin, labs, items }
let invalid = false;

/** Devuelve la caché válida o null. */
export function getHomeCache({ isAdmin, now = Date.now() } = {}) {
  if (!cache || invalid) return null;
  if (cache.isAdmin !== !!isAdmin) return null;
  if (now - cache.at > TTL_MS) return null;
  return { labs: cache.labs, items: cache.items };
}

/** Guarda una lectura COMPLETA (reinicia el reloj). `items` = registros leídos (o null si no hizo falta). */
export function setHomeCache({ isAdmin, labs, items = null, now = Date.now() }) {
  cache = { at: now, isAdmin: !!isAdmin, labs, items };
  invalid = false;
}

/** Actualiza el contenido sin reiniciar el reloj (cambios locales de la pantalla principal). */
export function updateHomeCache(partial) {
  if (!cache) return;
  cache = { ...cache, ...partial };
}

/**
 * Lo que dejó el inventario de un laboratorio al salir: su resumen nuevo (si cambió) y sus registros activos.
 * No lee nada: reemplaza en la caché el resumen del laboratorio y, si había registros en caché, los de ese laboratorio.
 */
export function patchLabInHomeCache(labId, { resumen, records } = {}) {
  if (!cache || !labId) return;
  const labs = resumen ? cache.labs.map((l) => (l.id === labId ? { ...l, resumen } : l)) : cache.labs;
  const items = Array.isArray(cache.items) && Array.isArray(records)
    ? [...cache.items.filter((i) => i.idLab !== labId), ...records]
    : cache.items;
  cache = { ...cache, labs, items };
}

export function invalidateHomeCache() {
  invalid = true;
  vaciarItemsLab(); // los ítems de «Crear requisa» también pudieron cambiar
}

/** Solo para pruebas. */
export function _resetHomeCache() {
  cache = null;
  invalid = false;
}

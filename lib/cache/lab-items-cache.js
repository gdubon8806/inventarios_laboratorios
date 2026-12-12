// Ítems de cada laboratorio para «Crear requisa», en memoria mientras la pestaña esté abierta (PLAN_REQUISAS.md §6).
// - La primera vez que se elige un laboratorio se lee de Firestore; después se reutiliza (0 lecturas).
// - Se guarda la promesa, así dos clics rápidos comparten la misma consulta. Un error NO queda guardado.
// - Al salir de un inventario sus registros recién leídos reemplazan los de aquí (cantidades al día, sin releer).
import { itemsPedibles } from '../requisas/validar.js';

const porLab = new Map(); // labId -> Promise<items>

/** `leer(labId)` debe devolver los registros y LANZAR si falla. */
export function obtenerItemsLab(labId, leer) {
  if (!porLab.has(labId)) {
    const promesa = Promise.resolve().then(() => leer(labId)).then(itemsPedibles);
    porLab.set(labId, promesa);
    promesa.catch(() => { if (porLab.get(labId) === promesa) porLab.delete(labId); });
  }
  return porLab.get(labId);
}

/** Registros ya leídos en otra pantalla. Vacío puede ser un error de lectura (readItem devuelve []): se olvida. */
export function actualizarItemsLab(labId, registros) {
  if (!labId) return;
  if (registros?.length) porLab.set(labId, Promise.resolve(itemsPedibles(registros)));
  else porLab.delete(labId);
}

export function vaciarItemsLab() {
  porLab.clear();
}

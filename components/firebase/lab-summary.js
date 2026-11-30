// Guarda y recalcula el resumen de cada laboratorio en `laboratorios/{id}.resumen` (PLAN_OPTIMIZACION_FIREBASE.md §5.1).
// Solo el admin puede escribirlo (las reglas actuales ya permiten `update` de laboratorios al admin: no hacen falta reglas nuevas).
// No usa auditFields(): recalcular conteos no es una edición del laboratorio.
import { collection, doc, getDocs, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { firestore } from '../../firebaseConfig';
import { readLabRecords } from './generate-missing-codes';
import { computeLabSummary, groupByLab, sameSummary } from '../../lib/inventory/lab-summary';

/**
 * Guarda el resumen calculado con registros que YA están en memoria (0 lecturas, 1 escritura si cambió).
 * `actual` = resumen que ya tiene el laboratorio (si coincide no se escribe nada).
 * -> el resumen nuevo, o null si no se pudo guardar (p. ej. el usuario es invitado). Nunca lanza.
 */
export async function guardarResumenLab(labId, records, actual = undefined) {
  const resumen = computeLabSummary(records);
  if (actual !== undefined && sameSummary(actual, resumen)) return actual;
  try {
    await updateDoc(doc(firestore, 'laboratorios', labId), { resumen: { ...resumen, actualizado: serverTimestamp() } });
    return { ...resumen, actualizado: new Date() };
  } catch (error) {
    console.warn('No se pudo guardar el resumen del laboratorio', labId, error?.code ?? error);
    return null;
  }
}

/** Lee los registros de UN laboratorio y guarda su resumen. -> { resumen, records } (resumen null si falló). */
export async function recalcularResumenLab(labId, actual = undefined) {
  const records = await readLabRecords(labId);
  return { resumen: await guardarResumenLab(labId, records, actual), records };
}

/**
 * Recalcula el resumen de TODOS los laboratorios dados (solo admin).
 * Si no se pasan `items`, hace UNA lectura de la colección `items`. Escribe solo los que cambiaron, en lotes.
 * -> { resumenes: { [labId]: resumen }, items, escritos }
 */
export async function recalcularTodosLosResumenes(labs, items = null) {
  let todos = items;
  if (!todos) {
    const snap = await getDocs(collection(firestore, 'items'));
    todos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.activo !== false && r.idLab);
  }
  const porLab = groupByLab(todos);
  const resumenes = {};
  const cambios = [];
  for (const lab of labs) {
    const r = computeLabSummary(porLab[lab.id] ?? []);
    resumenes[lab.id] = r;
    if (!sameSummary(lab.resumen, r)) cambios.push([lab.id, r]);
  }
  // writeBatch admite 500 operaciones: se parte en lotes por si hubiera muchos laboratorios.
  for (let i = 0; i < cambios.length; i += 400) {
    const batch = writeBatch(firestore);
    for (const [id, r] of cambios.slice(i, i + 400)) {
      batch.update(doc(firestore, 'laboratorios', id), { resumen: { ...r, actualizado: serverTimestamp() } });
    }
    await batch.commit();
  }
  return { resumenes, items: todos, escritos: cambios.length };
}

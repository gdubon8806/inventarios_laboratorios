// Carga de la pantalla principal (PLAN_OPTIMIZACION_FIREBASE.md §5.1). Sin React ni Firebase directos: recibe las
// funciones de lectura en `deps`, así se prueba y se mide con node --test y el modo demo.
//
// Normal: solo lee `laboratorios` (~20 lecturas); conteos, incongruentes y búsqueda salen de `lab.resumen`.
// Respaldo (algún laboratorio sin resumen o con otra versión): lee `items` una vez; si es admin guarda los resúmenes
// (la próxima apertura ya es barata); si es invitado los calcula en memoria sin escribir.
import {
  computeLabSummary, groupByLab, isSummaryValid, searchRecordsFromLabs, statusFromSummary,
} from '../inventory/lab-summary.js';

/**
 * deps: { readLab(): labs[], readAllActiveItems(): { items, error }, recalcularTodos(labs, items): { resumenes } }
 * -> { labs (cada uno con `resumen`), items (registros leídos en el respaldo, o null), error }
 */
export async function loadHomeData({ isAdmin, deps }) {
  const labs = await deps.readLab();
  if (labs.every((l) => isSummaryValid(l.resumen))) return { labs, items: null, error: null };

  const all = await deps.readAllActiveItems();
  if (all.error) return { labs, items: [], error: all.error };

  let resumenes = null;
  if (isAdmin) {
    try {
      ({ resumenes } = await deps.recalcularTodos(labs, all.items));
    } catch (error) {
      console.warn('No se pudieron guardar los resúmenes de los laboratorios:', error?.code ?? error);
    }
  }
  const porLab = resumenes ? null : groupByLab(all.items);
  const conResumen = labs.map((l) => ({
    ...l,
    resumen: resumenes?.[l.id] ?? (isSummaryValid(l.resumen) ? l.resumen : computeLabSummary(porLab?.[l.id] ?? [])),
  }));
  return { labs: conResumen, items: all.items, error: null };
}

/** Conteos por laboratorio para las tarjetas y el panel. -> { [labId]: status } */
export function statusesFromLabs(labs) {
  const out = {};
  for (const l of labs ?? []) {
    const s = statusFromSummary(l.resumen);
    if (s) out[l.id] = s;
  }
  return out;
}

/** Registros con `requiereValidacion` por laboratorio (solo admin ve el aviso). -> { [labId]: n } */
export function incongruentesFromLabs(labs) {
  const out = {};
  for (const l of labs ?? []) if (isSummaryValid(l.resumen) && l.resumen.requiereValidacion) out[l.id] = l.resumen.requiereValidacion;
  return out;
}

/**
 * Registros donde buscar por texto: los que ya se leyeron (respaldo) o el índice de cada laboratorio.
 * null = hace falta leer `items` (algún laboratorio no tiene índice completo).
 */
export function searchRecords(labs, items) {
  if (Array.isArray(items)) return items;
  return searchRecordsFromLabs(labs);
}

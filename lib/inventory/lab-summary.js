// Resumen de un laboratorio guardado en su propio documento `laboratorios/{id}.resumen` (PLAN_OPTIMIZACION_FIREBASE.md §5.1).
// La pantalla principal ya lee todos los laboratorios: con el resumen saca los conteos y la búsqueda por nombre
// sin leer la colección `items` (~20 lecturas en vez de ~1 600).
// Funciones puras: sin Firebase (se prueban con node --test).
import { computeLabCodeStatus } from '../codes/status.js';
import { SEARCH_FIELDS } from './stats.js';

// Subir la versión si cambia la forma del resumen: los laboratorios con otra versión se recalculan.
export const RESUMEN_VERSION = 1;

// Límites del índice de búsqueda dentro del documento (Firestore admite 1 MiB por documento).
export const MAX_CAMPO = 500; // caracteres por campo en el índice
export const MAX_INDICE_BYTES = 600_000; // si el índice de un laboratorio pasa de esto, no se guarda (la búsqueda lee bajo demanda)

const CONTEOS = ['total', 'sinCodigo', 'pendienteImprimir', 'impreso', 'incongruentes', 'porValidar', 'requiereValidacion'];
const asText = (v) => (Array.isArray(v) ? v.filter((x) => x != null && x !== '').join(' ') : v == null ? '' : String(v));

/** Entrada del índice: solo los campos que usa la búsqueda (SEARCH_FIELDS) + id, recortados y sin vacíos. */
export function indexEntry(r) {
  const e = { id: r.id };
  for (const { key } of SEARCH_FIELDS) {
    const t = asText(r[key]).trim();
    if (t) e[key] = t.length > MAX_CAMPO ? t.slice(0, MAX_CAMPO) : t;
  }
  return e;
}

/** Tamaño aproximado (bytes UTF-8) de un valor al guardarlo. */
export function approxBytes(v) {
  return new TextEncoder().encode(JSON.stringify(v)).length;
}

/**
 * Resumen a partir de los registros de UN laboratorio (los inactivos se ignoran).
 * -> { version, total, sinCodigo, pendienteImprimir, impreso, incongruentes, porValidar, requiereValidacion,
 *      indice: [{ id, equipo, marca, ... }] | null, indiceCompleto }
 */
export function computeLabSummary(records) {
  const activos = (records ?? []).filter((r) => r && r.activo !== false);
  const conteos = computeLabCodeStatus(activos);
  const requiereValidacion = activos.filter((r) => r.requiereValidacion === true).length;
  let indice = activos.map(indexEntry).sort((a, b) => (a.id > b.id ? 1 : a.id < b.id ? -1 : 0));
  let indiceCompleto = true;
  if (approxBytes(indice) > MAX_INDICE_BYTES) { indice = null; indiceCompleto = false; }
  return { version: RESUMEN_VERSION, ...conteos, requiereValidacion, indice, indiceCompleto };
}

/** Resumen de un laboratorio sin registros (al crearlo). */
export function emptyLabSummary() {
  return computeLabSummary([]);
}

/** ¿El resumen guardado sirve (existe y tiene la versión actual)? */
export function isSummaryValid(resumen) {
  return !!resumen && typeof resumen === 'object' && resumen.version === RESUMEN_VERSION && typeof resumen.total === 'number';
}

/** ¿Dos resúmenes son iguales en conteos e índice? (se ignora `actualizado`) — evita escrituras innecesarias. */
export function sameSummary(a, b) {
  if (!isSummaryValid(a) || !isSummaryValid(b)) return false;
  if (CONTEOS.some((k) => a[k] !== b[k])) return false;
  if (a.indiceCompleto !== b.indiceCompleto) return false;
  return JSON.stringify(a.indice ?? null) === JSON.stringify(b.indice ?? null);
}

/** Agrupa registros activos por laboratorio. -> { [idLab]: records[] } */
export function groupByLab(items) {
  const out = {};
  for (const it of items ?? []) {
    if (!it || it.activo === false || !it.idLab) continue;
    (out[it.idLab] ||= []).push(it);
  }
  return out;
}

/** Estado de la tarjeta (mismo formato que computeLabCodeStatus) a partir del resumen. */
export function statusFromSummary(resumen) {
  if (!isSummaryValid(resumen)) return undefined;
  const { total, sinCodigo, pendienteImprimir, impreso, incongruentes, porValidar } = resumen;
  return { total, sinCodigo, pendienteImprimir, impreso, incongruentes, porValidar };
}

/**
 * Registros para la búsqueda global, sacados de los índices de los laboratorios.
 * -> array de { id, idLab, equipo, ... } o null si algún laboratorio no tiene índice completo (hay que leer `items`).
 */
export function searchRecordsFromLabs(labs) {
  const out = [];
  for (const lab of labs ?? []) {
    const r = lab.resumen;
    if (!isSummaryValid(r) || !r.indiceCompleto || !Array.isArray(r.indice)) return null;
    for (const e of r.indice) out.push({ ...e, idLab: lab.id });
  }
  return out;
}

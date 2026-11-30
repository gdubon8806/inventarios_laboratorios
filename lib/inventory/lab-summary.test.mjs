import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CAMPO, MAX_INDICE_BYTES, RESUMEN_VERSION, computeLabSummary, emptyLabSummary, groupByLab, indexEntry,
  isSummaryValid, sameSummary, searchRecordsFromLabs, statusFromSummary,
} from './lab-summary.js';
import { computeLabCodeStatus } from '../codes/status.js';
import { matchRecord } from './stats.js';
import { normalizeText } from '../codes/normalize.js';

const recs = [
  { id: 'a', idLab: 'L1', equipo: 'Microscopio', tipo: 'Equipo', cantidad: 2, marca: 'Olympus', estadoCodigo: 'impreso', codigo: 'EQU-000001' },
  { id: 'b', idLab: 'L1', equipo: 'Silla', tipo: 'Mobiliario', cantidad: 3, estadoCodigo: 'sinCodigo' },
  { id: 'c', idLab: 'L1', equipo: 'Raro', tipo: 'Equipo', cantidad: 'muchos', estadoCodigo: 'sinCodigo', requiereValidacion: true },
  { id: 'd', idLab: 'L1', equipo: 'Dado de baja', tipo: 'Equipo', cantidad: 1, activo: false, requiereValidacion: true },
];

test('los conteos coinciden con computeLabCodeStatus y cuentan requiereValidacion solo en activos', () => {
  const r = computeLabSummary(recs);
  const { total, sinCodigo, pendienteImprimir, impreso, incongruentes, porValidar } = r;
  assert.deepEqual({ total, sinCodigo, pendienteImprimir, impreso, incongruentes, porValidar }, computeLabCodeStatus(recs));
  assert.equal(r.total, 3);
  assert.equal(r.requiereValidacion, 1);
  assert.equal(r.version, RESUMEN_VERSION);
  assert.deepEqual(statusFromSummary(r), computeLabCodeStatus(recs));
});

test('el índice tiene solo activos, los campos de búsqueda y busca igual que el registro completo', () => {
  const r = computeLabSummary(recs);
  assert.deepEqual(r.indice.map((e) => e.id), ['a', 'b', 'c']);
  assert.equal(r.indiceCompleto, true);
  const a = r.indice[0];
  assert.deepEqual(a, { id: 'a', equipo: 'Microscopio', tipo: 'Equipo', marca: 'Olympus', codigo: 'EQU-000001' });
  for (const q of ['micro olympus', 'EQU-000001', 'silla mobiliario', 'nada']) {
    for (const rec of recs.slice(0, 3)) {
      const e = r.indice.find((x) => x.id === rec.id);
      assert.deepEqual(matchRecord(e, q, normalizeText), matchRecord(rec, q, normalizeText), `${q} / ${rec.id}`);
    }
  }
});

test('el índice recorta campos largos y une listas', () => {
  const e = indexEntry({ id: 'x', observaciones: 'z'.repeat(MAX_CAMPO + 50), numeroSerie: ['S1', 'S2'] });
  assert.equal(e.observaciones.length, MAX_CAMPO);
  assert.equal(e.numeroSerie, 'S1 S2');
});

test('si el índice es demasiado grande no se guarda (la búsqueda leerá bajo demanda)', () => {
  const muchos = Array.from({ length: Math.ceil(MAX_INDICE_BYTES / 900) + 10 }, (_, i) => ({
    id: `r${i}`, idLab: 'L', equipo: 'e'.repeat(450), observaciones: 'o'.repeat(450), tipo: 'Equipo', cantidad: 1,
  }));
  const r = computeLabSummary(muchos);
  assert.equal(r.indice, null);
  assert.equal(r.indiceCompleto, false);
  assert.equal(r.total, muchos.length);
});

test('validez y comparación de resúmenes', () => {
  assert.equal(isSummaryValid(undefined), false);
  assert.equal(isSummaryValid({ version: RESUMEN_VERSION - 1, total: 0 }), false);
  assert.equal(isSummaryValid(emptyLabSummary()), true);
  const a = computeLabSummary(recs);
  assert.equal(sameSummary(a, { ...computeLabSummary(recs), actualizado: new Date() }), true);
  assert.equal(sameSummary(a, computeLabSummary(recs.slice(0, 2))), false);
  const renombrado = recs.map((r) => (r.id === 'b' ? { ...r, equipo: 'Silla nueva' } : r));
  assert.equal(sameSummary(a, computeLabSummary(renombrado)), false, 'un cambio de nombre cambia el índice');
});

test('groupByLab ignora inactivos y registros sin laboratorio', () => {
  const g = groupByLab([...recs, { id: 'e' }, { id: 'f', idLab: 'L2' }]);
  assert.deepEqual(Object.keys(g).sort(), ['L1', 'L2']);
  assert.equal(g.L1.length, 3);
});

test('searchRecordsFromLabs junta los índices con su idLab o devuelve null si falta uno', () => {
  const labs = [{ id: 'L1', resumen: computeLabSummary(recs) }, { id: 'L2', resumen: emptyLabSummary() }];
  const out = searchRecordsFromLabs(labs);
  assert.equal(out.length, 3);
  assert.ok(out.every((r) => r.idLab === 'L1'));
  assert.equal(searchRecordsFromLabs([...labs, { id: 'L3' }]), null);
  assert.equal(searchRecordsFromLabs([{ id: 'L4', resumen: { ...emptyLabSummary(), indice: null, indiceCompleto: false } }]), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { incongruentesFromLabs, loadHomeData, searchRecords, statusesFromLabs } from './load-home.js';
import { computeLabSummary, emptyLabSummary } from '../inventory/lab-summary.js';

const items = [
  { id: 'a', idLab: 'L1', equipo: 'Microscopio', tipo: 'Equipo', cantidad: 1, estadoCodigo: 'sinCodigo' },
  { id: 'b', idLab: 'L2', equipo: 'Mesa', tipo: 'Mobiliario', cantidad: 'x', requiereValidacion: true },
];

function fakeDeps(labs, { error = null, failWrite = false } = {}) {
  const calls = { readLab: 0, readAllActiveItems: 0, recalcularTodos: 0 };
  return {
    calls,
    deps: {
      readLab: async () => { calls.readLab++; return labs; },
      readAllActiveItems: async () => { calls.readAllActiveItems++; return { items: error ? [] : items, error }; },
      recalcularTodos: async (ls, its) => {
        calls.recalcularTodos++;
        if (failWrite) throw Object.assign(new Error('denied'), { code: 'permission-denied' });
        const resumenes = {};
        for (const l of ls) resumenes[l.id] = computeLabSummary(its.filter((i) => i.idLab === l.id));
        return { resumenes };
      },
    },
  };
}

test('con todos los resúmenes: solo lee laboratorios', async () => {
  const labs = [{ id: 'L1', resumen: computeLabSummary([items[0]]) }, { id: 'L2', resumen: computeLabSummary([items[1]]) }];
  const { deps, calls } = fakeDeps(labs);
  const r = await loadHomeData({ isAdmin: true, deps });
  assert.deepEqual(calls, { readLab: 1, readAllActiveItems: 0, recalcularTodos: 0 });
  assert.equal(r.items, null);
  assert.equal(statusesFromLabs(r.labs).L1.sinCodigo, 1);
  assert.deepEqual(incongruentesFromLabs(r.labs), { L2: 1 });
  assert.deepEqual(searchRecords(r.labs, r.items).map((x) => x.id).sort(), ['a', 'b']);
});

test('admin sin resumen: lee items una vez y guarda los resúmenes', async () => {
  const { deps, calls } = fakeDeps([{ id: 'L1' }, { id: 'L2', resumen: emptyLabSummary() }]);
  const r = await loadHomeData({ isAdmin: true, deps });
  assert.deepEqual(calls, { readLab: 1, readAllActiveItems: 1, recalcularTodos: 1 });
  assert.equal(r.labs[0].resumen.total, 1);
  assert.equal(r.labs[1].resumen.total, 1, 'el resumen viejo se reemplaza por el recalculado');
  assert.equal(r.items.length, 2);
});

test('invitado sin resumen: calcula en memoria y no intenta escribir', async () => {
  const { deps, calls } = fakeDeps([{ id: 'L1' }, { id: 'L2' }]);
  const r = await loadHomeData({ isAdmin: false, deps });
  assert.equal(calls.recalcularTodos, 0);
  assert.equal(statusesFromLabs(r.labs).L2.incongruentes, 1);
});

test('si guardar falla, igual muestra los conteos calculados', async () => {
  const { deps } = fakeDeps([{ id: 'L1' }], { failWrite: true });
  const r = await loadHomeData({ isAdmin: true, deps });
  assert.equal(r.labs[0].resumen.total, 1);
});

test('error al leer items se informa', async () => {
  const { deps } = fakeDeps([{ id: 'L1' }], { error: 'permission-denied: x' });
  const r = await loadHomeData({ isAdmin: true, deps });
  assert.equal(r.error, 'permission-denied: x');
});

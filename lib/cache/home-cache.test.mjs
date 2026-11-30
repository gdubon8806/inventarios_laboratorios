import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TTL_MS, _resetHomeCache, getHomeCache, invalidateHomeCache, patchLabInHomeCache, setHomeCache, updateHomeCache,
} from './home-cache.js';

const base = { isAdmin: true, labs: [{ id: 'L1', resumen: { total: 1 } }, { id: 'L2' }], items: null };

test('sin caché o caducada -> null', () => {
  _resetHomeCache();
  assert.equal(getHomeCache({ isAdmin: true }), null);
  setHomeCache({ ...base, now: 1000 });
  assert.ok(getHomeCache({ isAdmin: true, now: 1000 + TTL_MS }));
  assert.equal(getHomeCache({ isAdmin: true, now: 1001 + TTL_MS }), null);
});

test('otro rol no reutiliza la caché', () => {
  _resetHomeCache();
  setHomeCache({ ...base, now: 0 });
  assert.equal(getHomeCache({ isAdmin: false, now: 1 }), null);
});

test('el inventario deja su resumen nuevo: la caché lo usa sin releer', () => {
  _resetHomeCache();
  setHomeCache({ ...base, now: 0 });
  patchLabInHomeCache('L1', { resumen: { total: 5 }, records: [{ id: 'x', idLab: 'L1' }] });
  const c = getHomeCache({ isAdmin: true, now: 1 });
  assert.deepEqual(c.labs[0].resumen, { total: 5 });
  assert.deepEqual(c.labs[1], { id: 'L2' });
  assert.equal(c.items, null); // sin registros en caché no se agregan
});

test('con registros en caché se reemplazan solo los del laboratorio visitado', () => {
  _resetHomeCache();
  setHomeCache({ ...base, items: [{ id: 'a', idLab: 'L1' }, { id: 'b', idLab: 'L2' }], now: 0 });
  patchLabInHomeCache('L1', { records: [{ id: 'c', idLab: 'L1' }] });
  const c = getHomeCache({ isAdmin: true, now: 1 });
  assert.deepEqual(c.items.map((i) => i.id).sort(), ['b', 'c']);
  assert.deepEqual(c.labs[0].resumen, { total: 1 }); // sin resumen nuevo no cambia
});

test('invalidar todo obliga a una lectura completa; setHomeCache lo restablece', () => {
  _resetHomeCache();
  setHomeCache({ ...base, now: 0 });
  invalidateHomeCache();
  assert.equal(getHomeCache({ isAdmin: true, now: 1 }), null);
  setHomeCache({ ...base, now: 2 });
  assert.ok(getHomeCache({ isAdmin: true, now: 3 }));
});

test('updateHomeCache cambia el contenido sin reiniciar el reloj', () => {
  _resetHomeCache();
  setHomeCache({ ...base, now: 0 });
  updateHomeCache({ labs: [{ id: 'L9' }] });
  assert.deepEqual(getHomeCache({ isAdmin: true, now: 1 }).labs, [{ id: 'L9' }]);
  assert.equal(getHomeCache({ isAdmin: true, now: TTL_MS + 1 }), null);
});

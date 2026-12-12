import test from 'node:test';
import assert from 'node:assert/strict';
import { actualizarItemsLab, obtenerItemsLab, vaciarItemsLab } from './lab-items-cache.js';
import { invalidateHomeCache } from './home-cache.js';

const lector = () => {
  const f = async (id) => { f.n += 1; return [{ id: `${id}-1`, equipo: 'X', cantidad: 2 }]; };
  f.n = 0;
  return f;
};

test('lee una sola vez por laboratorio, también con clics simultáneos', async () => {
  vaciarItemsLab();
  const leer = lector();
  await Promise.all([obtenerItemsLab('A', leer), obtenerItemsLab('A', leer)]);
  await obtenerItemsLab('B', leer);
  await obtenerItemsLab('A', leer);
  assert.equal(leer.n, 2);
});

test('un error no queda guardado: se puede reintentar', async () => {
  vaciarItemsLab();
  await assert.rejects(obtenerItemsLab('A', async () => { throw new Error('red'); }));
  const leer = lector();
  assert.equal((await obtenerItemsLab('A', leer)).length, 1);
  assert.equal(leer.n, 1);
});

test('el inventario deja sus registros nuevos; una lista vacía o una importación obliga a releer', async () => {
  vaciarItemsLab();
  const leer = lector();
  actualizarItemsLab('A', [{ id: 'n', equipo: 'Nuevo', cantidad: 9 }]);
  assert.equal((await obtenerItemsLab('A', leer))[0].disponible, 9);
  assert.equal(leer.n, 0);
  actualizarItemsLab('A', []);
  await obtenerItemsLab('A', leer);
  assert.equal(leer.n, 1);
  invalidateHomeCache();
  await obtenerItemsLab('A', leer);
  assert.equal(leer.n, 2);
});

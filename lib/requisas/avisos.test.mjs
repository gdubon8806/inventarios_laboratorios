import test from 'node:test';
import assert from 'node:assert/strict';
import { ATRASADAS, buscarCruces, estaAtrasada, textoAtraso } from './avisos.js';
import { fechaDesde } from './fechas.js';
import { filtrarRequisas, normalizarRequisa } from './requisa.js';

const AHORA = fechaDesde('2026-12-12', '09:00');
const h = (hora, dia = '2026-12-14') => fechaDesde(dia, hora);
const req = (id, inicio, fin, cantidad, extra = {}) => normalizarRequisa(id, {
  docente: id, inicio, fin, estado: 'Pendiente', creadaEn: fechaDesde('2026-12-11', '10:00'),
  items: [{ id: 'osc', nombre: 'Osciloscopio', cantidad, disponible: 8 }], ...extra,
});
const maria = req('maria', h('08:00'), h('10:00'), 6);
const carlos = req('carlos', h('09:00'), h('11:00'), 5);

test('atrasada: solo Entregadas y después de 1 hora de gracia', () => {
  const r = req('a', h('08:00'), h('10:00'), 1, { estado: 'Entregado' });
  assert.equal(estaAtrasada(r, h('11:00')), false);
  assert.equal(estaAtrasada(r, h('11:01')), true);
  for (const estado of ['Pendiente', 'Devuelto', 'Rechazado', 'Cancelado']) assert.equal(estaAtrasada({ ...r, estado }, h('23:00')), false);
  assert.equal(estaAtrasada({ ...r, fin: null }, h('23:00')), false);
  assert.equal(textoAtraso(r, h('13:30')), '3 h');
  assert.equal(textoAtraso(r, h('10:00', '2026-12-15')), '1 día');
  assert.equal(textoAtraso(r, h('09:00', '2026-12-17')), '2 días');
  assert.deepEqual(filtrarRequisas([r, maria], { estado: ATRASADAS }, h('12:00')).map((x) => x.id), ['a']);
});

test('cruce: el ejemplo 6 + 5 de 8, visto desde las dos requisas', () => {
  for (const [a, b] of [[maria, carlos], [carlos, maria]]) {
    const [c, ...resto] = buscarCruces(a, [maria, carlos], AHORA);
    assert.equal(resto.length, 0);
    assert.deepEqual([c.pedidas, c.disponible, c.otras.map((o) => o.requisa.id)], [11, 8, [b.id]]);
  }
});

test('no hay cruce: horarios seguidos, otro día, alcanza, otro ítem o estado final', () => {
  const con = (o) => buscarCruces(maria, [maria, o], AHORA).length;
  assert.equal(con(req('x', h('10:00'), h('12:00'), 8)), 0);
  assert.equal(con(req('x', h('06:00'), h('08:00'), 8)), 0);
  assert.equal(con(req('x', h('08:00', '2026-12-15'), h('10:00', '2026-12-15'), 8)), 0);
  assert.equal(con(req('x', h('08:00'), h('10:00'), 2)), 0); // 6 + 2 = 8 exactos
  assert.equal(con({ ...carlos, items: [{ ...carlos.items[0], id: 'otro' }] }), 0);
  for (const estado of ['Devuelto', 'Rechazado', 'Cancelado']) assert.equal(con({ ...carlos, estado }), 0);
  assert.equal(con({ ...carlos, estado: 'Entregado' }), 1);
});

test('dos pedidos que coinciden con este pero no entre sí no se suman', () => {
  const larga = req('larga', h('08:00'), h('12:00'), 3);
  const b = req('b', h('08:00'), h('10:00'), 4);
  const c = req('c', h('10:00'), h('12:00'), 5);
  assert.equal(buscarCruces(larga, [b, c], AHORA).length, 0); // 7 y 8 a la vez, no 12
  const d = req('d', h('09:00'), h('11:00'), 1);
  const [x] = buscarCruces(larga, [b, c, d], AHORA); // de 10 a 11: 3 + 5 + 1
  assert.deepEqual([x.pedidas, x.otras.map((o) => o.requisa.id)], [9, ['c', 'd']]);
});

test('una atrasada ocupa sus unidades hasta devolverse; una entregada en su horario, no', () => {
  const vieja = req('vieja', h('08:00', '2026-12-10'), h('10:00', '2026-12-10'), 3, { estado: 'Entregado' });
  const [c] = buscarCruces(maria, [vieja], AHORA);
  assert.deepEqual([c.pedidas, c.otras[0].atrasada], [9, true]);
  const hoy = req('hoy', h('08:00', '2026-12-12'), h('10:00', '2026-12-12'), 3, { estado: 'Entregado' });
  assert.equal(buscarCruces(maria, [hoy], AHORA).length, 0);
});

test('disponible: usa el dato de la requisa más reciente; no modifica nada', () => {
  const nueva = req('nueva', h('09:00'), h('11:00'), 5, {
    creadaEn: fechaDesde('2026-12-12', '08:00'), items: [{ id: 'osc', nombre: 'Osciloscopio', cantidad: 5, disponible: 20 }],
  });
  const copia = structuredClone([maria, nueva]);
  assert.equal(buscarCruces(maria, [maria, nueva], AHORA).length, 0);
  assert.deepEqual([maria, nueva], copia);
  // Ítems sin id real (documento mal formado) no se confunden entre sí
  const rara = (id) => normalizarRequisa(id, { inicio: h('08:00'), fin: h('10:00'), items: [{ nombre: 'X', cantidad: 9 }] });
  assert.equal(buscarCruces(rara('1'), [rara('2')], AHORA).length, 0);
});

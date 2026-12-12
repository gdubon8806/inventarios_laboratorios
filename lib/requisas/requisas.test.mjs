import test from 'node:test';
import assert from 'node:assert/strict';
import { ESTADOS, puedePasar } from './estados.js';
import { diaDe, fechaDesde, formatoFechaHora, formatoHora, serieExcel } from './fechas.js';
import { devolucionValida, inicioMinimo, itemPedible, itemsPedibles, MAX_ITEMS, validarRequisa } from './validar.js';
import {
  agruparPorLab, buscarItems, buscarLaboratorios, filtrarRequisas, historial, normalizarRequisa, numeroRequisa, resumenItems, resumenLabs,
} from './requisa.js';

const AHORA = new Date('2026-12-11T10:00:00-06:00');
const item = (extra = {}) => itemPedible({ id: 'a', equipo: 'Osciloscopio', cantidad: 8, ...extra });
const form = { docente: 'Ana Pérez', fecha: '2026-12-12', horaInicio: '10:00', horaFin: '12:00', nota: '' };
const sel = [{ item: item(), cantidad: 2 }];

test('solo se permiten los cambios de estado del flujo', () => {
  const permitidos = ESTADOS.flatMap((a) => ESTADOS.filter((b) => puedePasar(a, b)).map((b) => `${a}>${b}`));
  assert.deepEqual(permitidos, ['Pendiente>Entregado', 'Pendiente>Rechazado', 'Pendiente>Cancelado', 'Entregado>Devuelto']);
});

test('fechas en hora de Honduras, sin depender de la zona del equipo', () => {
  const f = fechaDesde('2026-12-14', '20:30');
  assert.equal(f.toISOString(), '2026-12-15T02:30:00.000Z');
  assert.equal(diaDe(f), '2026-12-14');
  assert.equal(formatoFechaHora(f), 'lun 14 dic 2026, 8:30 p. m.');
  assert.equal(formatoHora(fechaDesde('2026-12-14', '00:05')), '12:05 a. m.');
  assert.equal(formatoHora(fechaDesde('2026-12-14', '12:00')), '12:00 p. m.');
  assert.equal(fechaDesde('2026-02-31', '08:00'), null);
  assert.equal(fechaDesde('', '08:00'), null);
  assert.equal(serieExcel(fechaDesde('2026-12-14', '12:00')), 46370.5);
});

test('24 horas: justo 24 h pasa, un minuto menos no', () => {
  assert.equal(inicioMinimo(AHORA).toISOString(), '2026-12-12T16:00:00.000Z');
  assert.equal(validarRequisa(form, sel, AHORA).ok, true);
  const r = validarRequisa({ ...form, horaInicio: '09:59' }, sel, AHORA);
  assert.equal(r.ok, false);
  assert.match(r.errores.horaInicio, /24 horas/);
  assert.ok(validarRequisa({ ...form, fecha: '2020-01-01' }, sel, AHORA).errores.horaInicio);
});

test('la hora de fin debe ser posterior y los campos son obligatorios', () => {
  assert.ok(validarRequisa({ ...form, horaFin: '10:00' }, sel, AHORA).errores.horaFin);
  assert.deepEqual(
    Object.keys(validarRequisa({ docente: ' ', fecha: '', horaInicio: '', horaFin: '', nota: '' }, [], AHORA).errores).sort(),
    ['docente', 'fecha', 'horaFin', 'horaInicio', 'items'],
  );
});

test('cantidades: ni más de lo disponible, ni 0, ni decimales', () => {
  const con = (cantidad) => validarRequisa(form, [{ item: item(), cantidad }], AHORA).errores.items;
  assert.equal(con(8), undefined);
  assert.match(con(9), /solo hay 8/);
  assert.ok(con(0));
  assert.ok(con(1.5));
  const deLabs = (n) => Array.from({ length: n }, (_, k) => ({ item: item({ id: `i${k}`, idLab: `L${k}` }), cantidad: 1 }));
  assert.equal(validarRequisa(form, deLabs(10), AHORA).ok, true);
  assert.match(validarRequisa(form, deLabs(11), AHORA).errores.items, /hasta 10 laboratorios/);
  assert.deepEqual(validarRequisa(form, deLabs(2), AHORA).datos.items.map((i) => i.idLab), ['L0', 'L1']);
  const muchos = Array.from({ length: MAX_ITEMS + 1 }, (_, n) => ({ item: item({ id: `i${n}` }), cantidad: 1 }));
  assert.match(validarRequisa(form, muchos, AHORA).errores.items, /hasta 50/);
});

test('ítems: cantidad de texto, inválida o en cero; bajas fuera; marca mixta', () => {
  assert.equal(item({ cantidad: '4' }).disponible, 4);
  assert.match(item({ cantidad: 'doce' }).bloqueo, /validar/);
  assert.equal(item({ cantidad: 0 }).bloqueo, 'Sin existencias');
  assert.equal(item({ marca: '', marcaMixta: true }).marca, 'Varía por unidad');
  assert.equal(item({ imgurl: 'grande', imgThumbUrl: 'mini' }).imagen, 'mini');
  assert.deepEqual(itemsPedibles([{ id: '1', equipo: 'Zeta', cantidad: 1 }, { id: '2', equipo: 'Árbol', cantidad: 1 }, { id: '3', activo: false }]).map((i) => i.id), ['2', '1']);
});

test('devolución: todos los ítems, de 0 a lo solicitado', () => {
  const items = [{ id: 'a', cantidad: 2 }, { id: 'b', cantidad: 1 }];
  assert.equal(devolucionValida(items, { a: 0, b: 1 }), true);
  assert.equal(devolucionValida(items, { a: 3, b: 1 }), false);
  assert.equal(devolucionValida(items, { a: -1, b: 1 }), false);
  assert.equal(devolucionValida(items, { a: 1 }), false);
});

test('un documento mal formado no rompe la lista del coordinador', () => {
  for (const malo of [null, {}, { items: 'x', cambios: [], creadaPor: 5 }, { docente: { a: 1 }, items: [null, { nombre: {}, cantidad: 'x' }], estado: 'Otro' }]) {
    const r = normalizarRequisa('abc', malo);
    assert.equal(typeof r.docente, 'string');
    assert.equal(r.estado, 'Pendiente');
    assert.ok(r.items.every((i) => typeof i.nombre === 'string' && Number.isInteger(i.cantidad)));
    historial(r); resumenItems(r.items); filtrarRequisas([r], { docente: 'x', dia: '2026-01-01' });
  }
  const r = normalizarRequisa('abc', { items: [{ id: 'a', imagen: 'https://otro.sitio/x.png' }, { id: 'a', imagen: 'https://firebasestorage.googleapis.com/v0/x' }] });
  assert.equal(r.items[0].imagen, '');
  assert.ok(r.items[1].imagen);
  assert.notEqual(r.items[0].id, r.items[1].id);
});

test('varios laboratorios: nombres, resumen y grupos', () => {
  const r = normalizarRequisa('1', {
    labs: [{ id: 'Q', nombre: 'Química' }, { id: 'F', nombre: 'Física' }, { id: 'B', nombre: 'Biología' }, null],
    items: [{ id: 'a', idLab: 'Q', cantidad: 1 }, { id: 'b', idLab: 'F', cantidad: 1 }, { id: 'c', idLab: 'Q', cantidad: 1 }, { id: 'd', idLab: 'otro', cantidad: 1 }],
  });
  assert.equal(resumenLabs(r, 2), 'Química, Física y 2 más');
  assert.deepEqual(agruparPorLab(r.items).map((g) => [g.lab, g.items.map((i) => i.id)]), [['Química', ['a', 'c']], ['Física', ['b']], ['Sin laboratorio', ['d']]]);
  assert.equal(resumenLabs(normalizarRequisa('1', {})), 'Sin laboratorio');
});

test('textos, historial y filtros', () => {
  assert.equal(numeroRequisa('aB3xyz9'), 'REQ-AB3XYZ');
  const items = [['Osciloscopio', 3], ['Multímetro', 2], ['Cable', 1]].map(([nombre, cantidad], n) => ({ id: `${n}`, nombre, cantidad, marca: '', modelo: 'X-1' }));
  assert.equal(resumenItems(items), '3× Osciloscopio, 2× Multímetro y 1 más');
  const inicio = fechaDesde('2026-12-14', '20:00');
  const r = normalizarRequisa('1', {
    docente: 'José Núñez', inicio, items, estado: 'Devuelto', creadaEn: AHORA,
    cambios: { Devuelto: { fecha: new Date(AHORA.getTime() + 2) }, Entregado: { fecha: new Date(AHORA.getTime() + 1) } },
  });
  assert.deepEqual(historial(r).map((h) => h.estado), ['Pendiente', 'Entregado', 'Devuelto']);
  assert.equal(filtrarRequisas([r], { docente: 'nunez jose', dia: '2026-12-14', estado: 'Devuelto' }).length, 1);
  assert.equal(filtrarRequisas([r], { dia: '2026-12-15' }).length, 0);
  assert.equal(filtrarRequisas([r], { estado: 'Pendiente' }).length, 0);
  assert.deepEqual(buscarItems(items, 'multimetro x-1').map((i) => i.id), ['1']);
  assert.equal(buscarLaboratorios([{ name: 'Laboratorio de Química' }, { name: 'Redes' }], 'quimica').length, 1);
});

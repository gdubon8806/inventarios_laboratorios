import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { construirLibroRequisas } from './excel.js';
import { fechaDesde } from './fechas.js';
import { construirPdf, textoPdf } from './pdf.js';
import { normalizarRequisa } from './requisa.js';

const require = createRequire(import.meta.url);
const XLSX = require('../../vendor/xlsx.js');

const requisa = (extra = {}) => normalizarRequisa('abcdef99', {
  docente: '=1+1 José', labs: [{ id: 'Q', nombre: 'Química' }, { id: 'F', nombre: 'Física' }], inicio: fechaDesde('2026-12-14', '08:30'), fin: fechaDesde('2026-12-14', '10:00'),
  creadaEn: fechaDesde('2026-12-11', '20:15'), nota: 'Práctica «2»', estado: 'Pendiente', creadaPor: { email: 'a@b.c' },
  items: [{ id: 'a', idLab: 'Q', nombre: 'Balanza', marca: 'Ohaus', modelo: 'PX', cantidad: 3, disponible: 5 }, { id: 'b', idLab: 'F', nombre: 'Vaso', cantidad: 2 }], ...extra,
});
const devuelta = requisa({
  estado: 'Devuelto', cambios: { Entregado: { fecha: fechaDesde('2026-12-14', '08:30') }, Devuelto: { fecha: fechaDesde('2026-12-14', '10:05') } },
  devolucion: { cantidades: { a: 2, b: 2 }, observaciones: 'Falta una' },
});

test('Excel: se vuelve a abrir con los mismos datos, fechas reales y sin fórmulas', () => {
  const wb = XLSX.read(XLSX.write(construirLibroRequisas(XLSX, [requisa(), devuelta]), { type: 'buffer', bookType: 'xlsx' }), { cellNF: true });
  assert.deepEqual(wb.SheetNames, ['Requisas', 'Ítems']);
  const r = wb.Sheets.Requisas;
  assert.equal(r.B2.v, '=1+1 José');
  assert.equal(r.B2.f, undefined);
  assert.equal(r.D2.w, '14/12/2026');
  assert.equal(r.E2.w, '8:30 AM');
  assert.equal(r.L2.w, '11/12/2026 8:15 PM');
  assert.equal(r.J2.v, '3× Balanza, 2× Vaso');
  const items = XLSX.utils.sheet_to_json(wb.Sheets['Ítems']);
  assert.equal(items.length, 4);
  assert.equal(items[0].Devuelta, '');
  assert.equal(r.C2.v, 'Química, Física');
  assert.deepEqual([items[0].Laboratorio, items[1].Laboratorio], ['Química', 'Física']);
  assert.deepEqual([items[2].Solicitada, items[2].Devuelta, items[2].Diferencia], [3, 2, 1]);
});

test('PDF: se genera en cualquier estado y reparte muchos ítems en varias páginas', () => {
  const { jsPDF } = require('jspdf');
  const { autoTable } = require('jspdf-autotable');
  const muchos = requisa({ items: Array.from({ length: 50 }, (_, n) => ({ id: `i${n}`, nombre: `Ítem ${n} ${'largo '.repeat(20)}`, cantidad: 1 })), nota: 'x '.repeat(250) });
  for (const r of [requisa(), devuelta, requisa({ estado: 'Rechazado', motivo: 'No', cambios: { Rechazado: {} } }), muchos]) {
    const doc = construirPdf(jsPDF, autoTable, r);
    assert.equal(Buffer.from(doc.output('arraybuffer')).subarray(0, 5).toString(), '%PDF-');
    if (r === muchos) assert.ok(doc.getNumberOfPages() > 1);
  }
});

test('texto del PDF: conserva tildes y cambia lo que la fuente no tiene', () => {
  assert.equal(textoPdf('Ñandú “24”” – ok… 😀'), 'Ñandú "24"" - ok... ?');
});

// Libro de Excel de las requisas: hoja «Requisas» (una fila por requisa) e «Ítems» (una fila por ítem pedido).
// Recibe XLSX (vendor/xlsx) para poder probarlo con node --test.
import { serieExcel } from './fechas.js';
import { numeroRequisa, resumenItems, resumenLabs, totalUnidades } from './requisa.js';

const DIA = 'dd/mm/yyyy';
const HORA = 'h:mm AM/PM';
const AMBAS = `${DIA} ${HORA}`;
// Fechas como número de serie con formato: Excel puede ordenarlas y filtrarlas
const celda = (fecha, z) => {
  if (!fecha) return '';
  const v = Math.round(serieExcel(fecha) * 86400) / 86400;
  return { t: 'n', v: z === DIA ? Math.floor(v) : z === HORA ? v % 1 : v, z };
};

function hoja(XLSX, encabezado, filas, anchos) {
  const ws = XLSX.utils.aoa_to_sheet([encabezado, ...filas]);
  ws['!cols'] = anchos.map((wch) => ({ wch }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length, c: encabezado.length - 1 } }) };
  return ws;
}

export function construirLibroRequisas(XLSX, requisas) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hoja(
    XLSX,
    ['N.º', 'Docente', 'Laboratorios', 'Fecha de uso', 'Inicio', 'Fin', 'Estado', 'Ítems', 'Unidades', 'Solicitado', 'Nota', 'Creada',
      'Entregado', 'Devuelto', 'Rechazado', 'Cancelado', 'Motivo', 'Observaciones de devolución'],
    requisas.map((r) => [
      numeroRequisa(r.id), r.docente, resumenLabs(r), celda(r.inicio, DIA), celda(r.inicio, HORA), celda(r.fin, HORA), r.estado,
      r.items.length, totalUnidades(r.items), resumenItems(r.items, Infinity), r.nota, celda(r.creadaEn, AMBAS),
      ...['Entregado', 'Devuelto', 'Rechazado', 'Cancelado'].map((e) => celda(r.cambios[e]?.fecha, AMBAS)),
      r.motivo, r.devolucion?.observaciones ?? '',
    ]),
    [12, 26, 30, 12, 10, 10, 11, 7, 9, 50, 30, 19, 19, 19, 19, 19, 30, 34],
  ), 'Requisas');
  XLSX.utils.book_append_sheet(wb, hoja(
    XLSX,
    ['N.º', 'Docente', 'Laboratorio', 'Fecha de uso', 'Estado', 'Ítem', 'Marca', 'Modelo', 'Solicitada', 'Devuelta', 'Diferencia'],
    requisas.flatMap((r) => r.items.map((i) => {
      const devuelta = r.devolucion ? r.devolucion.cantidades[i.id] : null;
      return [
        numeroRequisa(r.id), r.docente, i.labNombre, celda(r.inicio, DIA), r.estado, i.nombre, i.marca, i.modelo, i.cantidad,
        devuelta ?? '', devuelta === null ? '' : i.cantidad - devuelta,
      ];
    })),
    [12, 26, 30, 12, 11, 34, 18, 18, 10, 10, 10],
  ), 'Ítems');
  return wb;
}

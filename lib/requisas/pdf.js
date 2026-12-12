// Contenido del PDF de una requisa. Recibe jsPDF y autoTable para no cargarlos con la app (ver exportData/requisa-pdf.js).
import { formatoDia, formatoFechaHora, formatoHora } from './fechas.js';
import { agruparPorLab, historial, numeroRequisa, resumenLabs, totalUnidades } from './requisa.js';

const AZUL = [11, 87, 208];
const GRIS = [90, 90, 90];
const MARGEN = 15;

/** Las fuentes estándar del PDF solo tienen letras latinas: las comillas tipográficas se simplifican y lo demás es «?». */
export function textoPdf(v) {
  return String(v ?? '')
    .normalize('NFC')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/\t/g, ' ')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/gu, '?');
}

export function construirPdf(JsPDF, autoTable, r) {
  const doc = new JsPDF({ unit: 'mm', format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();

  doc.setProperties({ title: `Requisa ${numeroRequisa(r.id)}` });
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...AZUL).text('Requisa de laboratorio', MARGEN, 20);
  doc.setFontSize(12).setTextColor(0).text(numeroRequisa(r.id), ancho - MARGEN, 20, { align: 'right' });
  doc.setDrawColor(...AZUL).setLineWidth(0.5).line(MARGEN, 24, ancho - MARGEN, 24);

  const tabla = (opciones) => {
    autoTable(doc, {
      margin: { left: MARGEN, right: MARGEN, bottom: 18 }, styles: { font: 'helvetica', fontSize: 10, cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: AZUL, textColor: 255 }, ...opciones,
    });
    return doc.lastAutoTable.finalY;
  };
  // Las secciones son tablas: así un texto largo pasa solo a la página siguiente
  const datos = (startY, filas) => tabla({
    startY, theme: 'plain', styles: { font: 'helvetica', fontSize: 10, cellPadding: 1.2, overflow: 'linebreak' },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 42, textColor: GRIS } },
    body: filas.filter(([, v]) => v).map(([k, v]) => [k, textoPdf(v)]),
  });

  let y = datos(28, [
    ['Docente', r.docente],
    [r.labs.length > 1 ? 'Laboratorios' : 'Laboratorio', resumenLabs(r)],
    ['Fecha de uso', formatoDia(r.inicio)],
    ['Horario', `${formatoHora(r.inicio)} a ${formatoHora(r.fin)}`],
    ['Estado', r.estado],
    ['Fecha de creación', formatoFechaHora(r.creadaEn)],
    ['Nota', r.nota],
    ['Motivo', r.motivo],
  ]);

  const dev = r.devolucion;
  const columnas = dev ? 6 : 4;
  const filaItem = (i) => [
    textoPdf(i.nombre), textoPdf(i.marca || '-'), textoPdf(i.modelo || '-'), i.cantidad,
    ...(dev ? [dev.cantidades[i.id], i.cantidad - dev.cantidades[i.id]] : []),
  ];
  // Con varios laboratorios, cada grupo lleva una fila con el nombre del suyo
  const grupos = agruparPorLab(r.items);
  const filaLab = (lab) => [{ content: textoPdf(lab), colSpan: columnas, styles: { fontStyle: 'bold', fillColor: [211, 227, 253], textColor: 30 } }];
  const num = { halign: 'right', cellWidth: dev ? 22 : 28 };
  y = tabla({
    startY: y + 4,
    head: [['Ítem', 'Marca', 'Modelo', dev ? 'Solicitada' : 'Cantidad', ...(dev ? ['Devuelta', 'Diferencia'] : [])]],
    body: grupos.flatMap((g) => [...(grupos.length > 1 ? [filaLab(g.lab)] : []), ...g.items.map(filaItem)]),
    foot: [[{ content: `${r.items.length} ${r.items.length === 1 ? 'ítem' : 'ítems'} · ${totalUnidades(r.items)} unidades`, colSpan: columnas }]],
    footStyles: { fillColor: [238, 243, 251], textColor: 30, halign: 'right' },
    showFoot: 'lastPage',
    columnStyles: { 3: num, 4: num, 5: num },
    didParseCell: ({ section, column, cell }) => { if (section === 'head' && column.index >= 3) cell.styles.halign = 'right'; },
  });
  if (dev?.observaciones) y = datos(y + 3, [['Observaciones de la devolución', dev.observaciones]]);

  const pasos = historial(r);
  if (pasos.length > 1) {
    tabla({
      startY: y + 5, head: [['Historial', 'Fecha y hora']], body: pasos.map((h) => [h.estado, formatoFechaHora(h.fecha)]),
      columnStyles: { 0: { cellWidth: 42 } },
    });
  }

  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p += 1) {
    doc.setPage(p).setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS)
      .text(`${numeroRequisa(r.id)} · Página ${p} de ${paginas}`, ancho / 2, alto - 8, { align: 'center' });
  }
  return doc;
}

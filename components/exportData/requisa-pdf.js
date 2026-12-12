// Descarga el PDF de una requisa. Las librerías se cargan al pulsar el botón, no al abrir la app.
import { construirPdf } from '../../lib/requisas/pdf';
import { numeroRequisa } from '../../lib/requisas/requisa';

export default async function descargarRequisaPdf(requisa) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  construirPdf(jsPDF, autoTable, requisa).save(`Requisa ${numeroRequisa(requisa.id)}.pdf`);
}

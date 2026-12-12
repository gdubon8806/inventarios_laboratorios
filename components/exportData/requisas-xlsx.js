// Descarga en Excel las requisas que se ven en la lista (ya filtradas). No lee nada de Firestore.
import XLSX from '../../vendor/xlsx';
import { construirLibroRequisas } from '../../lib/requisas/excel';
import { download, stamp } from './export';

export default function descargarRequisasXlsx(requisas) {
  const buf = XLSX.write(construirLibroRequisas(XLSX, requisas), { type: 'array', bookType: 'xlsx' });
  download(buf, `Requisas (${stamp()}).xlsx`);
}

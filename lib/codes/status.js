// Conteos de códigos de un laboratorio (función pura: sin Firebase, se prueba con node --test).
import { needsGeneration } from './planning.js';
import { validateRecordData } from './thresholds.js';

/**
 * Conteos para la tarjeta del lab y el botón.
 * -> { total, sinCodigo, pendienteImprimir, impreso, incongruentes, porValidar }
 */
export function computeLabCodeStatus(records) {
  const s = { total: 0, sinCodigo: 0, pendienteImprimir: 0, impreso: 0, incongruentes: 0, porValidar: 0 };
  for (const r of records) {
    if (r.activo === false) continue;
    s.total += 1;
    if (!validateRecordData(r).ok) { s.incongruentes += 1; continue; }
    if (needsGeneration(r)) {
      s.sinCodigo += 1;
      if (r.pendienteValidar) s.porValidar += 1;
    } else if (r.estadoCodigo === 'pendienteImprimir') s.pendienteImprimir += 1;
    else if (r.estadoCodigo === 'impreso') s.impreso += 1;
  }
  return s;
}

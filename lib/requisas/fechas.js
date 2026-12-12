// Fechas de las requisas, SIEMPRE en hora de Honduras (UTC-6, sin horario de verano), aunque el equipo tenga otra zona
// horaria: así el formulario, el PDF y el Excel muestran lo mismo para todos. Módulo PURO.

const DESFASE_MS = 6 * 60 * 60 * 1000;
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const p2 = (n) => String(n).padStart(2, '0');

// Fecha cuyos campos UTC son los de la hora local de Honduras.
const local = (fecha) => new Date(fecha.getTime() - DESFASE_MS);

/** ('2026-12-14', '08:30') -> Date, o null si no es una fecha y hora real. */
export function fechaDesde(dia, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia ?? '') || !/^\d{2}:\d{2}$/.test(hora ?? '')) return null;
  const f = new Date(`${dia}T${hora}:00-06:00`);
  // El 31 de febrero se convertiría en marzo: se rechaza
  return Number.isNaN(f.getTime()) || diaDe(f) !== dia ? null : f;
}

/** Date -> 'AAAA-MM-DD' (día en Honduras). */
export function diaDe(fecha) {
  return fecha ? local(fecha).toISOString().slice(0, 10) : '';
}

/** Date -> '8:30 a. m.' */
export function formatoHora(fecha) {
  if (!fecha) return '—';
  const l = local(fecha);
  const h = l.getUTCHours();
  return `${h % 12 || 12}:${p2(l.getUTCMinutes())} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

/** Date -> 'lun 14 dic 2026' */
export function formatoDia(fecha) {
  if (!fecha) return '—';
  const l = local(fecha);
  return `${DIAS[l.getUTCDay()]} ${l.getUTCDate()} ${MESES[l.getUTCMonth()]} ${l.getUTCFullYear()}`;
}

export function formatoFechaHora(fecha) {
  return fecha ? `${formatoDia(fecha)}, ${formatoHora(fecha)}` : '—';
}

/** 'lun 14 dic 2026, 8:30 a. m. – 10:00 a. m.' */
export function formatoUso(inicio, fin) {
  return `${formatoFechaHora(inicio)} – ${formatoHora(fin)}`;
}

/** Número de serie de Excel (días desde 1899-12-30) en hora de Honduras. */
export function serieExcel(fecha) {
  return local(fecha).getTime() / 86400000 + 25569;
}

// Avisos para el coordinador: devoluciones atrasadas y pedidos que se cruzan. Módulo PURO.
// Solo se calculan al mostrarlos: no se guardan, no cambian el estado de la requisa ni la cantidad de los ítems.
import { ENTREGADO, PENDIENTE } from './estados.js';

const HORA = 60 * 60 * 1000;
export const HORAS_GRACIA = 1; // tiempo para devolver después de la hora de fin
export const ATRASADAS = 'Atrasadas'; // opción del filtro de estado (no es un estado guardado)

/** Entregada, sin devolver, y ya pasó la hora de fin más el tiempo de gracia. */
export function estaAtrasada(r, ahora = new Date()) {
  return r.estado === ENTREGADO && !!r.fin && ahora.getTime() > r.fin.getTime() + HORAS_GRACIA * HORA;
}

/** Tiempo desde la hora de fin: '3 h', '1 día', '5 días'. */
export function textoAtraso(r, ahora = new Date()) {
  const horas = Math.floor((ahora.getTime() - r.fin.getTime()) / HORA);
  if (horas < 24) return `${horas} h`;
  const dias = Math.floor(horas / 24);
  return `${dias} ${dias === 1 ? 'día' : 'días'}`;
}

/**
 * Ítems de `requisa` que no alcanzan por otras requisas con el mismo ítem y un horario que coincide.
 * - Cuentan las Pendientes y Entregadas. Horarios seguidos (10:00 fin / 10:00 inicio) no se cruzan.
 * - Una atrasada sigue ocupando sus unidades hasta que se devuelva, aunque su horario ya haya pasado.
 * - Se compara el momento de MÁS unidades a la vez, no la suma de todas: dos pedidos que coinciden con este pero no
 *   entre sí no se suman.
 * - `disponible` es el dato guardado por la requisa más reciente de las que coinciden (no se relee el inventario).
 * -> [{ id, nombre, pedidas, disponible, otras: [{ requisa, cantidad, atrasada }] }]
 */
export function buscarCruces(requisa, todas, ahora = new Date()) {
  if (!requisa.inicio || !requisa.fin) return [];
  const desde = requisa.inicio.getTime();
  const hasta = requisa.fin.getTime();
  const otras = todas
    .filter((o) => o.id !== requisa.id && o.inicio && o.fin && (o.estado === PENDIENTE || o.estado === ENTREGADO))
    .map((o) => {
      const atrasada = estaAtrasada(o, ahora);
      return { requisa: o, atrasada, desde: o.inicio.getTime(), hasta: atrasada ? Infinity : o.fin.getTime() };
    })
    .filter((o) => o.desde < hasta && o.hasta > desde);

  const cruces = [];
  for (const item of requisa.items) {
    if (/^item-\d+$/.test(item.id)) continue; // id inventado por normalizarRequisa: no identifica un ítem real
    const coinciden = otras.flatMap((o) => {
      const suyo = o.requisa.items.find((i) => i.id === item.id);
      return suyo && suyo.cantidad > 0 ? [{ ...o, cantidad: suyo.cantidad, disponible: suyo.disponible }] : [];
    });
    if (coinciden.length === 0) continue;

    // El máximo siempre ocurre cuando empieza alguna de ellas (o esta)
    let pico = { pedidas: 0, otras: [] };
    for (const t of [desde, ...coinciden.map((o) => Math.max(o.desde, desde))]) {
      const activas = coinciden.filter((o) => o.desde <= t && o.hasta > t);
      const pedidas = item.cantidad + activas.reduce((s, o) => s + o.cantidad, 0);
      if (pedidas > pico.pedidas) pico = { pedidas, otras: activas };
    }
    const masReciente = [{ requisa, disponible: item.disponible }, ...coinciden]
      .reduce((a, b) => ((b.requisa.creadaEn?.getTime() ?? 0) > (a.requisa.creadaEn?.getTime() ?? 0) ? b : a));
    if (pico.pedidas > masReciente.disponible) {
      cruces.push({
        id: item.id, nombre: item.nombre, pedidas: pico.pedidas, disponible: masReciente.disponible,
        otras: pico.otras.map(({ requisa: r, cantidad, atrasada }) => ({ requisa: r, cantidad, atrasada })),
      });
    }
  }
  return cruces;
}

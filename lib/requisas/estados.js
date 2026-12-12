// Estados de una requisa y cambios permitidos (PLAN_REQUISAS.md). Módulo PURO.
// Las mismas transiciones están en firestore.rules (función `cambioDeEstadoValido`): si cambian aquí, cambiarlas allá.

export const PENDIENTE = 'Pendiente';
export const ENTREGADO = 'Entregado';
export const DEVUELTO = 'Devuelto';
export const RECHAZADO = 'Rechazado';
export const CANCELADO = 'Cancelado';

export const ESTADOS = [PENDIENTE, ENTREGADO, DEVUELTO, RECHAZADO, CANCELADO];

export const TRANSICIONES = {
  [PENDIENTE]: [ENTREGADO, RECHAZADO, CANCELADO],
  [ENTREGADO]: [DEVUELTO],
  [DEVUELTO]: [],
  [RECHAZADO]: [],
  [CANCELADO]: [],
};

/** Color del chip (paleta de MUI) de cada estado. */
export const COLOR_ESTADO = {
  [PENDIENTE]: 'warning',
  [ENTREGADO]: 'primary',
  [DEVUELTO]: 'success',
  [RECHAZADO]: 'error',
  [CANCELADO]: 'default',
};

export function puedePasar(desde, hacia) {
  return (TRANSICIONES[desde] ?? []).includes(hacia);
}

/** Estados en los que se puede guardar un motivo (opcional). */
export function llevaMotivo(estado) {
  return estado === RECHAZADO || estado === CANCELADO;
}

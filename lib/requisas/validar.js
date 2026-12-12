// Ítems que se pueden pedir y validación del formulario de requisa. Módulo PURO.
// Las 24 h, los textos y la cantidad de ítems también se validan en firestore.rules (los límites deben coincidir).
import { parseCantidad } from '../codes/thresholds.js';
import { urlTarjeta } from '../imagen/miniatura.js';
import { fechaDesde } from './fechas.js';

export const HORAS_ANTICIPACION = 24;
export const MIN_DOCENTE = 3;
export const MAX_DOCENTE = 100;
export const MAX_NOTA = 500;
export const MAX_MOTIVO = 500;
export const MAX_OBSERVACIONES = 1000;
export const MAX_ITEMS = 50;
export const MAX_LABS = 10; // las reglas solo pueden consultar 10 documentos por escritura

const texto = (v) => (v == null ? '' : String(v)).trim();

/**
 * Registro del inventario -> lo que muestra el listado de la requisa.
 * `disponible` es la cantidad del registro; si no es un número válido, `bloqueo` dice por qué no se puede pedir.
 */
export function itemPedible(registro) {
  const c = parseCantidad(registro.cantidad);
  return {
    id: registro.id,
    idLab: texto(registro.idLab),
    nombre: texto(registro.equipo) || 'Sin nombre',
    marca: registro.marcaMixta ? 'Varía por unidad' : texto(registro.marca),
    modelo: registro.modeloMixto ? 'Varía por unidad' : texto(registro.modelo),
    imagen: urlTarjeta(registro),
    enfoque: registro.imgEnfoque ?? null,
    disponible: c.ok ? c.value : 0,
    bloqueo: !c.ok ? 'Cantidad por validar en el inventario' : c.value === 0 ? 'Sin existencias' : null,
  };
}

/** Registros activos de un laboratorio -> ítems ordenados por nombre. */
export function itemsPedibles(registros) {
  return (registros ?? [])
    .filter((r) => r && r.activo !== false)
    .map(itemPedible)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Ids de laboratorio de una lista de ítems, sin repetir y en el orden en que aparecen. */
export function idsDeLabs(items) {
  return [...new Set(items.map((i) => i.idLab))];
}

/** Primer momento en que puede empezar el uso si la requisa se crea ahora. */
export function inicioMinimo(ahora = new Date()) {
  return new Date(ahora.getTime() + HORAS_ANTICIPACION * 60 * 60 * 1000);
}

/**
 * form: { docente, fecha:'AAAA-MM-DD', horaInicio:'HH:MM', horaFin:'HH:MM', nota }, seleccion: [{ item, cantidad }] (de uno o varios laboratorios)
 * -> { ok, errores: { docente?, fecha?, horaInicio?, horaFin?, nota?, items? }, datos }
 */
export function validarRequisa(form, seleccion, ahora = new Date()) {
  const errores = {};
  const docente = texto(form.docente);
  const nota = texto(form.nota);

  if (docente.length < MIN_DOCENTE) errores.docente = 'Escribe el nombre del docente.';
  else if (docente.length > MAX_DOCENTE) errores.docente = `Máximo ${MAX_DOCENTE} caracteres.`;
  if (nota.length > MAX_NOTA) errores.nota = `Máximo ${MAX_NOTA} caracteres.`;

  if (!form.fecha) errores.fecha = 'Elige la fecha de uso.';
  if (!form.horaInicio) errores.horaInicio = 'Elige la hora de inicio.';
  if (!form.horaFin) errores.horaFin = 'Elige la hora de fin.';
  const inicio = fechaDesde(form.fecha, form.horaInicio);
  const fin = fechaDesde(form.fecha, form.horaFin);
  if (form.fecha && form.horaInicio && !inicio) errores.fecha = 'La fecha no es válida.';
  if (inicio && inicio < inicioMinimo(ahora)) {
    errores.horaInicio = `El uso debe empezar al menos ${HORAS_ANTICIPACION} horas después de este momento.`;
  }
  if (inicio && fin && fin <= inicio) errores.horaFin = 'La hora de fin debe ser posterior a la de inicio.';

  const items = [];
  if (seleccion.length === 0) errores.items = 'Selecciona al menos un ítem.';
  else if (seleccion.length > MAX_ITEMS) errores.items = `Una requisa admite hasta ${MAX_ITEMS} ítems distintos.`;
  else if (idsDeLabs(seleccion.map((e) => e.item)).length > MAX_LABS) errores.items = `Una requisa admite ítems de hasta ${MAX_LABS} laboratorios.`;
  for (const { item, cantidad } of seleccion) {
    if (item.bloqueo || !Number.isInteger(cantidad) || cantidad < 1) errores.items ??= `Revisa la cantidad de «${item.nombre}».`;
    else if (cantidad > item.disponible) errores.items ??= `De «${item.nombre}» solo hay ${item.disponible}.`;
    const { id, idLab, nombre, marca, modelo, imagen, disponible } = item;
    items.push({ id, idLab, nombre, marca, modelo, imagen, disponible, cantidad });
  }

  return { ok: Object.keys(errores).length === 0, errores, datos: { docente, nota, inicio, fin, items } };
}

/** cantidades: { [itemId]: n }. Cada ítem de la requisa debe tener un entero de 0 a lo solicitado. */
export function devolucionValida(items, cantidades) {
  return Object.keys(cantidades).length === items.length
    && items.every((i) => Number.isInteger(cantidades[i.id]) && cantidades[i.id] >= 0 && cantidades[i.id] <= i.cantidad);
}

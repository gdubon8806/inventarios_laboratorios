// Lectura, textos y filtros de las requisas. Módulo PURO (sin Firebase ni React).
import { normalizeText } from '../codes/normalize.js';
import { ATRASADAS, estaAtrasada } from './avisos.js';
import { ESTADOS, PENDIENTE } from './estados.js';
import { diaDe } from './fechas.js';

const texto = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const entero = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
const fecha = (v) => (v instanceof Date ? v : typeof v?.toDate === 'function' ? v.toDate() : null);
const objeto = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/**
 * Documento de Firestore -> requisa con tipos seguros.
 * La cuenta de invitado es pública y las reglas no pueden revisar el contenido de una lista: un documento mal formado
 * no debe romper la pantalla del coordinador.
 */
export function normalizarRequisa(id, data) {
  const d = objeto(data);
  const cambios = {};
  for (const estado of ESTADOS) {
    const c = objeto(d.cambios)[estado];
    if (c) cambios[estado] = { fecha: fecha(c.fecha), por: texto(c.por?.email) };
  }
  const labs = (Array.isArray(d.labs) ? d.labs : []).map((l) => ({ id: texto(objeto(l).id), nombre: texto(objeto(l).nombre) || 'Sin laboratorio' }));
  const ids = new Set(); // los ids son la clave de la devolución: no pueden repetirse
  const items = (Array.isArray(d.items) ? d.items : []).map((i, n) => {
    const o = objeto(i);
    const idItem = texto(o.id) && !ids.has(o.id) ? texto(o.id) : `item-${n}`;
    ids.add(idItem);
    return {
      id: idItem,
      labNombre: labs.find((l) => l.id === o.idLab)?.nombre ?? 'Sin laboratorio',
      nombre: texto(o.nombre) || 'Sin nombre',
      marca: texto(o.marca),
      modelo: texto(o.modelo),
      imagen: imagenSegura(o.imagen),
      disponible: entero(o.disponible),
      cantidad: entero(o.cantidad),
    };
  });
  const dev = d.devolucion ? objeto(d.devolucion) : null;
  return {
    id,
    docente: texto(d.docente) || 'Sin nombre',
    labs,
    inicio: fecha(d.inicio),
    fin: fecha(d.fin),
    nota: texto(d.nota),
    items,
    estado: ESTADOS.includes(d.estado) ? d.estado : PENDIENTE,
    creadaEn: fecha(d.creadaEn),
    creadaPor: texto(d.creadaPor?.email),
    cambios,
    motivo: texto(d.motivo),
    devolucion: dev && {
      cantidades: Object.fromEntries(items.map((i) => [i.id, entero(objeto(dev.cantidades)[i.id])])),
      observaciones: texto(dev.observaciones),
    },
  };
}

/** Solo imágenes del propio Storage (o incrustadas, en el modo demo): nunca una dirección externa puesta en la requisa. */
function imagenSegura(url) {
  const u = texto(url);
  return u.startsWith('https://firebasestorage.googleapis.com/') || u.startsWith('data:image/') ? u : '';
}

/** Número visible: relaciona el PDF con la requisa. */
export function numeroRequisa(id) {
  return `REQ-${String(id).slice(0, 6).toUpperCase()}`;
}

export function totalUnidades(items) {
  return items.reduce((s, i) => s + i.cantidad, 0);
}

/** '3× Osciloscopio, 2× Multímetro y 4 más' */
export function resumenItems(items, max = 2) {
  if (items.length === 0) return 'Sin ítems';
  const vistos = items.slice(0, max).map((i) => `${i.cantidad}× ${i.nombre}`).join(', ');
  return items.length > max ? `${vistos} y ${items.length - max} más` : vistos;
}

/** 'Laboratorio de Química, Laboratorio de Física y 1 más' */
export function resumenLabs(r, max = Infinity) {
  if (r.labs.length === 0) return 'Sin laboratorio';
  const vistos = r.labs.slice(0, max).map((l) => l.nombre).join(', ');
  return r.labs.length > max ? `${vistos} y ${r.labs.length - max} más` : vistos;
}

/** Ítems agrupados por laboratorio, en el orden en que aparecen. -> [{ lab, items }] */
export function agruparPorLab(items) {
  const grupos = new Map();
  for (const i of items) {
    if (!grupos.has(i.labNombre)) grupos.set(i.labNombre, []);
    grupos.get(i.labNombre).push(i);
  }
  return [...grupos].map(([lab, lista]) => ({ lab, items: lista }));
}

/** Historial en orden: creación + cambios de estado. -> [{ estado, fecha, por }] */
export function historial(r) {
  const cambios = ESTADOS.filter((e) => r.cambios[e]).map((estado) => ({ estado, ...r.cambios[estado] }));
  cambios.sort((a, b) => (a.fecha?.getTime() ?? 0) - (b.fecha?.getTime() ?? 0));
  return [{ estado: PENDIENTE, fecha: r.creadaEn, por: r.creadaPor }, ...cambios];
}

/** Filtros de la lista (en memoria). `dia` es el día de USO, 'AAAA-MM-DD'; `estado` también admite ATRASADAS. */
export function filtrarRequisas(requisas, { docente = '', dia = '', estado = '' } = {}, ahora = new Date()) {
  const palabras = normalizeText(docente).split(' ').filter(Boolean);
  return requisas.filter((r) => {
    if (estado && (estado === ATRASADAS ? !estaAtrasada(r, ahora) : r.estado !== estado)) return false;
    if (dia && diaDe(r.inicio) !== dia) return false;
    const nombre = normalizeText(r.docente);
    return palabras.every((p) => nombre.includes(p));
  });
}

/** Más recientes primero (por creación). */
export function ordenarRequisas(requisas) {
  return [...requisas].sort((a, b) => (b.creadaEn?.getTime() ?? 0) - (a.creadaEn?.getTime() ?? 0));
}

/** Busca en nombre, marca y modelo: cada palabra debe aparecer en alguno. */
export function buscarItems(items, busqueda) {
  const palabras = normalizeText(busqueda).split(' ').filter(Boolean);
  if (palabras.length === 0) return items;
  return items.filter((i) => {
    const t = normalizeText(`${i.nombre} ${i.marca} ${i.modelo}`);
    return palabras.every((p) => t.includes(p));
  });
}

export function buscarLaboratorios(labs, busqueda) {
  const palabras = normalizeText(busqueda).split(' ').filter(Boolean);
  return labs.filter((l) => {
    const t = normalizeText(l.name);
    return palabras.every((p) => t.includes(p));
  });
}

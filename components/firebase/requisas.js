// Requisas en Firestore (PLAN_REQUISAS.md). Solo toca la colección `requisas`: nunca escribe en `items` ni en
// `laboratorios`, así que las cantidades del inventario no cambian. Lecturas puntuales, sin listeners.
// Los campos coinciden con la lista permitida de firestore.rules.
import {
  addDoc, collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, Timestamp, updateDoc, where,
} from 'firebase/firestore';
import { firestore } from '../../firebaseConfig';
import { currentUserRef, opError } from './audit';
import { DEVUELTO, ENTREGADO, llevaMotivo, PENDIENTE } from '../../lib/requisas/estados';
import { diaDe, fechaDesde } from '../../lib/requisas/fechas';
import { normalizarRequisa } from '../../lib/requisas/requisa';
import { idsDeLabs } from '../../lib/requisas/validar';

const requisas = () => collection(firestore, 'requisas');
const desdeSnap = (snap) => snap.docs.map((d) => normalizarRequisa(d.id, d.data()));

function exigirConexion() {
  // Sin conexión Firestore deja la escritura en espera y la pantalla quedaría en «Enviando…»
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('No hay conexión a internet.');
}

/**
 * Crea la requisa (invitado o admin), con ítems de uno o varios laboratorios. `datos` sale de validarRequisa();
 * `labs` son los laboratorios de la pantalla principal (de ahí sale el nombre de cada uno).
 * Devuelve la requisa armada con lo enviado: el invitado no puede volver a leerla.
 */
export async function crearRequisa({ labs, datos }) {
  exigirConexion();
  const por = currentUserRef();
  if (!por) throw new Error('Debes iniciar sesión para crear una requisa.');
  const { docente, nota, inicio, fin, items } = datos;
  const deItems = idsDeLabs(items).map((id) => {
    const lab = labs.find((l) => l.id === id);
    if (!lab) throw new Error('Uno de los laboratorios ya no está disponible. Recarga la página.');
    return { id, nombre: lab.name };
  });
  const base = { docente, labs: deItems, nota, items, estado: PENDIENTE, creadaPor: por, cambios: {} };
  try {
    const ref = await addDoc(requisas(), {
      ...base, inicio: Timestamp.fromDate(inicio), fin: Timestamp.fromDate(fin), creadaEn: serverTimestamp(),
    });
    return normalizarRequisa(ref.id, { ...base, inicio, fin, creadaEn: new Date() });
  } catch (error) {
    if (error?.code === 'permission-denied') {
      console.error('Requisa rechazada por las reglas:', error);
      throw new Error('El servidor rechazó la requisa. Revisa que el uso empiece al menos 24 horas después y que la hora de este equipo sea correcta; si sigue igual, recarga la página.');
    }
    throw opError('No se pudo enviar la requisa', error);
  }
}

/** Solo admin. Pendientes y entregadas sin devolver (campana, atrasadas). */
export async function leerAbiertas() {
  return desdeSnap(await getDocs(query(requisas(), where('estado', 'in', [PENDIENTE, ENTREGADO]))));
}

/** Solo admin. Requisas con uso el mismo día que `fecha` (para avisar de pedidos que se cruzan). */
export async function leerRequisasDelDia(fecha) {
  const inicio = fechaDesde(diaDe(fecha), '00:00');
  const fin = new Date(inicio.getTime() + 86400000);
  return desdeSnap(await getDocs(query(
    requisas(), where('inicio', '>=', Timestamp.fromDate(inicio)), where('inicio', '<', Timestamp.fromDate(fin)), orderBy('inicio', 'desc')
  )));
}

/** Solo admin. Requisas con uso desde `desde` (Date) o todas si es null. */
export async function leerRequisas(desde = null) {
  return desdeSnap(await getDocs(desde
    ? query(requisas(), where('inicio', '>=', Timestamp.fromDate(desde)), orderBy('inicio', 'desc'))
    : query(requisas(), orderBy('inicio', 'desc'))));
}

/** Solo admin. Una requisa (para refrescarla si otro equipo la cambió), o null si no existe. */
export async function leerRequisa(id) {
  const snap = await getDoc(doc(firestore, 'requisas', id));
  return snap.exists() ? normalizarRequisa(snap.id, snap.data()) : null;
}

/**
 * Solo admin. Cambia el estado y guarda la fecha del servidor. Las reglas comprueban que el cambio esté permitido desde
 * el estado que tiene la requisa EN ESE MOMENTO. -> la requisa actualizada.
 */
export async function cambiarEstado(requisa, estado, { motivo = '', devolucion = null } = {}) {
  exigirConexion();
  const por = currentUserRef();
  const extra = {
    ...(llevaMotivo(estado) && motivo.trim() ? { motivo: motivo.trim() } : {}),
    ...(estado === DEVUELTO ? { devolucion } : {}),
  };
  try {
    await updateDoc(doc(firestore, 'requisas', requisa.id), {
      estado, [`cambios.${estado}`]: { fecha: serverTimestamp(), por }, ...extra,
    });
  } catch (error) {
    throw opError('No se pudo cambiar el estado de la requisa', error);
  }
  return {
    ...requisa, estado, ...extra,
    cambios: { ...requisa.cambios, [estado]: { fecha: new Date(), por: por?.email ?? '' } },
  };
}

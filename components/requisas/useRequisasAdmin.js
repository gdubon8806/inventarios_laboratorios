// Requisas del coordinador en memoria. Se leen al cargar la página (pendientes y entregadas sin devolver) y al abrir la lista (por período);
// volver a la pantalla principal sin recargar no lee de nuevo. No hay listeners: «Actualizar» o recargar traen lo nuevo.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { leerAbiertas, leerRequisas, leerRequisasDelDia } from '../firebase/requisas';
import { estaAtrasada } from '../../lib/requisas/avisos';
import { PENDIENTE } from '../../lib/requisas/estados';
import { ordenarRequisas } from '../../lib/requisas/requisa';

export const PERIODOS = [
  { id: '30', dias: 30, texto: 'Últimos 30 días y próximas' },
  { id: '90', dias: 90, texto: 'Últimos 3 meses y próximas' },
  { id: 'todas', dias: Infinity, texto: 'Todas' },
];
const diasDe = (id) => PERIODOS.find((p) => p.id === id)?.dias ?? 0;
const desdeDe = (id) => (diasDe(id) === Infinity ? null : new Date(Date.now() - diasDe(id) * 86400000));
const porId = (lista) => Object.fromEntries(lista.map((r) => [r.id, r]));
const porInicio = (a, b) => (a.inicio?.getTime() ?? 0) - (b.inicio?.getTime() ?? 0);
const pasos = (r) => Object.keys(r.cambios).length;
/** Agrega lo leído sin pisar un estado más avanzado (p. ej. cambiado aquí mientras la lectura estaba en camino). */
const juntar = (actuales, lista) => ({ ...actuales, ...porId(lista.filter((r) => !actuales[r.id] || pasos(r) >= pasos(actuales[r.id]))) });

let guardado = null; // sobrevive al cambiar de página dentro de la pestaña

export default function useRequisasAdmin(activo, uid) {
  // leido: período más amplio que ya se leyó (null = solo las abiertas)
  const [datos, setDatos] = useState(() => (guardado?.uid === uid ? guardado : { uid, requisas: {}, abiertasLeidas: false, leido: null }));
  const [periodo, setPeriodo] = useState('30');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { guardado = activo ? datos : null; }, [activo, datos]); // al entrar otra cuenta no queda nada en memoria

  const intentar = useCallback(async (fn) => {
    setCargando(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      console.error('No se pudieron leer las requisas:', e);
      setError(e?.code === 'permission-denied' ? 'No tienes permiso para ver las requisas.' : (e?.message ?? 'Error desconocido'));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!activo || datos.abiertasLeidas) return;
    intentar(async () => {
      const lista = await leerAbiertas();
      setDatos((d) => ({ ...d, abiertasLeidas: true, requisas: juntar(d.requisas, lista) }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo]);

  /** Muestra un período; solo lee si todavía no estaba cargado. */
  const cargar = useCallback((id) => {
    setPeriodo(id);
    if (datos.leido && diasDe(datos.leido) >= diasDe(id)) return;
    intentar(async () => {
      const lista = await leerRequisas(desdeDe(id));
      setDatos((d) => ({ ...d, leido: id, requisas: juntar(d.requisas, lista) }));
    });
  }, [datos.leido, intentar]);

  /** Vuelve a leer todo lo que se está mostrando. */
  const actualizar = useCallback(() => intentar(async () => {
    const [abiertas, lista] = await Promise.all([leerAbiertas(), leerRequisas(desdeDe(periodo))]);
    setDatos((d) => ({ ...d, abiertasLeidas: true, leido: periodo, requisas: { ...porId(abiertas), ...porId(lista) } }));
  }), [periodo, intentar]);

  /** Lee las requisas del mismo día (aviso de cruces). Lanza si falla. */
  const cargarDia = useCallback(async (r) => {
    if (!r.inicio) return;
    const delDia = await leerRequisasDelDia(r.inicio);
    setDatos((d) => ({ ...d, requisas: juntar(d.requisas, delDia) }));
  }, []);

  const guardar = useCallback((r) => setDatos((d) => ({ ...d, requisas: { ...d.requisas, [r.id]: r } })), []);

  const lista = useMemo(() => {
    const desde = desdeDe(periodo);
    return ordenarRequisas(Object.values(datos.requisas).filter((r) => !desde || r.estado === PENDIENTE || estaAtrasada(r) || (r.inicio && r.inicio >= desde)));
  }, [datos.requisas, periodo]);

  // Campana: primero la de uso más próximo
  const pendientes = useMemo(
    () => Object.values(datos.requisas).filter((r) => r.estado === PENDIENTE).sort(porInicio),
    [datos.requisas]
  );
  // Primero la que lleva más tiempo sin devolverse
  const atrasadas = useMemo(() => Object.values(datos.requisas).filter((r) => estaAtrasada(r)).sort(porInicio), [datos.requisas]);

  return { requisas: datos.requisas, lista, pendientes, atrasadas, periodo, cargando, error, cargar, cargarDia, actualizar, guardar };
}

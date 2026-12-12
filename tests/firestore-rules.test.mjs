// Pruebas de firestore.rules contra el emulador (no tocan el Firebase real). Necesitan Java 21 o superior:
//   npx firebase-tools emulators:exec --only firestore --project demo-inventarios "npm run test:reglas"
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, setLogLevel, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';

setLogLevel('silent'); // los rechazos esperados llenarían la consola
const MIN = 60 * 1000;
const H = 60 * MIN;
let env, admin, invitado, anonimo;

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-inventarios', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } });
  admin = env.authenticatedContext('u-admin', { role: 'admin', email: 'admin@x.test' }).firestore();
  invitado = env.authenticatedContext('u-inv', { email: 'inv@x.test' }).firestore();
  anonimo = env.unauthenticatedContext().firestore();
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'laboratorios/L1'), { name: 'Química', activo: true });
    await setDoc(doc(db, 'laboratorios/viejo'), { name: 'Viejo', activo: false });
    await setDoc(doc(db, 'items/i1'), { equipo: 'Balanza', cantidad: 3, idLab: 'L1', activo: true });
    await setDoc(doc(db, 'requisas/r1'), { ...nueva('u-inv', 'inv@x.test'), creadaEn: Timestamp.now() });
  });
});

// 14:00 en Honduras dentro de 3 días: la hora de fin nunca cruza la medianoche
function base() {
  const d = new Date(Date.now() + 72 * H);
  d.setUTCHours(20, 0, 0, 0);
  return d.getTime();
}
const ts = (ms) => Timestamp.fromMillis(ms);
function nueva(uid, email, extra = {}) {
  return {
    docente: 'Ana Pérez', labs: [{ id: 'L1', nombre: 'Química' }], inicio: ts(base()), fin: ts(base() + 2 * H), nota: '',
    items: [{ id: 'i1', idLab: 'L1', nombre: 'Balanza', marca: '', modelo: '', imagen: '', disponible: 3, cantidad: 2 }],
    estado: 'Pendiente', creadaEn: serverTimestamp(), creadaPor: { uid, email }, cambios: {}, ...extra,
  };
}
const deInvitado = (extra) => addDoc(collection(invitado, 'requisas'), nueva('u-inv', 'inv@x.test', extra));
const a = (estado, extra = {}, por = 'u-admin') => ({ estado, [`cambios.${estado}`]: { fecha: serverTimestamp(), por: { uid: por, email: 'admin@x.test' } }, ...extra });
const r1 = (db) => doc(db, 'requisas/r1');

test('crear: invitado y admin sí, sin sesión no', async () => {
  await assertSucceeds(deInvitado());
  await assertSucceeds(addDoc(collection(admin, 'requisas'), nueva('u-admin', 'admin@x.test')));
  await assertFails(addDoc(collection(anonimo, 'requisas'), nueva('u-inv', 'inv@x.test')));
});

test('el invitado no lee, lista, edita ni borra requisas, ni la que acaba de crear', async () => {
  const ref = await assertSucceeds(deInvitado());
  await assertFails(getDoc(ref));
  await assertFails(getDocs(collection(invitado, 'requisas')));
  await assertFails(getDocs(query(collection(invitado, 'requisas'), where('creadaPor.uid', '==', 'u-inv'))));
  await assertFails(updateDoc(ref, { nota: 'x' }));
  await assertFails(updateDoc(ref, a('Cancelado', {}, 'u-inv')));
  await assertFails(deleteDoc(ref));
  await assertFails(getDoc(r1(anonimo)));
});

test('regla de 24 horas con la hora del servidor', async () => {
  const con = (antelacion) => {
    const inicio = Date.now() + antelacion;
    return { inicio: ts(inicio), fin: ts(inicio + 1000) };
  };
  await assertFails(deInvitado(con(24 * H - MIN)));
  await assertFails(deInvitado(con(H)));
  await assertFails(deInvitado(con(-H)));
  const ok = con(24 * H + MIN);
  // Si justo ahora el par cruzara la medianoche de Honduras, fallaría por otra regla
  if (new Date(ok.inicio.toMillis() - 6 * H).getUTCDate() === new Date(ok.fin.toMillis() - 6 * H).getUTCDate()) await assertSucceeds(deInvitado(ok));
});

test('horario: fin posterior al inicio y en el mismo día', async () => {
  await assertFails(deInvitado({ fin: ts(base()) }));
  await assertFails(deInvitado({ fin: ts(base() - H) }));
  await assertFails(deInvitado({ fin: ts(base() + 11 * H) }));
  await assertSucceeds(deInvitado({ fin: ts(base() + 9 * H) })); // 23:00 en Honduras, ya es otro día en UTC
  await assertFails(deInvitado({ inicio: '2026-12-30' }));
});

test('crear: datos mal formados o falsos', async () => {
  for (const malo of [
    { estado: 'Entregado' }, { cambios: { Entregado: { fecha: serverTimestamp() } } }, { motivo: 'x' }, { devolucion: {} }, { otro: 1 },
    { docente: 'A' }, { docente: 'x'.repeat(101) }, { docente: 5 }, { nota: 'x'.repeat(501) }, { items: [] }, { items: 'x' },
    { items: Array.from({ length: 51 }, () => ({})) }, { creadaPor: { uid: 'u-admin', email: 'inv@x.test' } },
    { creadaPor: { uid: 'u-inv', email: 'admin@x.test' } }, { creadaEn: Timestamp.fromMillis(0) },
    { labs: [] }, { labs: 'L1' }, { labs: [{ id: 'no-existe', nombre: 'x' }] }, { labs: [{ id: 'L1', nombre: 'Otro' }] }, { labs: [{ id: 'L1', nombre: 'Química', x: 1 }] },
  ]) await assertFails(deInvitado(malo));
  const { nota, ...sinNota } = nueva('u-inv', 'inv@x.test');
  await assertFails(addDoc(collection(invitado, 'requisas'), sinNota));
});

test('varios laboratorios: hasta 10, y todos deben ser válidos', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (let i = 0; i < 11; i++) await setDoc(doc(db, `laboratorios/M${i}`), { name: `Lab ${i}` });
  });
  const labs = (n) => Array.from({ length: n }, (_, i) => ({ id: `M${i}`, nombre: `Lab ${i}` }));
  await assertSucceeds(deInvitado({ labs: labs(2) }));
  await assertSucceeds(deInvitado({ labs: labs(10) }));
  await assertFails(deInvitado({ labs: labs(11) }));
  await assertFails(deInvitado({ labs: [...labs(9), { id: 'viejo', nombre: 'Viejo' }] }));
  await assertFails(deInvitado({ labs: [...labs(1), { id: 'M1', nombre: 'Falso' }] }));
});

test('el admin lee y usa las consultas de la app', async () => {
  const col = collection(admin, 'requisas');
  assert.equal((await assertSucceeds(getDocs(query(col, where('estado', 'in', ['Pendiente', 'Entregado']))))).size, 1);
  assert.equal((await assertSucceeds(getDocs(query(col, where('inicio', '>=', ts(0)), orderBy('inicio', 'desc'))))).size, 1);
  assert.equal((await assertSucceeds(getDocs(query(col, where('inicio', '>=', ts(base() - H)), where('inicio', '<', ts(base() + H)), orderBy('inicio', 'desc'))))).size, 1);
  await assertSucceeds(getDoc(r1(admin)));
});

const devolucion = { cantidades: { i1: 1 }, observaciones: 'Faltó una' };

test('flujo permitido: Pendiente > Entregado > Devuelto', async () => {
  await assertFails(updateDoc(r1(admin), a('Devuelto', { devolucion })));
  await assertSucceeds(updateDoc(r1(admin), a('Entregado')));
  for (const e of ['Pendiente', 'Rechazado', 'Cancelado', 'Entregado']) await assertFails(updateDoc(r1(admin), a(e)));
  await assertFails(updateDoc(r1(admin), a('Devuelto'))); // falta el formulario de devolución
  await assertFails(updateDoc(r1(admin), a('Devuelto', { devolucion: { cantidades: {}, observaciones: '' } })));
  await assertFails(updateDoc(r1(admin), { ...a('Devuelto', { devolucion }), 'cambios.Entregado': { fecha: serverTimestamp(), por: { uid: 'u-admin' } } }));
  await assertSucceeds(updateDoc(r1(admin), a('Devuelto', { devolucion })));
  await assertFails(updateDoc(r1(admin), a('Entregado')));
});

test('rechazar y cancelar: motivo opcional y estado final', async () => {
  await assertFails(updateDoc(r1(admin), a('Entregado', { motivo: 'x' })));
  await assertFails(updateDoc(r1(admin), a('Rechazado', { motivo: 'x'.repeat(501) })));
  await assertSucceeds(updateDoc(r1(admin), a('Rechazado', { motivo: 'No hay espacio' })));
  await assertFails(updateDoc(r1(admin), a('Entregado')));
  const otra = await deInvitado();
  await assertSucceeds(updateDoc(doc(admin, otra.path), a('Cancelado')));
});

test('el admin tampoco puede cambiar lo pedido, falsear la fecha ni borrar', async () => {
  await assertFails(updateDoc(r1(admin), { docente: 'Otro' }));
  await assertFails(updateDoc(r1(admin), a('Entregado', { items: [] })));
  await assertFails(updateDoc(r1(admin), { estado: 'Entregado' }));
  await assertFails(updateDoc(r1(admin), { estado: 'Entregado', 'cambios.Entregado': { fecha: ts(0), por: { uid: 'u-admin' } } }));
  await assertFails(updateDoc(r1(admin), a('Entregado', {}, 'u-otro')));
  await assertFails(deleteDoc(r1(admin)));
});

// ---- Reglas que ya existían (nunca se habían probado) ----

test('inventario: el invitado lee pero no escribe; el admin sí', async () => {
  await assertSucceeds(getDocs(query(collection(invitado, 'items'), where('idLab', '==', 'L1'))));
  await assertSucceeds(getDocs(collection(invitado, 'laboratorios')));
  await assertFails(getDocs(collection(anonimo, 'items')));
  await assertFails(updateDoc(doc(invitado, 'items/i1'), { cantidad: 0 }));
  await assertFails(updateDoc(doc(invitado, 'laboratorios/L1'), { name: 'x' }));
  await assertSucceeds(updateDoc(doc(admin, 'items/i1'), { cantidad: 4 }));
  await assertSucceeds(updateDoc(doc(admin, 'laboratorios/L1'), { resumen: {} }));
  await assertFails(deleteDoc(doc(admin, 'items/i1'))); // activo: primero a la papelera
  await assertSucceeds(updateDoc(doc(admin, 'items/i1'), { activo: false }));
  await assertSucceeds(deleteDoc(doc(admin, 'items/i1')));
});

test('unidades, códigos, contadores e importaciones', async () => {
  const b = writeBatch(admin);
  b.set(doc(admin, 'items/i1/unidades/u1'), { codigo: 'EQU-000001', activo: true });
  b.set(doc(admin, 'codigos/EQU-000001'), { registroId: 'i1' });
  b.set(doc(admin, 'counters/EQU'), { next: 2 });
  await assertSucceeds(b.commit());
  await assertSucceeds(getDocs(collection(invitado, 'items/i1/unidades')));
  await assertSucceeds(getDoc(doc(invitado, 'codigos/EQU-000001')));
  await assertFails(getDoc(doc(invitado, 'counters/EQU')));
  await assertFails(setDoc(doc(invitado, 'codigos/X'), {}));
  await assertFails(getDocs(collection(invitado, 'importaciones')));
  await assertFails(deleteDoc(doc(admin, 'items/i1/unidades/u1')));
  await assertFails(setDoc(doc(admin, 'otra/x'), {}));
});

test('reportes: el invitado crea y lee; la solución es solo del admin', async () => {
  const rep = {
    registroId: 'i1', unidadId: null, idLab: 'L1', codigo: null, comentario: 'La balanza no enciende desde ayer',
    reportadoPor: { uid: 'u-inv', email: 'inv@x.test' }, fecha: serverTimestamp(), estadoReporte: 'abierto',
  };
  const col = collection(invitado, 'reportes');
  const ref = await assertSucceeds(addDoc(col, rep));
  await assertSucceeds(addDoc(col, { ...rep, detalleAdicional: 'Mesa 1' }));
  await assertFails(addDoc(col, { ...rep, comentario: 'corto' }));
  await assertSucceeds(getDoc(ref));
  await assertFails(updateDoc(ref, { estadoReporte: 'resuelto' }));
  await assertSucceeds(setDoc(doc(admin, `${ref.path}/privado/solucion`), { solucion: 'ok' }));
  await assertFails(getDoc(doc(invitado, `${ref.path}/privado/solucion`)));
});

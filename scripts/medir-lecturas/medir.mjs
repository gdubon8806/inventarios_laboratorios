// Mide las lecturas de Firestore de cada acción, ANTES (fase 1, como está en producción) y AHORA (fase 2), con datos del
// tamaño de producción en la base demo (memoria; no toca Firebase). Además comprueba que ambos den el mismo resultado.
//
//   node --import ./scripts/medir-lecturas/register.mjs scripts/medir-lecturas/medir.mjs [--json salida.json]
//
// Lecturas como las factura Firestore: 1 por documento devuelto, mínimo 1 por consulta (ver demo/firestore.js).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { __meter, __resetMeter, __resetStore, __setLatency, doc, updateDoc } from '../../demo/firestore.js';
import { auth, signInWithEmailAndPassword, signOut } from '../../demo/auth.js';
import { construirDatos } from './datos.mjs';

import readLab from '../../components/firebase/read-lab.js';
import readItem from '../../components/firebase/read-item.js';
import readLabById from '../../components/firebase/read-lab-with-id.js';
import { readReportsByLab } from '../../components/firebase/read-reports.js';
import { readAllActiveItems, statusesFromItems } from '../../components/firebase/read-lab-statuses.js';
import readIncongruentesPorLab from '../../components/firebase/read-incongruentes.js';
import { readLabRecords } from '../../components/firebase/generate-missing-codes.js';
import { guardarResumenLab, recalcularResumenLab, recalcularTodosLosResumenes } from '../../components/firebase/lab-summary.js';
import { loadSnapshot } from '../../components/exportData/snapshot.js';
import { firestore } from '../../firebaseConfig.js';
import { collection, getCountFromServer, getDocs, query, setDoc, where } from '../../demo/firestore.js';
import { planTrash } from '../../components/firebase/trash.js';
import { readItemsInactivos } from '../../components/firebase/read-item.js';
import { incongruentesFromLabs, loadHomeData, searchRecords, statusesFromLabs } from '../../lib/home/load-home.js';
import { _resetHomeCache, getHomeCache, patchLabInHomeCache, setHomeCache } from '../../lib/cache/home-cache.js';
import { matchRecord } from '../../lib/inventory/stats.js';
import { normalizeText } from '../../lib/codes/normalize.js';
import { validateRecordData } from '../../lib/codes/thresholds.js';

__setLatency(0);
const filas = [];
const fallos = [];

async function medir(fn) {
  __resetMeter();
  const valor = await fn();
  const m = __meter();
  return { valor, lecturas: m.reads, escrituras: m.writes, porRuta: m.porRuta };
}
function fila(accion, antes, ahora, nota = '') {
  filas.push({ accion, antes: antes.lecturas, ahora: ahora.lecturas, escrituras: ahora.escrituras, nota });
}
function verificar(nombre, fn) {
  try { fn(); console.log(`  ✔ ${nombre}`); } catch (e) { fallos.push(nombre); console.log(`  ✘ ${nombre}\n    ${e.message.split('\n').slice(0, 6).join('\n    ')}`); }
}
const login = async (who) => {
  await signOut();
  if (who === 'admin') await signInWithEmailAndPassword(auth, 'admin@demo.local', 'admin123');
  if (who === 'invitado') await signInWithEmailAndPassword(auth, 'invitado@demo.local', 'invitado123');
};
const deps = { readLab, readAllActiveItems, recalcularTodos: recalcularTodosLosResumenes };

// ---------- Flujos de ANTES (fase 1: pages/index.js, inventory.js y diagnostico.js en main) ----------
async function inicioAntes(isAdmin) {
  const [labs, all, inc] = await Promise.all([readLab(), readAllActiveItems(), isAdmin ? readIncongruentesPorLab() : {}]);
  return { labs, items: all.items, statuses: statusesFromItems(all.items), inc };
}
async function volverAntes(isAdmin, labId) { // caché de fase 1: relee el laboratorio visitado + incongruentes (admin)
  await readLabRecords(labId);
  if (isAdmin) await readIncongruentesPorLab();
}
async function inventarioAntes(labId) {
  await Promise.all([readItem(labId), readLabById(labId), readReportsByLab(labId)]);
}
async function diagnosticoAntes() {
  const [labsSnap] = await Promise.all([getDocs(collection(firestore, 'laboratorios')), getDocs(collection(firestore, 'items'))]);
  for (const d of labsSnap.docs) await readItem(d.id);
}
async function recargarEstadoAntes(isAdmin, labId) { // pages/index.js reloadLabStatus (tras generar códigos / imprimir)
  await readLabRecords(labId);
  if (isAdmin) await readIncongruentesPorLab();
}

// ---------- Flujos de AHORA (fase 2) ----------
async function inicioAhora(isAdmin) {
  const r = await loadHomeData({ isAdmin, deps });
  setHomeCache({ isAdmin, labs: r.labs, items: r.items });
  return r;
}
async function inventarioAhora(isAdmin, labId) { // pages/inventory.js fetchItems + salida
  const [res, lab] = await Promise.all([readItem(labId), readLabById(labId), readReportsByLab(labId)]);
  let resumen = null;
  if (isAdmin && lab) resumen = await guardarResumenLab(labId, res, lab.resumen);
  return { res, resumen };
}
async function diagnosticoAhora() {
  const [labsSnap, itemsSnap] = await Promise.all([getDocs(collection(firestore, 'laboratorios')), getDocs(collection(firestore, 'items'))]);
  return { labs: labsSnap.docs.map((d) => ({ id: d.id, ...d.data() })), items: itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) };
}

function buscar(registros, labs, q) {
  const nombres = Object.fromEntries(labs.map((l) => [l.id, l.name]));
  return registros.filter((it) => nombres[it.idLab] && matchRecord(it, q, normalizeText)).map((it) => it.id).sort();
}

const { entries, conteo } = construirDatos();
console.log(`Datos: ${conteo.labs} laboratorios, ${conteo.registros} registros, ${conteo.unidades} unidades\n`);
const LAB = 'lab-03';

// 1) Primera apertura después del despliegue (aún no hay resúmenes): el admin los crea una sola vez.
__resetStore(entries);
await login('admin');
const antesAdmin = await medir(() => inicioAntes(true));
_resetHomeCache();
const primera = await medir(() => inicioAhora(true));
fila('Abrir la app (admin), 1.ª vez tras desplegar', antesAdmin, primera, 'una sola vez: crea los resúmenes');

console.log('Verificaciones:');
verificar('conteos de cada tarjeta = los de antes', () => {
  const ahora = statusesFromLabs(primera.valor.labs);
  for (const l of primera.valor.labs) {
    const esperado = antesAdmin.valor.statuses[l.id] ?? { total: 0, sinCodigo: 0, pendienteImprimir: 0, impreso: 0, incongruentes: 0, porValidar: 0 };
    assert.deepEqual(ahora[l.id], esperado, l.id);
  }
});
verificar('aviso «Validar (N)» = el de antes', () => assert.deepEqual(incongruentesFromLabs(primera.valor.labs), antesAdmin.valor.inc));

// 2) Aperturas normales (ya con resúmenes)
_resetHomeCache();
const normalAdmin = await medir(() => inicioAhora(true));
fila('Abrir la app (admin)', antesAdmin, normalAdmin);
await login('invitado');
const antesInv = await medir(() => inicioAntes(false));
_resetHomeCache();
const normalInv = await medir(() => inicioAhora(false));
fila('Abrir la app (invitado)', antesInv, normalInv);
verificar('el invitado ve los mismos conteos', () => assert.deepEqual(statusesFromLabs(normalInv.valor.labs), statusesFromLabs(primera.valor.labs)));
verificar('el invitado no escribe nada', () => assert.equal(normalInv.escrituras, 0));

// 3) Búsqueda por nombre: el índice da los mismos resultados que leer todos los registros
const indice = searchRecords(normalInv.valor.labs, normalInv.valor.items);
verificar('la búsqueda no necesita leer registros', () => assert.ok(Array.isArray(indice) && normalInv.valor.items === null));
verificar('la búsqueda encuentra lo mismo que antes', () => {
  for (const q of ['microscopio', 'fluke', 'estante 3', 'calibración', 'INS-0000', 'mesa trabajo 12', 'SN-3', 'zzz']) {
    assert.deepEqual(buscar(indice, normalInv.valor.labs, q), buscar(antesInv.valor.items, antesInv.valor.labs, q), q);
  }
});
fila('Buscar por nombre en la pantalla principal', { lecturas: 0 }, { lecturas: 0, escrituras: 0 }, 'antes ya estaba cargado (~1 600 al abrir)');

// 4) Entrar a un laboratorio y volver
await login('admin');
_resetHomeCache();
await inicioAhora(true); // la pantalla principal del admin quedó en caché
const invAntes = await medir(() => inventarioAntes(LAB));
const invAhora = await medir(() => inventarioAhora(true, LAB));
fila('Entrar a un laboratorio (admin)', invAntes, invAhora, 'guarda el resumen solo si cambió');
verificar('entrar sin cambios no escribe', () => assert.equal(invAhora.escrituras, 0));
const volverA = await medir(() => volverAntes(true, LAB));
const volverN = await medir(async () => { patchLabInHomeCache(LAB, { resumen: invAhora.valor.resumen, records: invAhora.valor.res }); return getHomeCache({ isAdmin: true }); });
fila('Volver a la pantalla principal (admin)', volverA, volverN);
await login('invitado');
const volverInvA = await medir(() => volverAntes(false, LAB));
fila('Volver a la pantalla principal (invitado)', volverInvA, { lecturas: 0, escrituras: 0 });
await login('admin');

// 5) Editar un registro y volver: el conteo del laboratorio se actualiza sin releer la pantalla principal
const objetivo = invAhora.valor.res.find((r) => r.estadoCodigo === 'pendienteImprimir' && validateRecordData(r).ok);
await updateDoc(doc(firestore, 'items', objetivo.id), { estadoCodigo: 'impreso' });
const antesEdit = getHomeCache({ isAdmin: true }).labs.find((l) => l.id === LAB).resumen;
const editAntes = await medir(() => inventarioAntes(LAB)); // handleRefresh relee el laboratorio
const editAhora = await medir(() => inventarioAhora(true, LAB));
fila('Guardar un cambio en un registro (refresco)', editAntes, editAhora, '1 escritura: el resumen');
verificar('guardar un cambio escribe el resumen 1 vez', () => assert.equal(editAhora.escrituras, 1));
patchLabInHomeCache(LAB, { resumen: editAhora.valor.resumen, records: editAhora.valor.res });
const trasEditar = statusesFromLabs(getHomeCache({ isAdmin: true }).labs)[LAB];
verificar('al volver, el conteo del laboratorio editado cambió (sin lecturas)', () => {
  assert.equal(trasEditar.impreso, antesEdit.impreso + 1);
  assert.equal(trasEditar.pendienteImprimir, antesEdit.pendienteImprimir - 1);
});
_resetHomeCache();
const reabrir = await inicioAhora(true);
verificar('el cambio quedó guardado para todos (reabrir la app)', () => assert.deepEqual(statusesFromLabs(reabrir.labs)[LAB], trasEditar));

// 6) Si el resumen quedó desactualizado por un camino no previsto, entrar al laboratorio lo corrige solo
const otro = (await readLabRecords('lab-05')).find((r) => r.estadoCodigo === 'sinCodigo' && !r.requiereValidacion);
await updateDoc(doc(firestore, 'items', otro.id), { activo: false }); // baja que no pasó por la app
const curado = await medir(() => inventarioAhora(true, 'lab-05'));
verificar('autocorrección al entrar al laboratorio', () => {
  assert.equal(curado.escrituras, 1);
  assert.equal(curado.valor.resumen.total, reabrir.labs.find((l) => l.id === 'lab-05').resumen.total - 1);
});

// 7) Generar códigos / marcar impresas desde la pantalla principal
const recA = await medir(() => recargarEstadoAntes(true, LAB));
const recN = await medir(() => recalcularResumenLab(LAB, reabrir.labs.find((l) => l.id === LAB).resumen));
fila('Actualizar tarjeta tras generar códigos o imprimir', recA, recN);

// 8) Diagnóstico
const diagA = await medir(() => diagnosticoAntes());
const diagN = await medir(() => diagnosticoAhora());
fila('Abrir /diagnostico', diagA, diagN);
const recalc = await medir(() => recalcularTodosLosResumenes(diagN.valor.labs.filter((l) => l.activo !== false), diagN.valor.items.filter((i) => i.activo !== false && i.idLab)));
verificar('«Recalcular resúmenes» no lee nada y solo escribe lo que cambió', () => { assert.equal(recalc.lecturas, 0); assert.equal(recalc.escrituras, 0); });

// 9) Excel (sin cambios en esta fase; para la tabla)
const exp1 = await medir(() => loadSnapshot({ labIds: [LAB] }));
fila('Descargar Excel de 1 laboratorio', exp1, exp1, 'sin cambios (fase 1)');
const expT = await medir(() => loadSnapshot());
fila('Descargar Excel de todos', expT, expT, 'sin cambios: hay que leer todas las unidades');

// 10) Papelera: calcular lo que se eliminaría (mismo resultado, consultas agrupadas de 30 en 30)
async function planTrashAntes() { // algoritmo anterior de components/firebase/trash.js (conteos y fotos)
  const items = await readItemsInactivos();
  let unidades = 0; let reportes = 0;
  for (const it of items) {
    unidades += (await getCountFromServer(collection(firestore, 'items', it.id, 'unidades'))).data().count;
    reportes += (await getCountFromServer(query(collection(firestore, 'reportes'), where('registroId', '==', it.id)))).data().count;
  }
  const ids = new Set(items.map((i) => i.id));
  let imagenes = 0;
  for (const nombre of new Set(items.map((d) => d.imgname).filter(Boolean))) {
    const its = await getDocs(query(collection(firestore, 'items'), where('imgname', '==', nombre)));
    const lbs = await getDocs(query(collection(firestore, 'laboratorios'), where('imgname', '==', nombre)));
    if (!its.docs.some((d) => !ids.has(d.id)) && lbs.docs.length === 0) imagenes++;
  }
  return { items: items.length, unidades, reportes, imagenes };
}
// Una foto compartida con un registro activo y un reporte en la papelera, para que la comparación cubra esos casos.
const enPapelera = await readItemsInactivos();
await updateDoc(doc(firestore, 'items', 'it-1-1'), { imgname: enPapelera[0].imgname });
await setDoc(doc(firestore, 'reportes', 'r-papelera'), { registroId: enPapelera[1].id, idLab: enPapelera[1].idLab, estadoReporte: 'abierto' });
const papA = await medir(() => planTrashAntes());
const papN = await medir(() => planTrash({ scope: 'articulos' }));
fila('Calcular «Vaciar papelera»', papA, papN, `${papA.valor.items} registros en la papelera`);
verificar('la papelera calcula exactamente lo mismo', () => {
  const { items, unidades, reportes, imagenes } = papN.valor.totales;
  assert.deepEqual({ items, unidades, reportes, imagenes }, papA.valor);
  assert.ok(reportes >= 1 && imagenes < items);
});

// 11) Volver después de 10 min (caché vencida): solo laboratorios
_resetHomeCache();
const vencida = await medir(() => inicioAhora(true));
fila('Volver tras 10 min (caché vencida)', antesAdmin, vencida);

// ---------- Resultado ----------
const fmt = (n) => n.toLocaleString('es-HN');
const pct = (a, b) => (a === 0 ? '—' : `${Math.round((1 - b / a) * 100)} %`);
console.log('\n| Acción | Antes (fase 1) | Ahora (fase 2) | Ahorro | Escrituras | Nota |\n|---|---:|---:|---:|---:|---|');
for (const f of filas) console.log(`| ${f.accion} | ${fmt(f.antes)} | ${fmt(f.ahora)} | ${pct(f.antes, f.ahora)} | ${f.escrituras} | ${f.nota} |`);
const json = process.argv.indexOf('--json');
if (json > 0) writeFileSync(process.argv[json + 1], JSON.stringify({ conteo, filas, fallos }, null, 2));
if (fallos.length) { console.log(`\n${fallos.length} verificación(es) fallaron.`); process.exitCode = 1; }
else console.log('\nTodas las verificaciones pasaron.');

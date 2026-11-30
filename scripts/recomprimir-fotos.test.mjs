import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { planificar, urlDescarga, tokenDe, leerOpciones, aplicar } = require('./recomprimir-fotos.js');

const MB = 1024 * 1024;
const files = [
  { name: 'images/grande.jpg_1.jpg', size: 4 * MB, timeCreated: '2026-11-28T15:00:00Z' },
  { name: 'images/vieja.jpg_0.jpg', size: 3 * MB, timeCreated: '2026-10-01T00:00:00Z' },
  { name: 'images/chica.jpg_2.jpg', size: 0.3 * MB, timeCreated: '2026-11-29T00:00:00Z' },
  { name: 'images/miniatura_grande.jpg_1.jpg', size: 2 * MB, timeCreated: '2026-11-29T00:00:00Z' },
  { name: 'images/huerfana.png_3.png', size: 5 * MB, timeCreated: '2026-11-29T00:00:00Z' },
  { name: 'images/sub/carpeta.jpg', size: 9 * MB, timeCreated: '2026-11-29T00:00:00Z' },
];
const docs = [
  { coleccion: 'items', id: 'i1', imgname: 'grande.jpg_1.jpg' },
  { coleccion: 'laboratorios', id: 'L1', imgname: 'grande.jpg_1.jpg' },
  { coleccion: 'items', id: 'i2', imgname: 'vieja.jpg_0.jpg' },
  { coleccion: 'items', id: 'i3', imgname: 'chica.jpg_2.jpg' },
];

test('lista solo fotos pesadas, sin miniaturas ni subcarpetas, con quién las usa', () => {
  const p = planificar({ files, docs, minBytes: 1 * MB });
  assert.deepEqual(p.candidatas.map((f) => f.nombre), ['grande.jpg_1.jpg', 'vieja.jpg_0.jpg']);
  assert.deepEqual(p.candidatas[0].docs, [{ coleccion: 'items', id: 'i1' }, { coleccion: 'laboratorios', id: 'L1' }]);
  assert.deepEqual(p.sinUso.map((f) => f.nombre), ['huerfana.png_3.png']);
});

test('filtro por fecha y límite', () => {
  const p = planificar({ files, docs, minBytes: 1 * MB, desde: new Date('2026-11-28T00:00:00Z') });
  assert.deepEqual(p.candidatas.map((f) => f.nombre), ['grande.jpg_1.jpg']);
  assert.equal(planificar({ files, docs, minBytes: 1 * MB, limite: 1 }).candidatas.length, 1);
});

test('opciones de la línea de comandos', () => {
  const o = leerOpciones(['--apply', '--min-mb=2', '--desde=2026-11-28', '--limite=5', '--bucket=b.appspot.com']);
  assert.equal(o.apply, true);
  assert.equal(o.minBytes, 2 * MB);
  assert.equal(o.desde.toISOString(), '2026-11-28T00:00:00.000Z');
  assert.equal(o.limite, 5);
  assert.equal(o.bucket, 'b.appspot.com');
  assert.equal(leerOpciones([]).apply, false, 'por defecto solo lista');
});

test('URL de descarga con la forma de getDownloadURL', () => {
  assert.equal(urlDescarga('b.appspot.com', 'images/miniatura_a b.jpg', 't1'),
    'https://firebasestorage.googleapis.com/v0/b/b.appspot.com/o/images%2Fminiatura_a%20b.jpg?alt=media&token=t1');
  assert.equal(tokenDe({ metadata: { firebaseStorageDownloadTokens: 'tok' } }), 'tok');
  assert.equal(tokenDe({}), null);
});

function bucketFalso(contenido) {
  const guardados = {};
  return {
    guardados,
    bucket: {
      name: 'b.appspot.com',
      file: (ruta) => ({
        download: async () => [contenido[ruta].buf],
        getMetadata: async () => [contenido[ruta].meta],
        save: async (buf, opts) => { guardados[ruta] = { buf, opts }; },
      }),
    },
  };
}

test('aplicar: reemplaza CONSERVANDO el token, crea miniatura y guarda imgThumbUrl; respalda antes', async () => {
  const plan = planificar({ files, docs, minBytes: 1 * MB, desde: new Date('2026-11-28T00:00:00Z') });
  const { bucket, guardados } = bucketFalso({ 'images/grande.jpg_1.jpg': { buf: Buffer.alloc(4 * MB), meta: { metadata: { firebaseStorageDownloadTokens: 'TOKEN-ORIGINAL' } } } });
  const respaldos = []; const updates = [];
  const r = await aplicar(plan, {
    bucket,
    comprimir: async (buf, { lado }) => Buffer.alloc(lado === 1200 ? 300 * 1024 : 40 * 1024),
    respaldar: async (n, buf) => respaldos.push([n, buf.length]),
    actualizarDoc: async (c, id, d) => updates.push([c, id, d]),
    log: () => {},
  });
  assert.deepEqual(respaldos, [['grande.jpg_1.jpg', 4 * MB]]);
  const foto = guardados['images/grande.jpg_1.jpg'];
  assert.equal(foto.opts.metadata.metadata.firebaseStorageDownloadTokens, 'TOKEN-ORIGINAL');
  assert.equal(foto.buf.length, 300 * 1024);
  const mini = guardados['images/miniatura_grande.jpg_1.jpg'];
  assert.equal(mini.buf.length, 40 * 1024);
  const tokenMini = mini.opts.metadata.metadata.firebaseStorageDownloadTokens;
  assert.ok(tokenMini && tokenMini !== 'TOKEN-ORIGINAL');
  assert.deepEqual(updates.map(([c, id]) => `${c}/${id}`), ['items/i1', 'laboratorios/L1']);
  assert.ok(updates[0][2].imgThumbUrl.endsWith(`token=${tokenMini}`));
  assert.deepEqual({ reemplazadas: r.reemplazadas, miniaturas: r.miniaturas, errores: r.errores.length }, { reemplazadas: 1, miniaturas: 1, errores: 0 });
});

test('aplicar: sin token no reemplaza (no rompe la URL) y si no baja 10 % la deja igual', async () => {
  const plan = { candidatas: [
    { ruta: 'images/a.jpg', nombre: 'a.jpg', size: 2 * MB, docs: [{ coleccion: 'items', id: 'x' }] },
    { ruta: 'images/b.jpg', nombre: 'b.jpg', size: 2 * MB, docs: [] },
  ] };
  const { bucket, guardados } = bucketFalso({
    'images/a.jpg': { buf: Buffer.alloc(2 * MB), meta: { metadata: {} } },
    'images/b.jpg': { buf: Buffer.alloc(2 * MB), meta: { metadata: { firebaseStorageDownloadTokens: 't' } } },
  });
  const r = await aplicar(plan, {
    bucket, comprimir: async (buf, { lado }) => Buffer.alloc(lado === 1200 ? 1.95 * MB : 10), respaldar: async () => {}, actualizarDoc: async () => {}, log: () => {},
  });
  assert.equal(r.errores.length, 1);
  assert.equal(guardados['images/a.jpg'], undefined);
  assert.equal(guardados['images/b.jpg'], undefined, 'no se reemplaza si casi no baja');
  assert.equal(r.omitidas, 1);
  assert.ok(guardados['images/miniatura_b.jpg'], 'igual se crea la miniatura');
});

#!/usr/bin/env node
/* eslint-disable no-console */
// Recomprime las fotos pesadas de Storage (PLAN_OPTIMIZACION_FIREBASE.md §6, fotos subidas sin compresión desde el 28/11)
// y les crea miniatura, en vez de volver a subirlas a mano desde «Editar».
//
//   node scripts/recomprimir-fotos.js                    -> SOLO LISTA (no escribe nada): fotos > 1 MB y quién las usa
//   node scripts/recomprimir-fotos.js --apply            -> respalda los originales en backups/fotos-<fecha>/ y las reemplaza
//   Opciones: --min-mb=1  --desde=2026-11-28  --limite=50  --bucket=<nombre>.appspot.com
//
// Requiere firebase-admin (ya está en el proyecto), credenciales de una cuenta de servicio y `sharp` para comprimir:
//   set GOOGLE_APPLICATION_CREDENTIALS=ruta\a\serviceAccountKey.json
//   npm install --no-save sharp        (solo en tu copia; no se agrega al proyecto ni a Vercel)
//
// Qué hace con cada foto (idempotente: una foto ya comprimida queda por debajo del umbral y no se vuelve a tocar):
//   - JPEG calidad 80, lado mayor <= 1200 px (lo mismo que la app al subir), respetando la orientación de la cámara.
//   - Reemplaza el archivo en la MISMA ruta y CONSERVA su token de descarga: las URLs guardadas en los registros siguen
//     funcionando. Solo se reemplaza si el resultado pesa al menos 10 % menos.
//   - Crea la miniatura `images/miniatura_<nombre>` (~400 px) y guarda `imgThumbUrl` en los registros/laboratorios que la usan.
// Qué NO hace: no borra fotos, no toca fotos que ningún documento usa (solo las lista), no cambia `imgurl` ni `imgname`.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PREFIJO_MINIATURA = 'miniatura_';
const FOTO = { lado: 1200, calidad: 80 };
const MINI = { lado: 400, calidad: 70 };
const CACHE = 'public,max-age=31536000,immutable';

// ---------------- Lógica pura (con pruebas en scripts/recomprimir-fotos.test.mjs) ----------------

function leerOpciones(argv) {
  const val = (k, d) => { const a = argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  return {
    apply: argv.includes('--apply'),
    minBytes: Math.round(Number(val('min-mb', '1')) * 1024 * 1024),
    desde: val('desde', '') ? new Date(`${val('desde', '')}T00:00:00Z`) : null,
    limite: Number(val('limite', '0')) || 0,
    bucket: val('bucket', process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_storageBucket || ''),
  };
}

/**
 * files: [{ name: 'images/x.jpg', size, timeCreated }], docs: [{ coleccion, id, imgname }]
 * -> { candidatas: [{ ruta, nombre, size, creado, docs }], sinUso: [...], total }
 */
function planificar({ files, docs, minBytes, desde = null, limite = 0 }) {
  const porNombre = new Map();
  for (const d of docs) {
    if (!d.imgname) continue;
    if (!porNombre.has(d.imgname)) porNombre.set(d.imgname, []);
    porNombre.get(d.imgname).push({ coleccion: d.coleccion, id: d.id });
  }
  const pesadas = files
    .filter((f) => /^images\/[^/]+$/.test(f.name))
    .map((f) => ({ ruta: f.name, nombre: f.name.slice('images/'.length), size: Number(f.size) || 0, creado: f.timeCreated ? new Date(f.timeCreated) : null }))
    .filter((f) => !f.nombre.startsWith(PREFIJO_MINIATURA))
    .filter((f) => f.size > minBytes)
    .filter((f) => !desde || (f.creado && f.creado >= desde))
    .sort((a, b) => b.size - a.size)
    .map((f) => ({ ...f, docs: porNombre.get(f.nombre) || [] }));
  const conUso = pesadas.filter((f) => f.docs.length > 0);
  return {
    candidatas: limite > 0 ? conUso.slice(0, limite) : conUso,
    sinUso: pesadas.filter((f) => f.docs.length === 0),
    total: pesadas.reduce((s, f) => s + f.size, 0),
  };
}

/** URL de descarga de Firebase Storage (la misma forma que devuelve getDownloadURL). */
function urlDescarga(bucket, ruta, token) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(ruta)}?alt=media&token=${token}`;
}

/** Token de descarga actual de un archivo (puede haber varios separados por coma: se conserva el texto completo). */
function tokenDe(metadata) {
  return metadata?.metadata?.firebaseStorageDownloadTokens || null;
}

const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;

// ---------------- Aplicación (con dependencias inyectables para probarla sin Firebase) ----------------

/**
 * deps: { bucket: { name, file(ruta) -> { download(), save(buf, opts), getMetadata() } },
 *         actualizarDoc(coleccion, id, datos), comprimir(buf, { lado, calidad }) -> Buffer, respaldar(nombre, buf), log }
 * -> { reemplazadas, omitidas, miniaturas, errores, antes, despues }
 */
async function aplicar(plan, deps) {
  const r = { reemplazadas: 0, omitidas: 0, miniaturas: 0, errores: [], antes: 0, despues: 0 };
  for (const f of plan.candidatas) {
    try {
      const archivo = deps.bucket.file(f.ruta);
      const [[original], [meta]] = await Promise.all([archivo.download(), archivo.getMetadata()]);
      await deps.respaldar(f.nombre, original);
      const token = tokenDe(meta);
      if (!token) throw new Error('el archivo no tiene token de descarga: no se reemplaza para no romper su URL');

      const nueva = await deps.comprimir(original, FOTO);
      if (nueva.length <= original.length * 0.9) {
        await archivo.save(nueva, {
          resumable: false,
          metadata: { contentType: 'image/jpeg', cacheControl: CACHE, metadata: { firebaseStorageDownloadTokens: token } },
        });
        r.reemplazadas++;
        r.antes += original.length;
        r.despues += nueva.length;
        deps.log(`  ✔ ${f.nombre}: ${mb(original.length)} -> ${mb(nueva.length)}`);
      } else {
        r.omitidas++;
        deps.log(`  · ${f.nombre}: no baja lo suficiente (${mb(original.length)} -> ${mb(nueva.length)}), se deja igual`);
      }

      const tokenMini = crypto.randomUUID();
      const rutaMini = `images/${PREFIJO_MINIATURA}${f.nombre}`;
      const mini = await deps.comprimir(original, MINI);
      await deps.bucket.file(rutaMini).save(mini, {
        resumable: false,
        metadata: { contentType: 'image/jpeg', cacheControl: CACHE, metadata: { firebaseStorageDownloadTokens: tokenMini } },
      });
      const imgThumbUrl = urlDescarga(deps.bucket.name, rutaMini, tokenMini);
      for (const d of f.docs) await deps.actualizarDoc(d.coleccion, d.id, { imgThumbUrl });
      r.miniaturas++;
    } catch (error) {
      r.errores.push({ foto: f.nombre, mensaje: error.message });
      deps.log(`  ✘ ${f.nombre}: ${error.message}`);
    }
  }
  return r;
}

// ---------------- Programa ----------------

async function main() {
  const op = leerOpciones(process.argv.slice(2));
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Falta GOOGLE_APPLICATION_CREDENTIALS (ruta al JSON de la cuenta de servicio).');
    process.exit(1);
  }
  if (!op.bucket) {
    console.error('Falta el bucket: usa --bucket=<proyecto>.appspot.com (o FIREBASE_STORAGE_BUCKET).');
    process.exit(1);
  }
  let sharp = null;
  if (op.apply) {
    try { sharp = require('sharp'); } catch {
      console.error('Para --apply hace falta sharp:  npm install --no-save sharp');
      process.exit(1);
    }
  }
  const admin = require('firebase-admin');
  admin.initializeApp({ credential: admin.credential.applicationDefault(), storageBucket: op.bucket });
  const db = admin.firestore();
  const bucket = admin.storage().bucket();

  console.log(`Modo: ${op.apply ? 'APLICAR (respalda y reemplaza)' : 'SOLO LISTA (no se escribe nada)'}`);
  console.log(`Fotos de más de ${mb(op.minBytes)}${op.desde ? ` subidas desde ${op.desde.toISOString().slice(0, 10)}` : ''}\n`);

  const [files] = await bucket.getFiles({ prefix: 'images/' });
  const lista = files.map((f) => ({ name: f.name, size: f.metadata.size, timeCreated: f.metadata.timeCreated }));
  // Quién usa cada foto pesada: solo se leen los documentos con esos nombres (de 30 en 30).
  const pesadosNombres = planificar({ files: lista, docs: [], minBytes: op.minBytes, desde: op.desde }).sinUso.map((f) => f.nombre);
  const docs = [];
  for (const col of ['items', 'laboratorios']) {
    for (let i = 0; i < pesadosNombres.length; i += 30) {
      const snap = await db.collection(col).where('imgname', 'in', pesadosNombres.slice(i, i + 30)).get();
      snap.forEach((d) => docs.push({ coleccion: col, id: d.id, imgname: d.get('imgname') }));
    }
  }
  const plan = planificar({ files: lista, docs, minBytes: op.minBytes, desde: op.desde, limite: op.limite });

  console.log(`${plan.candidatas.length} foto(s) pesadas en uso (${mb(plan.candidatas.reduce((s, f) => s + f.size, 0))}):`);
  for (const f of plan.candidatas) {
    console.log(`  ${mb(f.size).padStart(9)}  ${f.creado ? f.creado.toISOString().slice(0, 10) : '          '}  ${f.nombre}  <- ${f.docs.map((d) => `${d.coleccion}/${d.id}`).join(', ')}`);
  }
  if (plan.sinUso.length) {
    console.log(`\n${plan.sinUso.length} foto(s) pesadas que ningún registro usa (no se tocan; se pueden revisar a mano):`);
    plan.sinUso.slice(0, 20).forEach((f) => console.log(`  ${mb(f.size).padStart(9)}  ${f.nombre}`));
  }
  if (!op.apply) {
    console.log('\nSOLO LISTA terminado. Para aplicar: node scripts/recomprimir-fotos.js --apply (con las mismas opciones)');
    return;
  }

  const dir = path.join(__dirname, '..', 'backups', `fotos-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(dir, { recursive: true });
  console.log(`\nRespaldo de los originales: ${dir}\n`);
  const comprimir = (buf, { lado, calidad }) => sharp(buf).rotate().resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: calidad, mozjpeg: true }).toBuffer();
  const r = await aplicar(plan, {
    bucket,
    comprimir,
    respaldar: async (nombre, buf) => fs.writeFileSync(path.join(dir, nombre), buf),
    actualizarDoc: (col, id, datos) => db.collection(col).doc(id).update(datos),
    log: console.log,
  });
  console.log(`\nListo: ${r.reemplazadas} reemplazada(s) (${mb(r.antes)} -> ${mb(r.despues)}), ${r.omitidas} sin cambio, ${r.miniaturas} miniatura(s), ${r.errores.length} error(es).`);
  if (r.errores.length) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { planificar, urlDescarga, tokenDe, leerOpciones, aplicar, PREFIJO_MINIATURA };

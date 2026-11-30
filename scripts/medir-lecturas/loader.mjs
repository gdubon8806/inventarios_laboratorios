// Loader de Node para medir lecturas sin Firebase: `firebase/*` -> demo/* (base en memoria con medidor) y se aceptan
// imports relativos sin extensión, como hace Next.js. Solo para scripts/medir-lecturas (no se usa en la app).
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEMO = {
  'firebase/firestore': 'firestore.js',
  'firebase/auth': 'auth.js',
  'firebase/storage': 'storage.js',
  'firebase/app': 'app.js',
  'firebase/app-check': 'app-check.js',
};

export async function resolve(specifier, context, next) {
  if (DEMO[specifier]) return { url: pathToFileURL(path.join(raiz, 'demo', DEMO[specifier])).href, shortCircuit: true };
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
    const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    if (!path.extname(base) || !existsSync(base)) {
      for (const ext of ['.js', '.mjs', '/index.js']) {
        if (existsSync(base + ext)) return { url: pathToFileURL(base + ext).href, shortCircuit: true };
      }
    }
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  // Los .js del proyecto usan sintaxis ESM (package.json no declara "type"): se cargan como módulos.
  if (url.startsWith('file:') && url.endsWith('.js') && fileURLToPath(url).startsWith(raiz) && !url.includes('node_modules')) {
    return next(url, { ...context, format: 'module' });
  }
  return next(url, context);
}

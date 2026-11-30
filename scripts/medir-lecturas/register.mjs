// Se carga con `node --import ./scripts/medir-lecturas/register.mjs ...`: simula `window.localStorage` (lo usan los módulos
// demo) y registra el loader que cambia `firebase/*` por la base demo con medidor de lecturas.
import { register } from 'node:module';

if (typeof globalThis.window === 'undefined') {
  const mem = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { mem.set(k, String(v)); },
      removeItem: (k) => { mem.delete(k); },
    },
    location: { reload() {} },
  };
}
register('./loader.mjs', import.meta.url);

// Escribe los datos sintéticos del tamaño de producción en el formato que guarda el modo demo en localStorage
// (clave `inventarios-demo-db-v3`), para probar la app completa en el navegador con ~1 600 registros.
//   node --no-warnings --import ./scripts/medir-lecturas/register.mjs scripts/medir-lecturas/exportar-datos-demo.mjs salida.json
import { writeFileSync } from 'node:fs';
import { Timestamp } from '../../demo/firestore.js';
import { construirDatos } from './datos.mjs';

const salida = process.argv[2];
if (!salida) { console.error('Falta la ruta de salida'); process.exit(1); }
const { entries, conteo } = construirDatos();
writeFileSync(salida, JSON.stringify(entries, (k, v) => (v instanceof Timestamp ? { __ts: v.toMillis() } : v)));
console.log(`${salida}: ${conteo.labs} laboratorios, ${conteo.registros} registros, ${conteo.unidades} unidades`);

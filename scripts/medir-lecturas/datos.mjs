// Datos sintéticos del tamaño de producción (PLAN_OPTIMIZACION_FIREBASE.md §3): ~20 laboratorios, ~1 600 registros,
// ~2 600 unidades. Determinista (misma semilla = mismos datos) para que las mediciones se puedan repetir.
import { Timestamp } from '../../demo/firestore.js';

export function construirDatos({ labs = 20, registrosPorLab = 80, semilla = 7 } = {}) {
  let s = semilla;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const ts = Timestamp.fromMillis(Date.UTC(2026, 10, 1));
  const out = [];
  const TIPOS = ['Equipo', 'Mobiliario', 'Herramienta', 'Suministro'];
  const NOMBRES = ['Microscopio', 'Osciloscopio', 'Multímetro', 'Silla', 'Mesa de trabajo', 'Taladro', 'Cautín', 'Guantes', 'Resistencias', 'Computadora', 'Proyector', 'Fuente de poder'];
  const MARCAS = ['Olympus', 'Fluke', 'Tektronix', 'Dell', 'Bosch', 'Genérica', ''];
  let unidades = 0;
  let codigo = 0;
  for (let l = 1; l <= labs; l++) {
    const labId = `lab-${String(l).padStart(2, '0')}`;
    out.push([`laboratorios/${labId}`, { name: `Laboratorio ${l}`, description: `Descripción ${l}`, ubicacion: `Edificio ${1 + (l % 4)}`, imgurl: '', imgname: '', activo: true, ultimaModificacion: ts }]);
    for (let n = 1; n <= registrosPorLab; n++) {
      const id = `it-${l}-${n}`;
      const tipo = pick(TIPOS);
      const malo = rnd() < 0.03; // datos incongruentes
      const cantidad = malo ? 'varios' : tipo === 'Suministro' ? 10 + Math.floor(rnd() * 90) : 1 + Math.floor(rnd() * 3.4);
      const estado = rnd();
      const estadoCodigo = malo || estado < 0.3 ? 'sinCodigo' : estado < 0.6 ? 'pendienteImprimir' : 'impreso';
      const rec = {
        equipo: `${pick(NOMBRES)} ${n}`, tipo, cantidad, marca: pick(MARCAS), modelo: `M-${Math.floor(rnd() * 900)}`,
        ubicacion: `Estante ${1 + Math.floor(rnd() * 8)}`, columnadelocalizacion: String.fromCharCode(65 + Math.floor(rnd() * 6)),
        observaciones: rnd() < 0.2 ? 'Revisar calibración antes de usar en prácticas de laboratorio.' : '',
        idLab: labId, imgurl: 'https://firebasestorage.googleapis.com/x', imgname: `${id}.jpg`,
        activo: rnd() > 0.05, estadoCodigo, ultimaModificacion: ts,
      };
      if (malo) { rec.requiereValidacion = true; rec.motivoValidacion = 'cantidad no numérica'; }
      if (estadoCodigo !== 'sinCodigo') {
        if (tipo === 'Suministro') rec.codigo = `INS-${String(++codigo).padStart(6, '0')}`;
        else rec.unidadesGeneradas = cantidad; // las unidades ya tienen código
      }
      out.push([`items/${id}`, rec]);
      if (tipo !== 'Suministro' && typeof cantidad === 'number') {
        for (let u = 1; u <= cantidad; u++) {
          unidades++;
          const uc = estadoCodigo !== 'sinCodigo' ? { codigo: `${tipo.slice(0, 3).toUpperCase()}-${String(++codigo).padStart(6, '0')}` } : {};
          out.push([`items/${id}/unidades/u${u}`, { activo: true, estado: 'bueno', numeroSerie: `SN-${l}-${n}-${u}`, ...uc }]);
        }
      }
      if (rnd() < 0.02) out.push([`reportes/r-${id}`, { registroId: id, idLab: labId, comentario: 'Falla reportada en prácticas', estadoReporte: 'abierto', fecha: ts }]);
    }
  }
  return { entries: out, conteo: { labs, registros: labs * registrosPorLab, unidades } };
}

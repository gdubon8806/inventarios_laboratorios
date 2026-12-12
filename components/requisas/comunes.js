// Piezas que comparten los modales de requisas.
import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import RemoveIcon from '@mui/icons-material/Remove';
import { estaAtrasada, textoAtraso } from '../../lib/requisas/avisos';
import { COLOR_ESTADO } from '../../lib/requisas/estados';
import { estiloEnfoque } from '../../lib/imagen/enfoque';
import { retenerImagen } from '../../lib/imagen/retener';
import { M3 } from '../../styles/theme';

export function EstadoChip({ estado }) {
  return <Chip size="small" color={COLOR_ESTADO[estado]} label={estado} />;
}

/** Etiqueta roja «Atrasada · 2 días» si se entregó y no se ha devuelto a tiempo; si no, nada. */
export function AtrasoChip({ requisa }) {
  if (!estaAtrasada(requisa)) return null;
  return <Chip size="small" label={`Atrasada · ${textoAtraso(requisa)}`} sx={{ bgcolor: M3.error, color: '#fff' }} />;
}

/** Nombre del laboratorio sobre su grupo de ítems (requisas con varios laboratorios). */
export function TituloLab({ children }) {
  return <Typography variant="body2" sx={{ fontWeight: 600, color: M3.primary, mb: 0.75 }}>{children}</Typography>;
}

/** Foto pequeña de un ítem (miniatura): solo se descarga cuando se acerca a la pantalla. */
export function Miniatura({ item, lado = 60 }) {
  const [rota, setRota] = useState(false);
  return (
    <Box sx={{ width: lado, height: lado, flexShrink: 0, borderRadius: '10px', overflow: 'hidden', bgcolor: M3.surfaceContainer, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {item.imagen && !rota ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.imagen} alt="" loading="lazy" decoding="async" width={lado} height={lado}
          onLoad={() => retenerImagen(item.imagen)} onError={() => setRota(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', ...estiloEnfoque(item.enfoque) }}
        />
      ) : (
        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '.62rem', textAlign: 'center', lineHeight: 1.1 }}>Sin imagen</Typography>
      )}
    </Box>
  );
}

/** «Marca · Modelo» o nada si el registro no los tiene. */
export function MarcaModelo({ item }) {
  return (
    <Typography variant="caption" component="div" color="text.secondary" sx={{ lineHeight: 1.35, wordBreak: 'break-word' }}>
      Marca: {item.marca || '—'} · Modelo: {item.modelo || '—'}
    </Typography>
  );
}

/**
 * Contador − [n] + entre `min` y `max`; lo escrito por encima del máximo se ajusta al máximo.
 * Con `onQuitar`, bajar del mínimo quita el ítem.
 */
export function Contador({ valor, min = 0, max, onChange, onQuitar, etiqueta }) {
  const [texto, setTexto] = useState(null); // lo que se está escribiendo mientras no sea un valor válido
  const escribir = (e) => {
    const digitos = e.target.value.replace(/\D/g, '');
    const n = Math.min(Number(digitos), max);
    if (digitos === '' || n < min) { setTexto(digitos); return; }
    setTexto(null);
    onChange(n);
  };
  const quita = onQuitar && valor <= min;
  return (
    <Box role="group" aria-label={etiqueta} sx={{ display: 'inline-flex', alignItems: 'center', bgcolor: M3.surfaceContainer, borderRadius: '12px', flexShrink: 0 }}>
      <IconButton size="small" aria-label={quita ? `Quitar ${etiqueta}` : 'Restar uno'} disabled={!onQuitar && valor <= min} onClick={() => (quita ? onQuitar() : onChange(valor - 1))}>
        {quita ? <DeleteOutlineIcon fontSize="small" /> : <RemoveIcon fontSize="small" />}
      </IconButton>
      <input
        inputMode="numeric" aria-label={`Cantidad de ${etiqueta}`} value={texto ?? valor} onChange={escribir} onBlur={() => setTexto(null)}
        onFocus={(e) => e.target.select()}
        style={{ width: 44, textAlign: 'center', border: 'none', background: 'transparent', font: 'inherit', fontWeight: 700, padding: '6px 0' }}
      />
      <IconButton size="small" aria-label="Sumar uno" disabled={valor >= max} onClick={() => onChange(valor + 1)}><AddIcon fontSize="small" /></IconButton>
    </Box>
  );
}

/** Diálogo corto de confirmación. `children`: contenido extra (p. ej. el motivo). */
export function Confirmar({ open, titulo, texto, aceptar = 'Aceptar', cancelar = 'Volver', color = 'primary', ocupado = false, onAceptar, onCerrar, children }) {
  return (
    <Dialog open={open} onClose={ocupado ? undefined : onCerrar} fullWidth maxWidth="xs">
      <DialogTitle>{titulo}</DialogTitle>
      <DialogContent>
        {texto && <Typography variant="body2">{texto}</Typography>}
        {children}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={ocupado}>{cancelar}</Button>
        <Button variant="contained" color={color} onClick={onAceptar} disabled={ocupado}>{aceptar}</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Dibuja una lista ya cargada por partes, al hacer scroll (no lee nada). `lista` debe venir de useMemo: al cambiar
 * (p. ej. por el buscador) se empieza de nuevo. -> [visibles, <elemento que va al final de la lista>]
 */
export function useProgresivo(lista, paso = 30) {
  const [limite, setLimite] = useState(paso);
  const fin = useRef(null);
  useEffect(() => { setLimite(paso); }, [lista, paso]);
  const quedan = lista.length - limite;
  useEffect(() => {
    if (quedan <= 0 || !fin.current || typeof IntersectionObserver === 'undefined') return undefined;
    const ob = new IntersectionObserver(([e]) => { if (e.isIntersecting) setLimite((n) => n + paso); });
    ob.observe(fin.current);
    return () => ob.disconnect();
  }, [quedan, paso]);
  const pie = quedan > 0 ? <Button ref={fin} fullWidth onClick={() => setLimite((n) => n + paso)}>Mostrar más ({quedan})</Button> : null;
  return [lista.slice(0, limite), pie];
}

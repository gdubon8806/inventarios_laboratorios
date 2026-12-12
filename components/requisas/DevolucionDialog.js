// Formulario de devolución: cuántas unidades volvieron de cada ítem (empieza en lo solicitado) y observaciones.
import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { devolucionValida, MAX_OBSERVACIONES } from '../../lib/requisas/validar';
import { M3 } from '../../styles/theme';
import { Contador, Miniatura } from './comunes';

export default function DevolucionDialog({ requisa, ocupado, onAceptar, onCerrar }) {
  const [cantidades, setCantidades] = useState(() => Object.fromEntries(requisa.items.map((i) => [i.id, i.cantidad])));
  const varios = requisa.labs.length > 1;
  const [observaciones, setObservaciones] = useState('');
  return (
    <Dialog open onClose={ocupado ? undefined : onCerrar} fullWidth maxWidth="sm" aria-labelledby="titulo-devolucion">
      <DialogTitle id="titulo-devolucion">Registrar devolución</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Indica cuántas unidades se devolvieron de cada ítem.</Typography>
        <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.75 }}>
          {requisa.items.map((i) => {
            const faltan = i.cantidad - cantidades[i.id];
            return (
              <Box component="li" key={i.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, p: 1, border: '1px solid #E1E3E1', borderRadius: '14px' }}>
                <Miniatura item={i} lado={44} />
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '.9rem', lineHeight: 1.25, wordBreak: 'break-word' }}>{i.nombre}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {varios && <>{i.labNombre}<br /></>}Solicitada: {i.cantidad}{faltan > 0 && <strong style={{ color: M3.error }}> · Faltan {faltan}</strong>}
                  </Typography>
                </Box>
                <Contador valor={cantidades[i.id]} min={0} max={i.cantidad} etiqueta={i.nombre} onChange={(n) => setCantidades((c) => ({ ...c, [i.id]: n }))} />
              </Box>
            );
          })}
        </Box>
        <TextField
          fullWidth multiline minRows={2} label="Observaciones (opcional)" value={observaciones} sx={{ mt: 2 }}
          onChange={(e) => setObservaciones(e.target.value)} inputProps={{ maxLength: MAX_OBSERVACIONES }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={ocupado}>Volver</Button>
        <Button
          variant="contained" disabled={ocupado || !devolucionValida(requisa.items, cantidades)}
          onClick={() => onAceptar({ cantidades, observaciones: observaciones.trim() })}
        >
          {ocupado ? 'Guardando…' : 'Aceptar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

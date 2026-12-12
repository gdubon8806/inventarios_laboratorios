// Campana: requisas Pendientes (el número) y devoluciones atrasadas (sección aparte; la campana se pone roja).
// No es en tiempo real: se lee una vez al cargar la página.
import { useState } from 'react';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import NotificationsIcon from '@mui/icons-material/Notifications';
import { formatoUso } from '../../lib/requisas/fechas';
import { resumenItems, resumenLabs } from '../../lib/requisas/requisa';
import { M3 } from '../../styles/theme';
import { AtrasoChip } from './comunes';

const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export default function CampanaRequisas({ pendientes, atrasadas, error, onAbrir }) {
  const [ancla, setAncla] = useState(null);
  const n = pendientes.length;
  const hayAtrasadas = atrasadas.length > 0;
  const textoPendientes = n === 0 ? 'Sin requisas pendientes' : contar(n, 'requisa pendiente', 'requisas pendientes');
  const textoAtrasadas = contar(atrasadas.length, 'devolución atrasada', 'devoluciones atrasadas');
  const texto = hayAtrasadas ? `${textoPendientes} · ${textoAtrasadas}` : textoPendientes;

  // Arreglos y no fragmentos: el menú de MUI necesita los elementos como hijos directos
  const titulo = (clave, t, color) => (
    <Box component="li" role="presentation" key={clave} sx={{ px: 2, py: 0.75 }}>
      <Typography variant="subtitle2" sx={{ color }}>{t}</Typography>
    </Box>
  );
  const fila = (r) => (
    <MenuItem key={r.id} onClick={() => { setAncla(null); onAbrir(r.id); }} sx={{ display: 'block', whiteSpace: 'normal', borderTop: '1px solid #EEF0F2' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 700, minWidth: 0, wordBreak: 'break-word' }}>{r.docente}</Typography>
        <AtrasoChip requisa={r} />
      </Box>
      <Typography variant="caption" component="div">{formatoUso(r.inicio, r.fin)}</Typography>
      <Typography variant="caption" component="div" sx={{ color: M3.primary }}>{resumenLabs(r, 2)}</Typography>
      <Typography variant="caption" component="div" color="text.secondary">{resumenItems(r.items)}</Typography>
    </MenuItem>
  );

  return (
    <>
      <IconButton aria-label={texto} title={texto} aria-haspopup="menu" onClick={(e) => setAncla(e.currentTarget)} sx={{ bgcolor: '#fff', color: hayAtrasadas ? M3.error : M3.primary, p: 0.9 }}>
        <Badge badgeContent={n} color="error" max={99}><NotificationsIcon fontSize="small" /></Badge>
      </IconButton>
      <Menu
        anchorEl={ancla} open={!!ancla} onClose={() => setAncla(null)}
        slotProps={{ paper: { sx: { width: 360, maxWidth: 'calc(100vw - 24px)', maxHeight: '70vh' } } }}
      >
        {hayAtrasadas && titulo('t-atrasadas', textoAtrasadas, M3.error)}
        {atrasadas.map(fila)}
        {titulo('t-pendientes', error ? 'No se pudieron leer las requisas' : textoPendientes)}
        {pendientes.map(fila)}
      </Menu>
    </>
  );
}

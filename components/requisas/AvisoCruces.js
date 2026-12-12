// Aviso en el detalle de una requisa Pendiente: ítems que no alcanzan por otras requisas en el mismo horario.
// Lee las requisas de ese día al abrir (puede haber llegado alguna después de cargar la página). Solo avisa: no bloquea,
// no reserva y no toca el inventario.
import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { buscarCruces } from '../../lib/requisas/avisos';
import { formatoDia, formatoHora } from '../../lib/requisas/fechas';
import { numeroRequisa } from '../../lib/requisas/requisa';

export default function AvisoCruces({ requisa, todas, cargarDia, onAbrir }) {
  const [estado, setEstado] = useState('cargando'); // 'cargando' | 'listo' | 'error'
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let cancelado = false;
    setEstado('cargando');
    cargarDia(requisa).then(
      () => { if (!cancelado) setEstado('listo'); },
      (e) => { console.error('No se pudo comprobar si la requisa se cruza con otras:', e); if (!cancelado) setEstado('error'); }
    );
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requisa.id, intento]);

  const cruces = useMemo(() => buscarCruces(requisa, Object.values(todas)), [requisa, todas]);

  if (estado === 'cargando') return <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 2 }}>Comprobando si se cruza con otras requisas…</Typography>;
  return (
    <>
      {estado === 'error' && (
        <Alert severity="info" sx={{ mt: 2 }} action={<Button size="small" color="inherit" onClick={() => setIntento((n) => n + 1)}>Reintentar</Button>}>
          No se pudo comprobar si esta requisa se cruza con otras.
        </Alert>
      )}
      {cruces.length > 0 && (
        <Alert severity="warning" sx={{ mt: 2, '& .MuiAlert-message': { minWidth: 0 } }}>
          <AlertTitle sx={{ fontWeight: 600 }}>Se cruza con otras requisas</AlertTitle>
          <Box component="ul" aria-label="Ítems que no alcanzan" sx={{ m: 0, pl: 2, display: 'grid', gap: 1 }}>
            {cruces.map((c) => (
              <li key={c.id}>
                <strong>{c.nombre}</strong>: se piden {c.pedidas} a la vez y hay {c.disponible}.
                {c.otras.map(({ requisa: o, cantidad, atrasada }) => (
                  <Box key={o.id} sx={{ wordBreak: 'break-word' }}>
                    <Link component="button" type="button" onClick={() => onAbrir(o.id)} sx={{ fontWeight: 600, verticalAlign: 'baseline' }}>{numeroRequisa(o.id)}</Link>
                    {' '}({o.docente}, {cantidad} {cantidad === 1 ? 'unidad' : 'unidades'}, {atrasada
                      ? `sin devolver desde el ${formatoDia(o.fin)}`
                      : `${formatoHora(o.inicio)} a ${formatoHora(o.fin)}`})
                  </Box>
                ))}
              </li>
            ))}
          </Box>
        </Alert>
      )}
    </>
  );
}

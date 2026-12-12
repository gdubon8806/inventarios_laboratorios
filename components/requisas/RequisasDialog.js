// Lista de requisas del coordinador: vista previa, filtros en memoria y descarga en Excel de lo que se ve.
import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import toast from 'react-hot-toast';

import LoadingScreen from '../ui/LoadingScreen';
import descargarRequisasXlsx from '../exportData/requisas-xlsx';
import { ATRASADAS } from '../../lib/requisas/avisos';
import { ESTADOS } from '../../lib/requisas/estados';
import { formatoUso } from '../../lib/requisas/fechas';
import { filtrarRequisas, resumenItems, resumenLabs } from '../../lib/requisas/requisa';
import { M3 } from '../../styles/theme';
import { AtrasoChip, EstadoChip, useProgresivo } from './comunes';
import { PERIODOS } from './useRequisasAdmin';

const SIN_FILTROS = { docente: '', dia: '', estado: '' };

export default function RequisasDialog({ open, onClose, requisas, onAbrir }) {
  const { lista, periodo, cargando, error, cargar, actualizar } = requisas;
  const enCelular = useMediaQuery((t) => t.breakpoints.down('sm'));
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const filtradas = useMemo(() => filtrarRequisas(lista, filtros), [lista, filtros]);
  const [visibles, pie] = useProgresivo(filtradas);
  const hayFiltros = Object.values(filtros).some(Boolean);
  const filtro = (nombre) => ({ size: 'small', value: filtros[nombre], onChange: (e) => setFiltros((f) => ({ ...f, [nombre]: e.target.value })) });

  const descargar = () => {
    try {
      descargarRequisasXlsx(filtradas);
    } catch (e) {
      console.error(e);
      toast.error('No se pudo generar el Excel.');
    }
  };

  return (
    <Dialog
      open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={enCelular} aria-labelledby="titulo-requisas"
      PaperProps={{ sx: { height: { sm: 'min(860px, calc(100vh - 64px))' } } }}
    >
      <Box component="header" sx={{ flexShrink: 0, px: { xs: 1.5, sm: 2.5 }, py: 1.25, bgcolor: M3.surfaceContainer }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Typography id="titulo-requisas" component="h2" sx={{ fontWeight: 600, fontSize: '1.1rem', flexGrow: 1 }}>Requisas</Typography>
          <Button size="small" variant="contained" startIcon={<DownloadIcon />} onClick={descargar} disabled={cargando || filtradas.length === 0}>Descargar Excel</Button>
          <IconButton aria-label="Actualizar" title="Actualizar" onClick={actualizar} disabled={cargando}><RefreshIcon /></IconButton>
          <IconButton aria-label="Cerrar" onClick={onClose} edge="end"><CloseIcon /></IconButton>
        </Box>
        <Box sx={{ display: 'grid', gap: 1, mt: 1.25, gridTemplateColumns: { xs: '1fr 1fr', sm: '1.4fr 1fr 1fr 1.5fr' } }}>
          <TextField label="Docente" {...filtro('docente')} />
          <TextField label="Día de uso" type="date" InputLabelProps={{ shrink: true }} {...filtro('dia')} />
          <TextField select label="Estado" {...filtro('estado')}>
            <MenuItem value="">Todos</MenuItem>
            {ESTADOS.map((e) => <MenuItem key={e} value={e}>{e}</MenuItem>)}
            <MenuItem value={ATRASADAS}>{ATRASADAS}</MenuItem>
          </TextField>
          <TextField select size="small" label="Período" value={periodo} disabled={cargando} onChange={(e) => cargar(e.target.value)}>
            {PERIODOS.map((p) => <MenuItem key={p.id} value={p.id}>{p.texto}</MenuItem>)}
          </TextField>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75, minHeight: 30 }}>
          <Typography variant="caption" color="text.secondary" aria-live="polite">
            {filtradas.length} de {lista.length} requisas{periodo !== 'todas' && ' del período (las pendientes y atrasadas se muestran siempre)'}
          </Typography>
          {hayFiltros && <Button size="small" onClick={() => setFiltros(SIN_FILTROS)}>Quitar filtros</Button>}
        </Box>
      </Box>

      <Box sx={{ flexGrow: 1, overflowY: 'auto', px: { xs: 1.5, sm: 2.5 }, py: 1.5 }}>
        {error && <Alert severity="error" sx={{ mb: 1.5 }}>No se pudieron leer las requisas: {error}</Alert>}
        {cargando ? <LoadingScreen inline text="Cargando requisas…" /> : (
          <Box component="ul" aria-label="Lista de requisas" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
            {visibles.map((r) => (
              <li key={r.id}>
                <Button
                  fullWidth variant="outlined" color="inherit" onClick={() => onAbrir(r.id)}
                  sx={{ display: 'block', textAlign: 'left', p: 1.5, borderRadius: '14px', borderColor: '#cfd8dc', bgcolor: '#fff', fontWeight: 400 }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                    <Typography component="span" sx={{ fontWeight: 700, flexGrow: 1, minWidth: 0, wordBreak: 'break-word' }}>{r.docente}</Typography>
                    <AtrasoChip requisa={r} />
                    <EstadoChip estado={r.estado} />
                  </Box>
                  <Typography variant="body2">{formatoUso(r.inicio, r.fin)}</Typography>
                  <Typography variant="body2" sx={{ color: M3.primary }}>{resumenLabs(r, 2)}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-word' }}>{resumenItems(r.items)}</Typography>
                </Button>
              </li>
            ))}
          </Box>
        )}
        {!cargando && pie}
        {!cargando && !error && filtradas.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
            {lista.length === 0 ? 'No hay requisas en este período.' : 'Ninguna requisa coincide con los filtros.'}
          </Typography>
        )}
      </Box>
    </Dialog>
  );
}

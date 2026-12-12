// Detalle de una requisa (solo admin): toda la información, historial, PDF y los cambios de estado que permite el actual.
import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import CloseIcon from '@mui/icons-material/Close';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import toast from 'react-hot-toast';

import descargarRequisaPdf from '../exportData/requisa-pdf';
import { cambiarEstado, leerRequisa } from '../firebase/requisas';
import { CANCELADO, DEVUELTO, ENTREGADO, llevaMotivo, PENDIENTE, puedePasar, RECHAZADO } from '../../lib/requisas/estados';
import { formatoDia, formatoFechaHora, formatoHora } from '../../lib/requisas/fechas';
import { agruparPorLab, historial, numeroRequisa } from '../../lib/requisas/requisa';
import { MAX_MOTIVO } from '../../lib/requisas/validar';
import { M3 } from '../../styles/theme';
import AvisoCruces from './AvisoCruces';
import { AtrasoChip, Confirmar, EstadoChip, MarcaModelo, Miniatura, TituloLab } from './comunes';
import DevolucionDialog from './DevolucionDialog';

const ACCIONES = [
  { estado: RECHAZADO, boton: 'Rechazar', color: 'error', variant: 'outlined', titulo: '¿Rechazar la requisa?', texto: 'Coordinación no aprueba la solicitud.' },
  { estado: CANCELADO, boton: 'Cancelar', color: 'warning', variant: 'outlined', titulo: '¿Cancelar la requisa?', texto: 'Se cancela a petición del docente.' },
  { estado: ENTREGADO, boton: 'Entregado', color: 'primary', variant: 'contained', titulo: '¿Marcar como entregado?', texto: 'Confirma que los ítems se entregaron al docente.' },
  { estado: DEVUELTO, boton: 'Devuelto', color: 'primary', variant: 'contained' }, // abre el formulario de devolución
];

function Dato({ etiqueta, children }) {
  if (!children) return null;
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" component="div">{etiqueta}</Typography>
      <Typography variant="body2" component="div" sx={{ fontWeight: 600, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{children}</Typography>
    </Box>
  );
}

function Cantidades({ item, devolucion }) {
  if (!devolucion) return <Typography sx={{ fontWeight: 700, ml: 'auto', whiteSpace: 'nowrap' }}>× {item.cantidad}</Typography>;
  const devuelta = devolucion.cantidades[item.id];
  const diferencia = item.cantidad - devuelta;
  const celdas = [['Solicitada', item.cantidad], ['Devuelta', devuelta], ['Diferencia', diferencia]];
  return (
    <Box sx={{ display: 'flex', gap: 1.5, ml: 'auto', textAlign: 'center' }}>
      {celdas.map(([k, v]) => (
        <div key={k}>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.2 }}>{k}</Typography>
          <Typography component="div" sx={{ fontWeight: 700, color: k === 'Diferencia' && v > 0 ? M3.error : 'inherit' }}>{v}</Typography>
        </div>
      ))}
    </Box>
  );
}

const Titulo = ({ children }) => <Typography variant="subtitle2" sx={{ mt: 2.5, mb: 1 }}>{children}</Typography>;

// `todas` y `cargarDia`: requisas en memoria y lectura de las de ese día, para avisar de pedidos que se cruzan.
export default function RequisaDetalle({ requisa: r, todas, cargarDia, onAbrir, onCerrar, onCambio }) {
  const grupos = agruparPorLab(r.items);
  const enCelular = useMediaQuery((t) => t.breakpoints.down('sm'));
  const [accion, setAccion] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const aplicar = async (estado, extra) => {
    setOcupado(true);
    try {
      onCambio(await cambiarEstado(r, estado, extra));
      toast.success(`Requisa marcada como ${estado}.`);
      setAccion(null);
    } catch (error) {
      // Lo más común: otra persona ya cambió el estado. Se trae la versión actual para no seguir con datos viejos.
      const actual = await leerRequisa(r.id).catch(() => null);
      if (actual && actual.estado !== r.estado) {
        onCambio(actual);
        setAccion(null);
        toast.error(`La requisa ya había cambiado a ${actual.estado}. Se actualizó la información.`);
      } else {
        toast.error(error.message);
      }
    } finally {
      setOcupado(false);
    }
  };

  const descargar = () => descargarRequisaPdf(r).catch((error) => {
    console.error(error);
    toast.error('No se pudo generar el PDF.');
  });

  return (
    <Dialog open onClose={ocupado ? undefined : onCerrar} fullWidth maxWidth="md" fullScreen={enCelular} aria-labelledby="titulo-requisa">
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2.5, py: 1.25, bgcolor: M3.surfaceContainer }}>
        <Typography id="titulo-requisa" component="h2" sx={{ fontWeight: 600, fontSize: '1.1rem' }}>{numeroRequisa(r.id)}</Typography>
        <EstadoChip estado={r.estado} />
        <AtrasoChip requisa={r} />
        <IconButton aria-label="Cerrar" onClick={onCerrar} edge="end" sx={{ ml: 'auto' }}><CloseIcon /></IconButton>
      </Box>

      <DialogContent>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <Dato etiqueta="Docente">{r.docente}</Dato>
          <Dato etiqueta={r.labs.length > 1 ? 'Laboratorios' : 'Laboratorio'}>{r.labs.map((l) => l.nombre).join('\n') || 'Sin laboratorio'}</Dato>
          <Dato etiqueta="Fecha de uso">{formatoDia(r.inicio)}</Dato>
          <Dato etiqueta="Horario">{formatoHora(r.inicio)} a {formatoHora(r.fin)}</Dato>
          <Dato etiqueta="Fecha de creación">{formatoFechaHora(r.creadaEn)}</Dato>
          <Dato etiqueta="Nota">{r.nota}</Dato>
        </Box>
        {llevaMotivo(r.estado) && (
          <Alert severity={r.estado === RECHAZADO ? 'error' : 'warning'} sx={{ mt: 2, wordBreak: 'break-word' }}>
            <strong>Motivo:</strong> {r.motivo || 'No se indicó.'}
          </Alert>
        )}

        {r.estado === PENDIENTE && <AvisoCruces requisa={r} todas={todas} cargarDia={cargarDia} onAbrir={onAbrir} />}

        <Titulo>Ítems solicitados ({r.items.length})</Titulo>
        {grupos.map((g) => (
          <Box key={g.lab} sx={{ mb: 1.5 }}>
            {grupos.length > 1 && <TituloLab>{g.lab}</TituloLab>}
            <Box component="ul" aria-label={`Ítems de ${g.lab}`} sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.75 }}>
              {g.items.map((i) => (
                <Box component="li" key={i.id} sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.25, p: 1, border: '1px solid #E1E3E1', borderRadius: '14px' }}>
                  <Miniatura item={i} />
                  <Box sx={{ flex: '1 1 150px', minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '.92rem', lineHeight: 1.25, wordBreak: 'break-word' }}>{i.nombre}</Typography>
                    <MarcaModelo item={i} />
                    <Typography variant="caption" color="text.secondary">Disponible al solicitar: {i.disponible}</Typography>
                  </Box>
                  <Cantidades item={i} devolucion={r.devolucion} />
                </Box>
              ))}
            </Box>
          </Box>
        ))}
        {r.devolucion && <Box sx={{ mt: 1.5 }}><Dato etiqueta="Observaciones de la devolución">{r.devolucion.observaciones || 'Sin observaciones.'}</Dato></Box>}

        <Titulo>Historial</Titulo>
        <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.75 }}>
          {historial(r).map((h, n) => (
            <Box component="li" key={h.estado} sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <EstadoChip estado={h.estado} />
              <Typography variant="body2">{formatoFechaHora(h.fecha)}</Typography>
              {h.por && <Typography variant="caption" color="text.secondary">{n === 0 ? 'creada por' : 'por'} {h.por}</Typography>}
            </Box>
          ))}
        </Box>
      </DialogContent>

      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, p: 2, borderTop: '1px solid #E1E3E1', '& > :not(style) ~ :not(style)': { ml: 0 } }}>
        <Button startIcon={<PictureAsPdfIcon />} onClick={descargar} sx={{ mr: 'auto' }}>Descargar PDF</Button>
        {ACCIONES.filter((a) => puedePasar(r.estado, a.estado)).map((a) => (
          <Button key={a.estado} color={a.color} variant={a.variant} onClick={() => { setMotivo(''); setAccion(a); }}>{a.boton}</Button>
        ))}
      </DialogActions>

      {accion?.estado === DEVUELTO ? (
        <DevolucionDialog requisa={r} ocupado={ocupado} onCerrar={() => setAccion(null)} onAceptar={(devolucion) => aplicar(DEVUELTO, { devolucion })} />
      ) : accion && (
        <Confirmar
          open titulo={accion.titulo} texto={`${accion.texto} No se puede deshacer.`} aceptar={ocupado ? 'Guardando…' : accion.boton} color={accion.color}
          ocupado={ocupado} onCerrar={() => setAccion(null)} onAceptar={() => aplicar(accion.estado, { motivo })}
        >
          {llevaMotivo(accion.estado) && (
            <TextField
              fullWidth multiline minRows={2} label="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)}
              inputProps={{ maxLength: MAX_MOTIVO }} sx={{ mt: 2 }}
            />
          )}
        </Confirmar>
      )}
    </Dialog>
  );
}

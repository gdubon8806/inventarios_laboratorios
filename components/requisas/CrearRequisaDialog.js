// Modal «Crear requisa» (invitado y admin): 1) elegir laboratorio  2) datos e ítems  3) confirmación con el PDF.
// Una requisa puede llevar ítems de varios laboratorios: la selección no se pierde al volver al paso 1 por otro.
// El encabezado, con «Solicitar requisa» y el resumen, está fuera de la zona con scroll: siempre queda a la vista.
// Los laboratorios ya están en la pantalla principal (0 lecturas); los ítems se leen una vez por laboratorio y sesión.
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import AddIcon from '@mui/icons-material/Add';
import SendIcon from '@mui/icons-material/Send';
import toast from 'react-hot-toast';

import SearchAppBar from '../searchBar';
import LoadingScreen from '../ui/LoadingScreen';
import descargarRequisaPdf from '../exportData/requisa-pdf';
import { readLabRecords } from '../firebase/generate-missing-codes';
import { crearRequisa } from '../firebase/requisas';
import { obtenerItemsLab } from '../../lib/cache/lab-items-cache';
import { diaDe, formatoFechaHora, formatoUso } from '../../lib/requisas/fechas';
import { buscarItems, buscarLaboratorios, numeroRequisa, resumenItems, resumenLabs } from '../../lib/requisas/requisa';
import { HORAS_ANTICIPACION, idsDeLabs, inicioMinimo, MAX_DOCENTE, MAX_NOTA, validarRequisa } from '../../lib/requisas/validar';
import { M3 } from '../../styles/theme';
import { Confirmar, Contador, MarcaModelo, Miniatura, TituloLab, useProgresivo } from './comunes';

const FORM_VACIO = { docente: '', fecha: '', horaInicio: '', horaFin: '', nota: '' };

const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const FilaItem = memo(function FilaItem({ item, cantidad, onCantidad }) {
  const elegido = cantidad > 0;
  return (
    <Box
      component="li" data-item={item.id}
      sx={{
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.25, p: 1, borderRadius: '14px', border: '1px solid',
        borderColor: elegido ? M3.primary : '#E1E3E1', bgcolor: elegido ? '#F3F7FE' : '#fff', opacity: item.bloqueo ? 0.6 : 1,
      }}
    >
      <Miniatura item={item} />
      <Box sx={{ flex: '1 1 150px', minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700, fontSize: '.92rem', lineHeight: 1.25, wordBreak: 'break-word' }}>{item.nombre}</Typography>
        <MarcaModelo item={item} />
        <Typography variant="caption" component="div" sx={{ fontWeight: 600, color: item.bloqueo ? M3.error : M3.onSurfaceVariant }}>
          {item.bloqueo ?? `Disponible: ${item.disponible}`}
        </Typography>
      </Box>
      <Box sx={{ ml: 'auto' }}>
        {elegido ? (
          <Contador valor={cantidad} min={1} max={item.disponible} etiqueta={item.nombre} onChange={(n) => onCantidad(item, n)} onQuitar={() => onCantidad(item, 0)} />
        ) : (
          <Button size="small" variant="outlined" disabled={!!item.bloqueo} onClick={() => onCantidad(item, 1)} aria-label={`Agregar ${item.nombre}`}>Agregar</Button>
        )}
      </Box>
    </Box>
  );
});

// `porLab`: cuántos ítems lleva elegidos de cada laboratorio
function ListaLaboratorios({ labs, porLab, onElegir }) {
  const [busqueda, setBusqueda] = useState('');
  const visibles = useMemo(
    () => buscarLaboratorios(labs, busqueda).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es')),
    [labs, busqueda]
  );
  return (
    <>
      <SearchAppBar setFilter={setBusqueda} placeholder="Buscar laboratorio" autoFocus />
      <Box component="ul" aria-label="Laboratorios" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1.5, display: 'grid', gap: 0.75 }}>
        {visibles.map((lab) => (
          <li key={lab.id}>
            <Button
              fullWidth variant="outlined" color="inherit" endIcon={<ChevronRightIcon />} onClick={() => onElegir(lab)}
              sx={{ justifyContent: 'space-between', textAlign: 'left', py: 1.25, bgcolor: porLab[lab.id] ? '#F3F7FE' : '#fff', borderColor: '#cfd8dc' }}
            >
              <Box component="span" sx={{ flexGrow: 1, minWidth: 0 }}>{lab.name}</Box>
              {porLab[lab.id] > 0 && <Chip size="small" color="primary" label={contar(porLab[lab.id], 'ítem', 'ítems')} sx={{ ml: 1 }} />}
            </Button>
          </li>
        ))}
      </Box>
      {visibles.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
          {labs.length === 0 ? 'No hay laboratorios.' : 'Ningún laboratorio coincide con la búsqueda.'}
        </Typography>
      )}
    </>
  );
}

// `items`: los del laboratorio abierto. «Ver solo seleccionados» muestra los elegidos de TODOS los laboratorios, agrupados.
function ListaItems({ items, seleccion, nombreLab, onCantidad }) {
  const [busqueda, setBusqueda] = useState('');
  const [soloElegidos, setSoloElegidos] = useState(false);
  const elegidos = Object.keys(seleccion).length;
  // Al quitar el último elegido se vuelve a la lista completa
  useEffect(() => { if (elegidos === 0) setSoloElegidos(false); }, [elegidos]);

  const filtrados = useMemo(
    () => {
      if (!soloElegidos) return buscarItems(items, busqueda);
      const todos = Object.values(seleccion).map((e) => e.item);
      const orden = idsDeLabs(todos);
      return buscarItems(todos.sort((a, b) => orden.indexOf(a.idLab) - orden.indexOf(b.idLab)), busqueda);
    },
    // Con el interruptor apagado la lista no depende de la selección (no vuelve al principio al cambiar cantidades)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, busqueda, soloElegidos, soloElegidos ? elegidos : 0]
  );
  const [visibles, pie] = useProgresivo(filtrados);

  return (
    <>
      <SearchAppBar setFilter={setBusqueda} placeholder="Buscar por nombre, marca o modelo" />
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, my: 0.5, minHeight: 42 }}>
        <Typography variant="caption" color="text.secondary">{filtrados.length} de {contar(soloElegidos ? elegidos : items.length, 'ítem', 'ítems')}</Typography>
        {elegidos > 0 && (
          <FormControlLabel
            control={<Checkbox size="small" checked={soloElegidos} onChange={(e) => setSoloElegidos(e.target.checked)} />}
            label={<Typography variant="caption">Ver solo seleccionados ({elegidos})</Typography>} sx={{ mr: 0 }}
          />
        )}
      </Box>
      <Box component="ul" aria-label={soloElegidos ? 'Ítems seleccionados' : 'Ítems del laboratorio'} sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.75 }}>
        {visibles.map((item, n) => (
          <Fragment key={item.id}>
            {soloElegidos && item.idLab !== visibles[n - 1]?.idLab && <Box component="li" sx={{ mt: n > 0 ? 1 : 0 }}><TituloLab>{nombreLab(item.idLab)}</TituloLab></Box>}
            <FilaItem item={item} cantidad={seleccion[item.id]?.cantidad ?? 0} onCantidad={onCantidad} />
          </Fragment>
        ))}
      </Box>
      {pie}
      {filtrados.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
          {items.length === 0 && !soloElegidos ? 'Este laboratorio no tiene ítems.' : 'Ningún ítem coincide con la búsqueda.'}
        </Typography>
      )}
    </>
  );
}

function DatosRequisa({ form, setForm, errores }) {
  const campo = (nombre, extra) => ({
    size: 'small', fullWidth: true, value: form[nombre], error: !!errores[nombre], helperText: errores[nombre],
    onChange: (e) => setForm((f) => ({ ...f, [nombre]: e.target.value })), ...extra,
  });
  const fijo = { InputLabelProps: { shrink: true } };
  const minimo = new Date(Math.ceil(inicioMinimo().getTime() / 60000) * 60000); // al minuto siguiente: lo que se muestra se acepta
  return (
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', sm: '2fr 1fr 1fr' } }}>
      <TextField label="Nombre del docente" required {...campo('docente', { inputProps: { maxLength: MAX_DOCENTE } })} sx={{ gridColumn: '1 / -1' }} />
      <TextField label="Fecha de uso" type="date" required {...campo('fecha', { ...fijo, inputProps: { min: diaDe(minimo) } })} sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }} />
      <TextField label="Hora de inicio" type="time" required {...campo('horaInicio', fijo)} />
      <TextField label="Hora de fin" type="time" required {...campo('horaFin', fijo)} />
      <Typography variant="caption" color="text.secondary" sx={{ gridColumn: '1 / -1', mt: -0.75 }}>
        Con al menos {HORAS_ANTICIPACION} horas de anticipación: desde el {formatoFechaHora(minimo)}
      </Typography>
      <TextField label="Nota (opcional)" multiline maxRows={4} {...campo('nota', { inputProps: { maxLength: MAX_NOTA } })} sx={{ gridColumn: '1 / -1' }} />
    </Box>
  );
}

export default function CrearRequisaDialog({ open, onClose, labs, isAdmin, onCreada }) {
  const enCelular = useMediaQuery((t) => t.breakpoints.down('sm'));
  const [paso, setPaso] = useState('lab'); // 'lab' | 'datos' | 'listo'
  const [lab, setLab] = useState(null);
  const [items, setItems] = useState(null); // null = cargando
  const [errorItems, setErrorItems] = useState(null);
  const [form, setForm] = useState(FORM_VACIO);
  const [seleccion, setSeleccion] = useState({}); // { [itemId]: { item, cantidad } }: aparte de la lista, buscar no la toca
  const [intentado, setIntentado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [creada, setCreada] = useState(null);
  const [descargando, setDescargando] = useState(false);
  const [confirmacion, setConfirmacion] = useState(null); // { titulo, texto, aceptar, accion }
  const labPedido = useRef(null);
  const zona = useRef(null);

  const elegidos = Object.values(seleccion);
  const idsLabs = idsDeLabs(elegidos.map((e) => e.item));
  const porLab = Object.fromEntries(idsLabs.map((id) => [id, elegidos.filter((e) => e.item.idLab === id).length]));
  const nombreLab = (id) => labs.find((l) => l.id === id)?.name ?? 'Laboratorio';
  const unidades = elegidos.reduce((s, e) => s + e.cantidad, 0);

  const cargarItems = async (elegido) => {
    labPedido.current = elegido.id;
    setItems(null);
    setErrorItems(null);
    try {
      const lista = await obtenerItemsLab(elegido.id, readLabRecords);
      if (labPedido.current === elegido.id) setItems(lista); // si ya eligió otro laboratorio, se ignora
    } catch (error) {
      console.error('No se pudieron leer los ítems:', error);
      if (labPedido.current === elegido.id) setErrorItems(error?.message ?? 'Error desconocido');
    }
  };

  // La selección se conserva: la requisa puede llevar ítems de varios laboratorios
  const elegirLab = (elegido) => {
    setLab(elegido);
    setPaso('datos');
    cargarItems(elegido);
  };

  const cambiarCantidad = useCallback((item, cantidad) => setSeleccion((s) => {
    if (cantidad > 0) return { ...s, [item.id]: { item, cantidad } };
    const { [item.id]: _quitado, ...resto } = s;
    return resto;
  }), []);

  const reiniciar = () => {
    setPaso('lab'); setLab(null); setItems(null); setForm(FORM_VACIO); setSeleccion({}); setIntentado(false); setCreada(null); setConfirmacion(null);
    labPedido.current = null;
  };
  const cerrar = () => {
    if (enviando) return;
    const hayDatos = paso !== 'listo' && (elegidos.length > 0 || Object.values(form).some(Boolean));
    if (!hayDatos) { onClose(); return; }
    setConfirmacion({ titulo: '¿Descartar la requisa?', texto: 'Se perderá lo que llevas escrito y seleccionado.', aceptar: 'Descartar', accion: onClose });
  };

  const revision = validarRequisa(form, elegidos);
  // Antes de enviar solo se avisa del horario que ya está escrito; al intentar enviar, de todo lo que falta
  const errores = intentado ? revision.errores : {
    ...(form.fecha && form.horaInicio && revision.errores.horaInicio ? { horaInicio: revision.errores.horaInicio } : {}),
    ...(form.fecha && form.horaInicio && form.horaFin && revision.errores.horaFin ? { horaFin: revision.errores.horaFin } : {}),
  };

  const enviar = async () => {
    if (enviando) return;
    setIntentado(true);
    const final = validarRequisa(form, elegidos); // con la hora de ESTE momento
    if (!final.ok) {
      toast.error(Object.values(final.errores)[0]);
      setPaso('datos');
      if (Object.keys(final.errores).some((k) => k !== 'items')) zona.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setEnviando(true);
    try {
      const requisa = await crearRequisa({ labs, datos: final.datos });
      setCreada(requisa);
      setPaso('listo');
      onCreada?.(requisa);
    } catch (error) {
      toast.error(error.message, { duration: 7000 });
    } finally {
      setEnviando(false);
    }
  };

  const descargar = async () => {
    setDescargando(true);
    try {
      await descargarRequisaPdf(creada);
    } catch (error) {
      console.error(error);
      toast.error('No se pudo generar el PDF. Inténtalo de nuevo.');
    } finally {
      setDescargando(false);
    }
  };

  return (
    <Dialog
      open={open} onClose={(_, motivo) => { if (motivo !== 'backdropClick') cerrar(); }} fullWidth maxWidth="md" fullScreen={enCelular}
      TransitionProps={{ onExited: reiniciar }} aria-labelledby="titulo-crear-requisa"
      PaperProps={{ sx: { height: { sm: 'min(860px, calc(100vh - 64px))' } } }}
    >
      <Box component="header" sx={{ flexShrink: 0, px: { xs: 1.5, sm: 2.5 }, py: 1.25, bgcolor: M3.surfaceContainer, boxShadow: '0 2px 8px rgba(11,87,208,.10)', zIndex: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {paso === 'datos' && (
            <IconButton aria-label="Elegir otro laboratorio" title="Elegir otro laboratorio" onClick={() => setPaso('lab')} disabled={enviando} edge="start"><ArrowBackIcon /></IconButton>
          )}
          {paso === 'lab' && lab && (
            <IconButton aria-label="Volver a los ítems" title="Volver a los ítems" onClick={() => setPaso('datos')} disabled={enviando} edge="start"><ArrowBackIcon /></IconButton>
          )}
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Typography id="titulo-crear-requisa" component="h2" sx={{ fontWeight: 600, fontSize: '1.1rem', lineHeight: 1.2 }}>
              {paso === 'listo' ? 'Requisa enviada' : 'Crear requisa'}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap title={paso === 'datos' ? lab?.name : undefined}>
              {paso === 'lab' ? (elegidos.length > 0 ? 'Elige otro laboratorio' : 'Elige el laboratorio') : paso === 'listo' ? resumenLabs(creada, 2) : lab?.name}
            </Typography>
          </Box>
          <IconButton aria-label="Cerrar" onClick={cerrar} disabled={enviando} edge="end"><CloseIcon /></IconButton>
        </Box>
        {(paso === 'datos' || (paso === 'lab' && elegidos.length > 0)) && (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mt: 1 }}>
            <Typography variant="body2" aria-live="polite" sx={{ fontWeight: 600, color: errores.items && elegidos.length === 0 ? M3.error : M3.onSurface }}>
              {elegidos.length === 0 ? 'Ningún ítem seleccionado' : `${contar(elegidos.length, 'ítem', 'ítems')} · ${contar(unidades, 'unidad', 'unidades')}${idsLabs.length > 1 ? ` · ${idsLabs.length} laboratorios` : ''}`}
            </Typography>
            <Button variant="contained" startIcon={<SendIcon />} onClick={enviar} disabled={enviando} sx={{ flexShrink: 0 }}>
              {enviando ? 'Enviando…' : 'Solicitar requisa'}
            </Button>
          </Box>
        )}
      </Box>

      <Box ref={zona} data-zona-scroll sx={{ flexGrow: 1, overflowY: 'auto', px: { xs: 1.5, sm: 2.5 }, py: 2 }}>
        {paso === 'lab' && <ListaLaboratorios labs={labs} porLab={porLab} onElegir={elegirLab} />}

        {paso === 'datos' && (
          <>
            <DatosRequisa form={form} setForm={setForm} errores={errores} />
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mt: 2, mb: 1 }}>
              <Typography variant="subtitle2">Ítems de {lab.name}</Typography>
              <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setPaso('lab')} disabled={enviando}>Agregar de otro laboratorio</Button>
            </Box>
            {errorItems ? (
              <Alert severity="error" action={<Button size="small" color="inherit" onClick={() => cargarItems(lab)}>Reintentar</Button>}>
                No se pudieron cargar los ítems: {errorItems}
              </Alert>
            ) : !items ? (
              <LoadingScreen inline text="Cargando ítems…" />
            ) : (
              <ListaItems key={lab.id} items={items} seleccion={seleccion} nombreLab={nombreLab} onCantidad={cambiarCantidad} />
            )}
          </>
        )}

        {paso === 'listo' && creada && (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center', py: 3 }}>
            <CheckCircleIcon sx={{ fontSize: 56, color: M3.success }} />
            <Typography variant="h6">{numeroRequisa(creada.id)}</Typography>
            <Typography variant="body2">
              {creada.docente}<br />
              {resumenLabs(creada)}<br />
              {formatoUso(creada.inicio, creada.fin)}<br />
              {resumenItems(creada.items, 4)}
            </Typography>
            <Typography variant="body2">Queda en estado <strong>Pendiente</strong> hasta que coordinación la revise.</Typography>
            {!isAdmin && (
              <Alert severity="warning" sx={{ textAlign: 'left' }}>Descarga el PDF ahora: al cerrar esta ventana no podrás volver a ver la requisa.</Alert>
            )}
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Button variant="contained" startIcon={<PictureAsPdfIcon />} onClick={descargar} disabled={descargando}>{descargando ? 'Generando…' : 'Descargar PDF'}</Button>
              <Button variant="outlined" onClick={cerrar}>Cerrar</Button>
            </Box>
          </Box>
        )}
      </Box>

      <Confirmar
        open={!!confirmacion} titulo={confirmacion?.titulo} texto={confirmacion?.texto} aceptar={confirmacion?.aceptar}
        onCerrar={() => setConfirmacion(null)} onAceptar={() => { const { accion } = confirmacion; setConfirmacion(null); accion(); }}
      />
    </Dialog>
  );
}

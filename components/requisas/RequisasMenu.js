// Botones de requisas del encabezado de la pantalla principal (único punto de entrada; ver PLAN_REQUISAS.md):
// «Crear requisa» para todos; «Requisas» y la campana solo para el admin.
import { useState } from 'react';
import Button from '@mui/material/Button';
import AssignmentIcon from '@mui/icons-material/Assignment';
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd';
import CampanaRequisas from './CampanaRequisas';
import CrearRequisaDialog from './CrearRequisaDialog';
import RequisaDetalle from './RequisaDetalle';
import RequisasDialog from './RequisasDialog';
import useRequisasAdmin from './useRequisasAdmin';

export default function RequisasMenu({ labs, isAdmin, uid }) {
  const requisas = useRequisasAdmin(isAdmin, uid);
  const [crear, setCrear] = useState(false);
  const [lista, setLista] = useState(false);
  const [abierta, setAbierta] = useState(null); // id de la requisa en el detalle
  const detalle = isAdmin ? requisas.requisas[abierta] : null;

  return (
    <>
      {isAdmin && (
        <>
          <Button size="small" variant="outlined" startIcon={<AssignmentIcon />} aria-label="Requisas" onClick={() => { setLista(true); requisas.cargar(requisas.periodo); }}>Requisas</Button>
          <CampanaRequisas pendientes={requisas.pendientes} atrasadas={requisas.atrasadas} error={requisas.error} onAbrir={setAbierta} />
        </>
      )}
      <Button size="small" variant="contained" startIcon={<PlaylistAddIcon />} aria-label="Crear requisa" onClick={() => setCrear(true)}>Crear requisa</Button>

      <CrearRequisaDialog open={crear} onClose={() => setCrear(false)} labs={labs} isAdmin={isAdmin} onCreada={isAdmin ? requisas.guardar : undefined} />
      {isAdmin && <RequisasDialog open={lista} onClose={() => setLista(false)} requisas={requisas} onAbrir={setAbierta} />}
      {detalle && (
        <RequisaDetalle
          key={detalle.id} requisa={detalle} todas={requisas.requisas} cargarDia={requisas.cargarDia}
          onAbrir={setAbierta} onCerrar={() => setAbierta(null)} onCambio={requisas.guardar}
        />
      )}
    </>
  );
}

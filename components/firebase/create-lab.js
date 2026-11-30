import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { firestore } from '../../firebaseConfig'; // Aquí importa la instancia de Firestore desde tu archivo de configuración de Firebase
import { auditFields } from './audit';
import { emptyLabSummary } from '../../lib/inventory/lab-summary';

// Función para agregar un nuevo laboratorio a Firestore.
// `ubicacion` es opcional (campo nuevo del plan V2). Los laboratorios NO llevan código de barras.
// Devuelve el id del documento, o false si falló (los llamadores comprueban `=== false`).
// `imgEnfoque` (opcional): zona de la foto que se ve en la tarjeta (la foto se guarda completa).
// `imgThumbUrl` (opcional): miniatura de la foto para la tarjeta (PLAN_OPTIMIZACION_FIREBASE.md §5.4).
export default async function createLab(name, description, imgurl, imgname, ubicacion = '', imgEnfoque = null, imgThumbUrl = null) {
    try {
        const laboratoriosRef = collection(firestore, 'laboratorios');
        const nuevoLaboratorio = {
            name: name,
            description: description,
            imgurl: imgurl,
            imgname: imgname,
            imgEnfoque: imgurl ? imgEnfoque : null,
            imgThumbUrl: imgurl ? imgThumbUrl : null,
            ubicacion: (ubicacion || '').trim(),
            activo: true,
            // Resumen vacío (PLAN_OPTIMIZACION_FIREBASE.md §5.1): así la pantalla principal no tiene que leer `items`.
            resumen: { ...emptyLabSummary(), actualizado: serverTimestamp() },
            ...auditFields(),
        };
        const response = await addDoc(laboratoriosRef, nuevoLaboratorio);
        return response.id;
    } catch (error) {
        console.error('Error al agregar laboratorio: ', error);
        return false;
    }
};

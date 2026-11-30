import { storage } from '../../firebaseConfig';
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import Compressor from 'compressorjs';
import { OPCIONES_MINIATURA, nombreMiniatura } from '../../lib/imagen/miniatura';

// Caché del navegador de 1 año (PLAN_OPTIMIZACION_FIREBASE.md §5.4): el nombre es único (lleva la hora), así que una
// foto nueva nunca reutiliza la URL de otra y el navegador no vuelve a descargar la misma foto en cada visita.
const METADATOS = { cacheControl: 'public,max-age=31536000,immutable' };

const generateUniqueFileName = (file) => {
  const timestamp = new Date().getTime();
  const fileName = file.name;
  const fileExtension = fileName.split('.').pop();
  const uniqueFileName = `${fileName}_${timestamp}.${fileExtension}`;
  return uniqueFileName;
};

// Miniatura (~400 px) para tarjetas y listas. Si no se puede crear, se devuelve null y se usa la foto completa.
function crearMiniatura(file) {
  return new Promise((resolve) => {
    try {
      new Compressor(file, { ...OPCIONES_MINIATURA, success: resolve, error: () => resolve(null) });
    } catch {
      resolve(null);
    }
  });
}

async function subirMiniatura(file, uniqueFileName) {
  try {
    const mini = await crearMiniatura(file);
    if (!mini) return null;
    const miniRef = ref(storage, `images/${nombreMiniatura(uniqueFileName)}`);
    await uploadBytes(miniRef, mini, { ...METADATOS, contentType: mini.type || file.type });
    return await getDownloadURL(miniRef);
  } catch (error) {
    console.warn('No se pudo subir la miniatura; se usará la foto completa:', error);
    return null;
  }
}

// -> [1, url, nombre, urlMiniatura | null] o [0, null, null, null]
const uploadImage = async (file) => {
  try {
    const uniqueFileName = generateUniqueFileName(file);
    const storageRef = ref(storage, `images/${uniqueFileName}`);
    await uploadBytes(storageRef, file, METADATOS);
    const imageUrl = await getDownloadURL(storageRef);
    const thumbUrl = await subirMiniatura(file, uniqueFileName);
    return [1, imageUrl, uniqueFileName, thumbUrl];
  } catch (error) {
    console.error('Error al cargar la imagen:', error);
    return [0, null, null, null];
  }
};

export { uploadImage };

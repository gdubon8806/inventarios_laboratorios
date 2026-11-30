import { storage } from '../../firebaseConfig';
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

const generateUniqueFileName = (file) => {
  const timestamp = new Date().getTime();
  const fileName = file.name;
  const fileExtension = fileName.split('.').pop();
  const uniqueFileName = `${fileName}_${timestamp}.${fileExtension}`;
  return uniqueFileName;
};

const uploadImage = async (file) => {
  try {
    const uniqueFileName = generateUniqueFileName(file);
    const storageRef = ref(storage, `images/${uniqueFileName}`);
    // Caché del navegador de 1 año (PLAN_OPTIMIZACION_FIREBASE.md §5.4): el nombre es único (lleva la hora), así que una
    // foto nueva nunca reutiliza la URL de otra y el navegador no vuelve a descargar la misma foto en cada visita.
    await uploadBytes(storageRef, file, { cacheControl: 'public,max-age=31536000,immutable' });
    const imageUrl = await getDownloadURL(storageRef);
    return [1, imageUrl, uniqueFileName];
  } catch (error) {
    console.error('Error al cargar la imagen:', error);
    return [0, null, null];
  }
};

export { uploadImage };

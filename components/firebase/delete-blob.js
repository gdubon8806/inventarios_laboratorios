import { ref, deleteObject } from 'firebase/storage';
import { storage } from '../../firebaseConfig';
import { rutaMiniaturaDe } from '../../lib/imagen/miniatura';

// Borra la miniatura de una foto `images/<nombre>` si existe (las fotos viejas no tienen). Nunca falla.
export async function borrarMiniaturaDe(imagePath) {
  const mini = rutaMiniaturaDe(imagePath);
  if (!mini) return;
  try {
    await deleteObject(ref(storage, mini));
  } catch (error) {
    if (error?.code !== 'storage/object-not-found') console.warn('No se pudo borrar la miniatura:', error);
  }
}

// Función para eliminar una imagen de Firebase Storage (y su miniatura, si tiene)
export default async function deleteImage(imagePath) {
  try {
    const imageRef = ref(storage, imagePath);
    await deleteObject(imageRef);
    await borrarMiniaturaDe(imagePath);
    return true; // Devuelve true si la eliminación se realizó con éxito
  } catch (error) {
    return false; // Devuelve false si hubo un error al eliminar
  }
}

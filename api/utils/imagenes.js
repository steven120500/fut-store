// utils/imagenes.js
// Las fotos de referencia de apartados antes se guardaban como base64 dentro del documento
// (varios MB cada una). Cargar el tablero con esas fotos reventaba la memoria del servidor en Render.
// Ahora se suben a Cloudinary y en la BD solo queda la URL.
import cloudinary from '../config/cloudinary.js';

// JPG (no WebP) para que el PDF de pedidos especiales (jsPDF) las pueda incrustar sin problema.
const OPCIONES_APARTADO = {
  folder: 'apartados',
  resource_type: 'image',
  transformation: [{ width: 1200, height: 1200, crop: 'limit', quality: 'auto:good' }],
  format: 'jpg',
};

export const esBase64 = (v) => typeof v === 'string' && v.startsWith('data:');

/**
 * Sube a Cloudinary cada imagen base64 distinta (una sola vez aunque se repita) y devuelve
 * una función que traduce el valor original a su URL. Lo que no es base64 se devuelve tal cual.
 */
export async function subirImagenes(valores, opciones = OPCIONES_APARTADO) {
  const unicos = [...new Set(valores.filter(esBase64))];
  const urls = new Map();
  for (const dataUrl of unicos) {
    const r = await cloudinary.uploader.upload(dataUrl, opciones);
    urls.set(dataUrl, r.secure_url);
  }
  return (v) => (esBase64(v) ? urls.get(v) ?? null : v ?? null);
}

/** Reemplaza las fotos base64 de un apartado (portada + cada producto) por URLs de Cloudinary. */
export async function fotosApartadoACloudinary({ imagen, imagen2, productos = [] }) {
  const traducir = await subirImagenes([
    imagen, imagen2,
    ...productos.flatMap((p) => [p?.imagen1, p?.imagen2]),
  ]);
  return {
    imagen: traducir(imagen),
    imagen2: traducir(imagen2),
    productos: productos.map((p) => (p && typeof p === 'object'
      ? { ...p, imagen1: traducir(p.imagen1), imagen2: traducir(p.imagen2) }
      : p)),
  };
}

/** public_id de una URL de Cloudinary de la carpeta "apartados" (las de productos no se tocan). */
function publicIdApartado(url) {
  if (typeof url !== 'string' || !url.includes('res.cloudinary.com')) return null;
  const m = url.match(/\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(apartados\/[^.]+)\.[a-z0-9]+$/i);
  return m ? m[1] : null;
}

/** Borra de Cloudinary las fotos propias de un apartado eliminado (no bloquea; solo avisa si falla). */
export function borrarFotosApartado({ imagen, imagen2, productos = [] }) {
  const ids = new Set(
    [imagen, imagen2, ...productos.flatMap((p) => [p?.imagen1, p?.imagen2])].map(publicIdApartado).filter(Boolean)
  );
  for (const id of ids) {
    cloudinary.uploader.destroy(id).catch((e) => console.warn('No se pudo borrar foto de apartado en Cloudinary:', id, e.message));
  }
}

// Pasa a Cloudinary las fotos base64 que quedaron guardadas dentro de los apartados
// y quita las que se copiaron por error a las ventas (las ventas no las usan).
// Ese base64 (varios MB por foto) era lo que hacía que el servidor se quedara sin memoria en Render.
//
//   node scripts/migrar-fotos-cloudinary.js            → solo cuenta qué cambiaría
//   node scripts/migrar-fotos-cloudinary.js --aplicar  → sube, actualiza y guarda un respaldo en backups-fotos/
//
// Se procesa un documento a la vez para no cargar todo en memoria. Se puede correr varias veces:
// lo que ya es URL no se toca.
import 'dotenv/config'; // primero: config/cloudinary.js lee las variables al importarse

import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import Apartado from '../models/Apartado.js';
import Sale from '../models/Sale.js';
import { fotosApartadoACloudinary, esBase64 } from '../utils/imagenes.js';

const aplicar = process.argv.includes('--aplicar');
const B64 = /^data:/;
const dirRespaldo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'backups-fotos');
const respaldar = (tipo, doc) => {
  fs.mkdirSync(dirRespaldo, { recursive: true });
  fs.writeFileSync(path.join(dirRespaldo, `${tipo}-${doc._id}.json`), JSON.stringify(doc));
};
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

await mongoose.connect(process.env.MONGO_URI);

// ---------- Apartados: subir a Cloudinary ----------
const idsApartados = await Apartado.find(
  { $or: [{ imagen: B64 }, { imagen2: B64 }, { 'productos.imagen1': B64 }, { 'productos.imagen2': B64 }] },
  { _id: 1 }
).lean();
console.log(`Apartados con fotos base64: ${idsApartados.length}`);

let okA = 0, fallosA = 0, bytesA = 0;
for (const { _id } of idsApartados) {
  // Cada apartado va en su propio try: un corte de red no detiene la migración (se reintenta al volver a correrla)
  try {
    const ap = await Apartado.findById(_id, { imagen: 1, imagen2: 1, productos: 1, cliente: 1 }).lean();
    if (!ap) continue;
    const peso = [ap.imagen, ap.imagen2, ...(ap.productos || []).flatMap((p) => [p?.imagen1, p?.imagen2])]
      .filter(esBase64).reduce((s, v) => s + v.length, 0);
    bytesA += peso;
    console.log(`  · ${ap.cliente} (${_id}) — ${mb(peso)}`);
    if (!aplicar) continue;
    respaldar('apartado', ap);
    const fotos = await fotosApartadoACloudinary(ap);
    await Apartado.updateOne({ _id }, { $set: fotos });
    okA++;
  } catch (e) {
    fallosA++;
    console.error(`    ✗ No se pudo migrar: ${e?.message || e}`);
  }
}

// ---------- Ventas: quitar las fotos base64 (no se usan) ----------
const idsVentas = await Sale.find(
  { $or: [{ 'productos.imagen1': B64 }, { 'productos.imagen2': B64 }] },
  { _id: 1 }
).lean();
console.log(`Ventas con fotos base64 copiadas: ${idsVentas.length}`);

let okV = 0, fallosV = 0;
for (const { _id } of idsVentas) {
  if (!aplicar) continue;
  try {
    const venta = await Sale.findById(_id, { productos: 1 }).lean();
    if (!venta) continue;
    respaldar('venta', venta);
    const productos = (venta.productos || []).map((p) => {
      if (!p || typeof p !== 'object') return p;
      const q = { ...p };
      if (esBase64(q.imagen1)) delete q.imagen1;
      if (esBase64(q.imagen2)) delete q.imagen2;
      return q;
    });
    await Sale.updateOne({ _id }, { $set: { productos } });
    okV++;
  } catch (e) {
    fallosV++;
    console.error(`    ✗ No se pudo limpiar la venta ${_id}: ${e?.message || e}`);
  }
}

console.log(`Peso base64 en apartados: ${mb(bytesA)}`);
if (aplicar) {
  console.log(`✅ Apartados migrados: ${okA}${fallosA ? ` (fallaron ${fallosA}; vuelve a correrlo)` : ''}. Ventas limpiadas: ${okV}${fallosV ? ` (fallaron ${fallosV}; vuelve a correrlo)` : ''}.`);
  console.log(`   Respaldo de lo original en ${dirRespaldo}`);
} else {
  console.log('ℹ️ Nada se cambió. Corre con --aplicar para guardar.');
}
await mongoose.disconnect();

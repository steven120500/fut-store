import express from 'express';
import Product from '../models/Product.js';
import History from '../models/History.js';
import cloudinary from '../config/cloudinary.js';
import multer from 'multer';
import { escapeRegex } from '../utils/security.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();

/* ================= Multer ================= */
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 12 }, // 10MB por imagen, máx 12
  fileFilter: (_req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

/* ================= Helpers ================= */
const ADULT_SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
const KID_SIZES = ['16', '18', '20', '22', '24', '26', '28'];
const BALL_SIZES = ['3', '4', '5'];

// 👟 TALLAS DE TACOS (Acepta tanto formato con coma como con punto para evitar pérdidas)
const TACO_SIZES = [
  '1 US (32)', '1,5 US (33)', '2 US (33,5)', '2,5 US (34)', '3 US (35)', '3,5 US (35,5)', '4 US (36)', '4,5 US (36,5)', '5 US (37,5)', '5,5 US (38)', '6 US (38,5)', '6,5 US (39)',
  '1.5 US (33)', '2 US (33.5)', '2.5 US (34)', '3.5 US (35.5)', '4.5 US (36.5)', '5 US (37.5)', '5.5 US (38)', '6 US (38.5)', '6.5 US (39)',
  '7 US (40)', '7,5 US (40,5)', '7.5 US (40.5)', 
  '8 US (41)', '8,5 US (42)', '8.5 US (42)', 
  '9 US (42,5)', '9.5 US (42.5)', 
  '9,5 US (43)', '9.5 US (43)', 
  '10 US (44)', '10,5 US (44,5)', '10.5 US (44.5)', 
  '11 US (45)', '11,5 US (45,5)', '11.5 US (45.5)', 
  '12 US (46)', '12,5 US (46,5)', '13 US (47)'
];

const ALL_SIZES = new Set([...ADULT_SIZES, ...KID_SIZES, ...BALL_SIZES, ...TACO_SIZES]);

function whoDidIt(req) {
  return (
    req.user?.name ||
    req.user?.email ||
    'Sistema'
  );
}

function diffInv(label, prev = {}, next = {}) {
  const sizes = new Set([
    ...(Object.keys(prev || {})),
    ...(Object.keys(next || {})),
  ]);
  const out = [];
  for (const s of sizes) {
    const a = Number(prev?.[s] ?? 0);
    const b = Number(next?.[s] ?? 0);
    if (a !== b) out.push(`${label}[${s}]: ${a} -> ${b}`);
  }
  return out;
}

function diffProduct(prev, next) {
  const ch = [];
  if (prev.name !== next.name) ch.push(`nombre: "${prev.name}" -> "${next.name}"`);
  if (prev.price !== next.price) ch.push(`precio: ${prev.price} -> ${next.price}`);
  if (prev.discountPrice !== next.discountPrice) ch.push(`precio oferta: ${prev.discountPrice} -> ${next.discountPrice}`);
  if (prev.type !== next.type) ch.push(`tipo: "${prev.type}" -> "${next.type}"`);
  if (prev.isNew !== next.isNew) ch.push(`nuevo: ${prev.isNew} -> ${next.isNew}`);
  if (prev.isMundial !== next.isMundial) ch.push(`mundial: ${prev.isMundial} -> ${next.isMundial}`);
  // 👇 NUEVO: Registramos si cambiaron de caja / ubicación en el historial
  if (prev.ubicacion !== next.ubicacion) ch.push(`ubicación: "${prev.ubicacion || 'N/A'}" -> "${next.ubicacion || 'N/A'}"`);
  ch.push(...diffInv('stock', prev.stock, next.stock));
  ch.push(...diffInv('bodega', prev.bodega, next.bodega));
  return ch;
}

// Al subir, Cloudinary guarda una versión liviana (máx. 1400px, WebP, calidad automática)
// en vez del archivo original pesado (había PNG de ~2 MB): menos almacenamiento y menos ancho de banda.
const UPLOAD_OPTIONS = {
  folder: 'products',
  resource_type: 'image',
  transformation: [{ width: 1400, height: 1400, crop: 'limit', quality: 'auto:good', fetch_format: 'webp' }],
};

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      UPLOAD_OPTIONS,
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(buffer);
  });
}

function sanitizeInv(obj) {
  const clean = {};
  for (const [size, qty] of Object.entries(obj || {})) {
    if (!ALL_SIZES.has(String(size))) continue;
    const n = Math.max(0, Math.trunc(Number(qty) || 0));
    clean[size] = n;
  }
  return clean;
}

/* ================= Rutas ================= */

/** Health check */
router.get('/health', async (_req, res) => {
  try {
    const count = await Product.countDocuments();
    res.json({ ok: true, count });
  } catch {
    res.status(500).json({ ok: false });
  }
});

/** Catálogo completo para POS */
router.get('/all-pos', requireAuth, async (req, res) => {
  try {
    // 👇 NUEVO: Agregamos 'ubicacion' para que la página la reciba al hacer ventas rápidas
    const projection = 'name price discountPrice type imageSrc images stock bodega createdAt isNew isMundial lockedBy ubicacion';
    // 🏆 Ordenado por _id descendente (lo más nuevo siempre arriba)
    const items = await Product.find({}).select(projection).sort({ _id: -1 }).lean();
    
    res.json({
      items: items || [],
      total: items.length
    });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener el catálogo completo' });
  }
});

/** Listado paginado estándar */
router.get('/', async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page || '1', 10), 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit || '20', 10), 1), 100);
    const q = String(req.query.q || '').trim().slice(0, 80);
    const type = String(req.query.type || '').trim();
    const mode = String(req.query.mode || '').trim();

    const find = {};
    const and = [];
    if (q) find.name = { $regex: escapeRegex(q), $options: 'i' };

    // Tallas: ?sizes=M|L|7,5 US (40,5) → productos con stock > 0 en al menos una
    // (sin importar mayúsculas ni coma/punto, igual que utils/stock.js)
    const normTalla = (t) => String(t).replace(/,/g, '.').replace(/\s+/g, ' ').trim().toLowerCase();
    const sizes = String(req.query.sizes || '')
      .split('|')
      .map(normTalla)
      .filter((t) => t && t.length <= 30)
      .slice(0, 15);
    if (sizes.length) {
      and.push({
        $expr: {
          $gt: [{
            $size: {
              $filter: {
                input: { $objectToArray: { $ifNull: ['$stock', {}] } },
                as: 's',
                cond: {
                  $and: [
                    { $in: [{ $toLower: { $trim: { input: { $replaceAll: { input: '$$s.k', find: ',', replacement: '.' } } } } }, sizes] },
                    { $gt: [{ $convert: { input: '$$s.v', to: 'double', onError: 0, onNull: 0 } }, 0] },
                  ],
                },
              },
            },
          }, 0],
        },
      });
    }
    if (req.query.mundial === '1') find.isMundial = true;

    if (type === 'Ofertas') {
      find.discountPrice = { $ne: null,$gt: 0 };
    } else if (mode === 'disponibles') {
      find.$and = [
        { $or: [{ discountPrice: { $exists: false } }, { discountPrice: null }, { discountPrice: 0 }] },         {$expr: { $gt: [{$sum: { $map: { input: {$objectToArray: '$stock' }, as: 's', in: '$$s.v' } } }, 0] } },
      ];
    } else if (type) {
      find.type = type;
    }
    if (and.length) find.$and = [...(find.$and || []), ...and];

    // 👇 NUEVO: Agregamos 'ubicacion' en la vista estándar del catálogo
    // Público: solo lo necesario. Personal con sesión: también bodega, ubicación y bloqueo.
    const projection = req.user
      ? 'name price discountPrice type imageSrc images stock bodega createdAt isNew isMundial lockedBy ubicacion'
      : 'name price discountPrice type imageSrc images stock createdAt isNew isMundial';

    // 🏆 Ordenado por _id descendente
    const [items, total] = await Promise.all([
      Product.find(find).select(projection).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Product.countDocuments(find),
    ]);

    res.set('Vary', 'Authorization');
    res.set('Cache-Control', req.user ? 'private, no-store' : 'public, max-age=20');
    res.json({
      items: items || [],
      total: total || 0,
      page,
      pages: limit > 0 ? Math.ceil(total / limit) : 0,
      limit,
    });
  } catch (err) {
    console.error('Error listando productos:', err);
    res.status(500).json({ error: 'Error al obtener los productos' });
  }
});

/* ==================== RUTAS DE BLOQUEO (CANDADO) ================== */

router.post('/:id/lock', requireAuth, async (req, res) => {
  try {
      const product = await Product.findById(req.params.id);
      if (!product) return res.status(404).json({ error: "Producto no encontrado" });

      const user = whoDidIt(req);
      const now = new Date();

      if (product.lockedBy && product.lockedBy !== user) {
          const lockAge = now - product.lockedAt;
          if (lockAge < 600000) { 
              return res.status(409).json({ error: "Bloqueado", lockedBy: product.lockedBy });
          }
      }

      product.lockedBy = user;
      product.lockedAt = now;
      await product.save();

      res.json({ success: true, lockedBy: user });
  } catch (err) {
      res.status(500).json({ error: "Error al bloquear producto" });
  }
});

router.post('/:id/unlock', requireAuth, async (req, res) => {
  try {
      const product = await Product.findById(req.params.id);
      const user = whoDidIt(req);

      if (product && product.lockedBy === user) {
          product.lockedBy = null;
          product.lockedAt = null;
          await product.save();
      }
      res.json({ success: true });
  } catch (err) {
      res.status(500).json({ error: "Error al desbloquear producto" });
  }
});

/** Obtener producto por ID */
router.get('/:id', async (req, res) => {
  try {
    const query = Product.findById(req.params.id);
    if (!req.user) query.select('-bodega -lockedBy -lockedAt -ubicacion'); // datos internos solo para personal
    const product = await query;
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(product);
  } catch (err) {
    if (err?.name === 'CastError') return res.status(404).json({ error: 'Producto no encontrado' });
    res.status(500).json({ error: 'Error al obtener el producto' });
  }
});

/** Crear producto */
router.post('/', requireRole('add'), upload.any(), async (req, res) => {
  try {
    const files = (req.files || []).filter(
      (f) => f.fieldname === 'images' || f.fieldname === 'image'
    );
    
    const uploaded = await Promise.all(
      files.map((f) => uploadToCloudinary(f.buffer))
    );
    const images = uploaded.map((u) => ({
      public_id: u.public_id,
      url: u.secure_url,
    }));
    const imageSrc = images[0]?.url || '';

    let stock = {};
    try {
      if (typeof req.body.stock === 'string') stock = JSON.parse(req.body.stock);
      else if (typeof req.body.sizes === 'string') stock = JSON.parse(req.body.sizes);
      else if (typeof req.body.stock === 'object') stock = req.body.stock;
    } catch { stock = {}; }
    const cleanStock = sanitizeInv(stock);

    let bodega = {};
    try {
      if (typeof req.body.bodega === 'string') bodega = JSON.parse(req.body.bodega);
      else if (typeof req.body.bodega === 'object') bodega = req.body.bodega;
    } catch { bodega = {}; }
    const cleanBodega = sanitizeInv(bodega);

    const isNew = req.body.isNew === 'true' || req.body.isNew === true || req.body.isNew === 'on';
    const isMundial = req.body.isMundial === 'true' || req.body.isMundial === true || req.body.isMundial === 'on';

    const product = await Product.create({
      name: String(req.body.name || '').trim(),
      price: Number(req.body.price),
      discountPrice: req.body.discountPrice ? Number(req.body.discountPrice) : null,
      type: String(req.body.type || '').trim(),
      stock: cleanStock,
      bodega: cleanBodega,
      imageSrc,
      images,
      isNew,
      isMundial,
      ubicacion: req.body.ubicacion ? String(req.body.ubicacion).trim().slice(0, 100) : '' // 👇 NUEVO: Guardar ubicación al crear
    });

    await History.create({
      user: whoDidIt(req),
      action: 'creó producto',
      item: `${product.name} (${product.type})`,
      date: new Date(),
      details: `img principal: ${imageSrc} | Caja: ${product.ubicacion || 'Sin asignar'}`,
    });

    res.status(201).json(product);
  } catch (err) {
    console.error('Error creando producto:', err);
    if (err?.name === 'ValidationError') return res.status(400).json({ error: 'Datos del producto inválidos (revisa nombre, precio, tipo y tallas)' });
    res.status(500).json({ error: 'Error al crear producto' });
  }
});

/** Actualizar producto */
router.put('/:id', requireRole('edit'), async (req, res) => {
  try {
    const prev = await Product.findById(req.params.id).lean();
    if (!prev) return res.status(404).json({ error: 'Producto no encontrado' });

    const user = whoDidIt(req);
    if (prev.lockedBy && prev.lockedBy !== user) {
      const lockAge = new Date() - prev.lockedAt;
      if (lockAge < 600000) {
        return res.status(409).json({ error: "Producto bloqueado por otro usuario", lockedBy: prev.lockedBy });
      }
    }

    let incomingStock = req.body.stock;
    if (typeof incomingStock === 'string') { try { incomingStock = JSON.parse(incomingStock); } catch {} }
    let nextStock = prev.stock;
    if (incomingStock && typeof incomingStock === 'object') nextStock = sanitizeInv(incomingStock);

    let incomingBodega = req.body.bodega;
    if (typeof incomingBodega === 'string') { try { incomingBodega = JSON.parse(incomingBodega); } catch {} }
    let nextBodega = prev.bodega || {};
    if (incomingBodega && typeof incomingBodega === 'object') nextBodega = sanitizeInv(incomingBodega);

    const update = {
      name: typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 150) : prev.name,
      type: typeof req.body.type === 'string' && req.body.type.trim() ? req.body.type.trim().slice(0, 40) : prev.type,
      price: Number(req.body.price) || prev.price,
      discountPrice: (req.body.discountPrice !== undefined && req.body.discountPrice !== '') ? Number(req.body.discountPrice) : prev.discountPrice,
      stock: nextStock,
      bodega: nextBodega,
      lockedBy: null,
      lockedAt: null
    };

    if (req.body.isNew !== undefined) {
      update.isNew = req.body.isNew === 'true' || req.body.isNew === true || req.body.isNew === 'on';
    }

    if (req.body.isMundial !== undefined) {
      update.isMundial = req.body.isMundial === 'true' || req.body.isMundial === true || req.body.isMundial === 'on';
    }

    // 👇 NUEVO: Detectar y guardar si cambian la ubicación en la edición
    if (req.body.ubicacion !== undefined) {
      update.ubicacion = String(req.body.ubicacion).trim().slice(0, 100);
    }

    if (req.body.imageSrc !== undefined) update.imageSrc = req.body.imageSrc || '';
    if (req.body.imageSrc2 !== undefined) update.imageSrc2 = req.body.imageSrc2 || '';
    if (req.body.imageAlt !== undefined) update.imageAlt = req.body.imageAlt || '';

    let incomingImages = req.body.images;
    if (typeof incomingImages === 'string') { try { incomingImages = JSON.parse(incomingImages); } catch {} }

    if (Array.isArray(incomingImages)) {
      const prevList = prev.images || [];
      const normalized = [];
      for (const raw of incomingImages.slice(0, 5)) {
        if (!raw) continue;
        if (typeof raw === 'string' && raw.startsWith('data:')) {
          const up = await cloudinary.uploader.upload(raw, UPLOAD_OPTIONS);
          normalized.push({ public_id: up.public_id, url: up.secure_url });
        } else if (typeof raw === 'string') {
          const found = prevList.find((i) => i.url === raw);
          normalized.push(found ? { public_id: found.public_id, url: found.url } : { public_id: null, url: raw });
        } else if (raw && typeof raw === 'object' && raw.url) {
          normalized.push({ public_id: raw.public_id || null, url: raw.url });
        }
      }
      update.images = normalized;
      update.imageSrc = normalized[0]?.url || '';
      update.imageSrc2 = normalized[1]?.url || '';
    }

    const updated = await Product.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true });

    // Borrar de Cloudinary las fotos que se reemplazaron o quitaron (antes quedaban huérfanas ocupando espacio)
    if (Array.isArray(update.images)) {
      const kept = new Set(update.images.map((i) => i.public_id).filter(Boolean));
      const removed = (prev.images || []).map((i) => i.public_id).filter((id) => id && !kept.has(id));
      for (const id of removed) {
        cloudinary.uploader.destroy(id).catch((e) => console.warn('No se pudo borrar imagen vieja de Cloudinary:', id, e.message));
      }
    }
    
    const changes = diffProduct(prev, updated.toObject());
    if (changes.length) {
      await History.create({
        user: whoDidIt(req),
        action: 'actualizó producto',
        item: `${updated.name} (${updated.type})`,
        date: new Date(),
        details: changes.join(' | '),
      });
    }
    res.json(updated);
  } catch (err) {
    console.error('Error actualizando producto:', err);
    if (err?.name === 'ValidationError') return res.status(400).json({ error: 'Datos del producto inválidos' });
    if (err?.name === 'CastError') return res.status(404).json({ error: 'Producto no encontrado' });
    res.status(500).json({ error: 'Error al actualizar producto' });
  }
});

/** Eliminar producto */
router.delete('/:id', requireRole('delete'), async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });

    for (const img of product.images || []) {
      if (img.public_id) { try { await cloudinary.uploader.destroy(img.public_id); } catch {} }
    }
    await product.deleteOne();

    await History.create({
      user: whoDidIt(req),
      action: 'eliminó producto',
      item: `${product.name} (${product.type})`,
      date: new Date(),
      details: `imagenes borradas: ${product.images?.length || 0}`,
    });
    res.json({ message: 'Producto eliminado' });
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar producto' });
  }
});

export default router;
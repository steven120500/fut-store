import express from 'express';
import { crearApartado, entregarApartado, cambiarEstadoApartado, eliminarApartado } from '../controllers/apartadoController.js';
import Apartado from '../models/Apartado.js';
import { requireAuth } from '../middleware/auth.js';
import { rangoMes } from '../utils/mes.js';

const RESTOCK_CLIENTE = 'FUTSTORE RE-STOCK'; // encargos internos del tablero de Re-Stock: no son ventas

const router = express.Router();
router.use(requireAuth); // todo el tablero de apartados es solo para personal

// 1. OBTENER TODOS LOS APARTADOS (que no estén entregados)
//    Las fotos ya son URLs de Cloudinary. Si queda alguna base64 vieja (sin migrar), la base de datos
//    la cambia por null antes de mandarla: nunca entra a la memoria del servidor.
const sinBase64 = (campo) => ({
  $cond: [
    { $and: [{ $eq: [{ $type: campo }, 'string'] }, { $eq: [{ $substrCP: [campo, 0, 5] }, 'data:'] }] },
    null,
    campo,
  ],
});

router.get('/', async (req, res) => {
  try {
    const apartados = await Apartado.aggregate([
      { $match: { estado: { $ne: 'ENTREGADO' } } },
      {
        $set: {
          imagen: sinBase64('$imagen'),
          imagen2: sinBase64('$imagen2'),
          productos: {
            $map: {
              input: { $ifNull: ['$productos', []] },
              as: 'p',
              in: {
                $cond: [
                  { $eq: [{ $type: '$$p' }, 'object'] },
                  { $mergeObjects: ['$$p', { imagen1: sinBase64('$$p.imagen1'), imagen2: sinBase64('$$p.imagen2') }] },
                  '$$p',
                ],
              },
            },
          },
        },
      },
    ]);
    res.json(apartados);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener los apartados' });
  }
});

// 1a. APARTADOS ACTIVOS PARA EL BALANCE: solo abono y fechas, sin las fotos base64
//     (la lista completa con fotos pesa varios MB y el Balance se quedaba cargando).
router.get('/balance', async (req, res) => {
  try {
    const apartados = await Apartado.find(
      { estado: { $ne: 'ENTREGADO' } },
      { abono: 1, fecha: 1, fechaCreacion: 1, createdAt: 1, estado: 1 }
    ).lean();
    res.json(apartados);
  } catch (error) {
    console.error('Error al obtener apartados para el balance:', error);
    res.status(500).json({ error: 'Error al obtener los apartados' });
  }
});

// 1b. APARTADOS QUE CUENTAN PARA LA COMISIÓN DEL MES (?mes=YYYY-MM, por defecto el mes actual)
//     La comisión se gana al APARTAR (de stock o por encargo), no al entregar: cada apartado cuenta
//     en el mes calendario (hora de Costa Rica) en que se creó. Se excluyen los encargos internos de Re-Stock.
//     No trae las fotos base64: solo lo que el panel necesita.
router.get('/comision', async (req, res) => {
  try {
    const { inicio, fin } = rangoMes(req.query.mes);
    const apartados = await Apartado.find(
      { fechaCreacion: { $gte: inicio, $lt: fin }, cliente: { $ne: RESTOCK_CLIENTE } },
      {
        vendedor: 1, cliente: 1, cedula: 1, telefono: 1, estado: 1, fechaCreacion: 1, abono: 1,
        'productos.tipoPedido': 1, 'productos.talla': 1, 'productos.cantidad': 1, 'productos.version': 1,
        'productos.descripcionManual': 1, 'productos.busqueda': 1, 'productos.productoObj.name': 1, 'productos.productoObj.type': 1,
      }
    ).lean();

    res.json(apartados);
  } catch (error) {
    console.error('Error al obtener apartados para comisión:', error);
    res.status(500).json({ error: 'Error al calcular la comisión de apartados' });
  }
});

// 2. CREAR UN NUEVO APARTADO Y REGISTRAR ABONO
router.post('/', crearApartado);

// 3. ENTREGAR APARTADO, COBRAR FALTANTE Y SUMAR A VENTAS
router.post('/:id/entregar', entregarApartado);

// 4. CAMBIAR EL ESTADO (PENDIENTE, EN_CAMINO, PARA_ENTREGAR)
router.put('/:id/estado', cambiarEstadoApartado);

// 5. ELIMINAR: devuelve el stock y borra SOLO el abono de este apartado
router.delete('/:id', eliminarApartado);

export default router;

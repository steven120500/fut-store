import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  FaArrowLeft, FaTrophy, FaCashRegister, FaTshirt, FaUserTie, FaTruck,
  FaMoneyBillWave, FaPlus, FaRedo, FaExclamationTriangle, FaStar 
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import Footer from '../components/Footer';
import QuickSaleModal from '../components/QuickSaleModal';
// 🔥 IMPORTAMOS EL NUEVO COMPONENTE QUE CREAREMOS AHORA
import TopProductsBoard from '../components/TopProductsBoard';
import SalesPanelSkeleton, { Shimmer } from '../components/SalesPanelSkeleton';
import { NOMBRES_VENDEDORES, normalizarVendedor, mismoVendedor, vendedorDeUsuario } from '../utils/vendedores';

const API_BASE = "https://fut-store.onrender.com";

const VENDEDORES = NOMBRES_VENDEDORES;

// Mes actual en hora de Costa Rica (UTC-6) como "YYYY-MM"
const mesActualCR = () => {
  const d = new Date(Date.now() - 6 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

// Los últimos 12 meses para el selector, del más reciente al más viejo
const ultimosMeses = () => {
  const [y, m] = mesActualCR().split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 15));
    const valor = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const nombre = d.toLocaleDateString('es-CR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return { valor, nombre: i === 0 ? `Este mes (${nombre})` : nombre.charAt(0).toUpperCase() + nombre.slice(1) };
  });
};

export default function SalesPage({ user, onLogout }) {
  const navigate = useNavigate();
  // 🔥 ESTADO PARA LAS PESTAÑAS
  const [activeTab, setActiveTab] = useState('empleados');

  const [ranking, setRanking] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogo, setCatalogo] = useState([]);
  const [mes, setMes] = useState(mesActualCR); // "YYYY-MM": el panel muestra solo ese mes calendario
  const [todasLasVentas, setTodasLasVentas] = useState([]);
  const [apartadosComision, setApartadosComision] = useState([]); // apartados creados en el mes (ganan comisión al apartar)
  // Abonos de los apartados del mes que aún no se entregan (los entregados ya están en las ventas)
  const apartadosActivos = apartadosComision.filter(ap => ap.estado !== 'ENTREGADO');

  // Estados modales
  const [showQuickSaleModal, setShowQuickSaleModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [showComisionModal, setShowComisionModal] = useState(false);
  const [vendedorComision, setVendedorComision] = useState(null);
  const [loadingCedula, setLoadingCedula] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [submittingComision, setSubmittingComision] = useState(false);
  const [comisionPorChema, setComisionPorChema] = useState(600);
  const [comisionPorTacos, setComisionPorTacos] = useState(3000);

  const displayName = user?.firstName || user?.username || user?.email || 'Steven Corrales';

  // Vendedor por defecto = el usuario logueado (con su nombre oficial: Bulo → Justin Lobo, Alonso → Bety...)
  const getInitialVendedor = () => vendedorDeUsuario(user);

  // Si el usuario logueado no está en la lista, se agrega para que siempre pueda elegirse
  const vendedorUsuario = getInitialVendedor();
  const listaVendedores = VENDEDORES.includes(vendedorUsuario) ? VENDEDORES : [...VENDEDORES, vendedorUsuario];

  const abrirVentaRapida = () => {
    setQuickForm(prev => ({ ...prev, vendedorAsignado: getInitialVendedor() }));
    setShowQuickSaleModal(true);
  };

  const [quickForm, setQuickForm] = useState({
    cedula: "",
    nombre: "",
    numero: "",
    costoEnvio: 0,
    vendedorAsignado: getInitialVendedor(),
    requiereEnvio: false,
    direccionEnvio: "",
    productos: [
      { tipoVenta: 'stock', productoId: null, nombre: "", talla: 'L', cantidad: 1, precioTotal: 15000, stockDisponible: null, imageSrc: "", type: "", ubicacion: "" }
    ]
  });

  const subTotalPrendasCalc = quickForm.productos.reduce((acc, curr) => acc + (Number(curr.precioTotal) || 0), 0);
  const totalCantidadPrendas = quickForm.productos.reduce((acc, curr) => acc + (Number(curr.cantidad) || 0), 0);
  const costoEnvioCalc = quickForm.requiereEnvio ? (Number(quickForm.costoEnvio) || 0) : 0;
  const granTotalConEnvio = subTotalPrendasCalc + costoEnvioCalc;
  const isSuperUser = user?.isSuperUser || user?.roles?.includes("edit");

  useEffect(() => {
    fetchCatalogoProductos();
  }, []);

  // El panel cuenta por mes calendario: al cambiar de mes se recalcula todo
  useEffect(() => {
    cargarPanel({ mostrarCargando: true });
  }, [mes]);

  // Trae ranking, ventas y apartados del mes EN PARALELO y los aplica todos a la vez:
  // así nunca se ven números a medias (p. ej. solo los apartados mientras llegan las ventas).
  const cargaActual = useRef(0);
  const cargarPanel = async ({ mostrarCargando = false } = {}) => {
    const id = ++cargaActual.current; // si cambian de mes a media carga, gana la última
    if (mostrarCargando) setLoading(true);
    const pedir = async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    };
    const [rank, ventas, apartados] = await Promise.allSettled([
      pedir(`${API_BASE}/api/sales/ranking?mes=${mes}`),
      pedir(`${API_BASE}/api/sales?mes=${mes}`),
      pedir(`${API_BASE}/api/apartados/comision?mes=${mes}`),
    ]);
    if (id !== cargaActual.current) return;

    const fallos = [[rank, 'ranking'], [ventas, 'ventas'], [apartados, 'apartados']].filter(([r]) => r.status === 'rejected');
    fallos.forEach(([r, que]) => console.error(`Error al cargar ${que}:`, r.reason));
    if (fallos.length) {
      toast.error(`No se pudieron cargar ${fallos.map(([, que]) => que).join(', ')}: los números pueden salir incompletos. Recarga la página.`);
    }

    if (rank.status === 'fulfilled') setRanking(unirRanking(rank.value));
    if (ventas.status === 'fulfilled') setTodasLasVentas(ventas.value);
    if (apartados.status === 'fulfilled') setApartadosComision(apartados.value);
    setLoading(false);
  };

  const fetchCatalogoProductos = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/products/all-pos`);
      if (res.ok) {
        const data = await res.json();
        let listaProductos = Array.isArray(data) ? data : (data.items || data.products || []);
        listaProductos.sort((a, b) => {
          const fechaA = new Date(a.createdAt || 0);
          const fechaB = new Date(b.createdAt || 0);
          if (fechaB - fechaA !== 0) return fechaB - fechaA;
          return String(b._id || b.id || '').localeCompare(String(a._id || a.id || ''));
        });
        setCatalogo(listaProductos);
      }
    } catch (error) {
      console.error("No se pudo conectar con el catálogo:", error);
    }
  };

  useEffect(() => {
    const checkCedulaTSE = async () => {
      const cleanCedula = quickForm.cedula.replace(/\D/g, '');
      if (cleanCedula.length === 9) {
        setLoadingCedula(true);
        try {
          const res = await fetch(`https://api.hacienda.go.cr/fe/ae?identificacion=${cleanCedula}`);
          if (res.ok) {
            const data = await res.json();
            if (data && data.nombre) {
              setQuickForm(prev => ({ ...prev, nombre: data.nombre }));
              toast.success("Cliente encontrado en el registro");
            }
          }
        } catch (error) {
          console.error("No se pudo obtener el nombre:", error);
        } finally {
          setLoadingCedula(false);
        }
      }
    };
    checkCedulaTSE();
  }, [quickForm.cedula]);

  // Junta alias de un mismo vendedor y ordena por monto
  const unirRanking = (data) => {
    const mergedRanking = [];
    data.forEach(emp => {
      const nombreAsignado = normalizarVendedor(emp._id) || 'Sin vendedor';
      const existente = mergedRanking.find(e => e._id === nombreAsignado);
      if (existente) {
        ['totalVentas', 'totalPrendas', 'dineroGenerado', 'enviosGenerados', 'montoTotal', 'totalTacos', 'totalChemas']
          .forEach(c => { existente[c] = (existente[c] || 0) + (emp[c] || 0); });
      } else {
        mergedRanking.push({ ...emp, _id: nombreAsignado });
      }
    });
    mergedRanking.sort((a, b) => b.montoTotal - a.montoTotal);
    return mergedRanking;
  };

  const getPrendasVendedor = (nombreVendedor) => {
    let tacos = 0;
    let totalVendidas = 0;
    // Las ventas que vienen de un apartado entregado NO cuentan aquí: su comisión ya se sumó al apartarlo
    const ventasDelVendedor = todasLasVentas.filter(s => !s.apartadoId && mismoVendedor(s.vendedor, nombreVendedor));

    // Apartados (de stock o por encargo): cuentan desde el momento en que se apartan
    apartadosComision
      .filter(ap => mismoVendedor(ap.vendedor, nombreVendedor))
      .forEach(ap => (ap.productos || []).forEach(p => {
        const cant = Math.max(1, Number(p.cantidad) || 1);
        totalVendidas += cant;
        const nombre = (p.tipoPedido === 'stock' ? (p.productoObj?.name || p.busqueda) : p.descripcionManual) || '';
        const texto = `${p.productoObj?.type || ''} ${p.version || ''} ${nombre}`.toLowerCase();
        if (texto.includes('tacos') || (p.talla || '').toLowerCase().includes('us')) tacos += cant;
      }));

    ventasDelVendedor.forEach(sale => {
      totalVendidas += (Number(sale.cantidad) || 1);
      if (sale.productos && sale.productos.length > 0) {
        sale.productos.forEach(p => {
          const tipo = (p.type || '').toLowerCase();
          const nombre = (p.nombre || '').toLowerCase();
          const talla = (p.talla || '').toLowerCase();
          if (tipo.includes('tacos') || nombre.includes('tacos') || talla.includes('us')) {
            tacos += (Number(p.cantidad) || 1);
          }
        });
      } else {
        const nombreS = (sale.productoNombre || '').toLowerCase();
        const tallasS = (sale.tallaVendida || '').toLowerCase();
        if (nombreS.includes('tacos') || tallasS.includes('us')) {
          tacos += (Number(sale.cantidad) || 1);
        }
      }
    });

    return { totalTacos: tacos, totalChemas: totalVendidas - tacos, totalGenerales: totalVendidas };
  };

  // Vendedores que solo tienen apartados (aún sin ventas) también aparecen para sacar su comisión
  const rankingConApartados = [
    ...ranking,
    ...[...new Set(apartadosComision.map(ap => normalizarVendedor(ap.vendedor)).filter(Boolean))]
      .filter(nombre => !ranking.some(emp => mismoVendedor(emp._id, nombre)))
      .map(nombre => ({ _id: nombre, totalVentas: 0, totalPrendas: 0, dineroGenerado: 0, enviosGenerados: 0, montoTotal: 0, totalTacos: 0, totalChemas: 0 })),
  ];

  const confirmResetMonthlySales = async () => {
    setResetting(true);
    try {
      const res = await fetch(`${API_BASE}/api/sales/reset/all`, {
        method: 'DELETE',
        headers: { 'x-user': displayName }
      });
      if (res.ok) {
        toast.success("¡Ventas reseteadas con éxito para el nuevo mes!");
        setShowResetModal(false);
        cargarPanel();
      } else {
        throw new Error("No se pudo resetear");
      }
    } catch (error) {
      toast.error("Error al conectar con el servidor para el reseteo.");
    } finally {
      setResetting(false);
    }
  };

  const handleRegistrarComision = async () => {
    const nombreVendedor = vendedorComision?.nombre || 'Vendedor';
    const cantChemas = vendedorComision?.cantidadChemas || 0;
    const cantTacos = vendedorComision?.cantidadTacos || 0;
    const montoChemas = cantChemas * (Number(comisionPorChema) || 0);
    const montoTacos = cantTacos * (Number(comisionPorTacos) || 0);
    const montoTotalComision = montoChemas + montoTacos;
    
    if (montoTotalComision <= 0) {
      return toast.warning("El monto calculado de comisión debe ser mayor a 0.");
    }
    
    setSubmittingComision(true);
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const fechaSeguraMesActual = `${year}-${month}-15T12:00:00.000Z`;

      const res = await fetch(`${API_BASE}/api/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user': displayName },
        body: JSON.stringify({
          categoria: 'Salarios',
          descripcion: `Comisión de ${nombreVendedor} (${cantChemas} chemas x ₡${comisionPorChema} | ${cantTacos} tacos x ₡${comisionPorTacos})`,
          monto: montoTotalComision,
          fecha: fechaSeguraMesActual
        })
      });

      if (res.ok) {
        toast.success(`Comisión total de ₡${montoTotalComision.toLocaleString()} registrada para ${nombreVendedor}.`);
        setShowComisionModal(false);
        setVendedorComision(null);
      } else {
        throw new Error("No se pudo registrar la comisión");
      }
    } catch (error) {
      toast.error("Error al conectar con el servidor para registrar el gasto.");
    } finally {
      setSubmittingComision(false);
    }
  };

  const handleAddProducto = () => {
    setQuickForm(prev => ({
      ...prev,
      productos: [...prev.productos, { tipoVenta: 'stock', productoId: null, nombre: "", talla: 'L', cantidad: 1, precioTotal: 15000, stockDisponible: null, imageSrc: '', type: '', ubicacion: '' }]
    }));
  };

  const handleRemoveProducto = (index) => {
    if (quickForm.productos.length === 1) return toast.warning("Debe haber al menos una prenda en la venta.");
    setQuickForm(prev => ({
      ...prev,
      productos: prev.productos.filter((_, i) => i !== index)
    }));
  };

  const handleProductoChange = (index, field, value) => {
    const updated = [...quickForm.productos];
    updated[index][field] = value;
    
    if (field === 'tipoVenta') {
      updated[index].productoId = null;
      updated[index].nombre = "";
      updated[index].stockDisponible = null;
      updated[index].imageSrc = "";
      updated[index].type = "";
      updated[index].ubicacion = "";
    }
    
    if (field === 'nombre' && updated[index].productoId) {
      updated[index].productoId = null;
      updated[index].stockDisponible = null;
      updated[index].imageSrc = "";
      updated[index].type = "";
      updated[index].ubicacion = "";
    }
    
    if (field === 'talla' && updated[index].productoId) {
      const prodInCat = catalogo.find(p => (p.id || p._id) === updated[index].productoId);
      if (prodInCat && prodInCat.stock) {
        updated[index].stockDisponible = Number(prodInCat.stock[value]) || 0;
      }
    }
    setQuickForm(prev => ({ ...prev, productos: updated }));
  };

  const handleSelectFromCatalogo = (index, itemCat) => {
    const updated = [...quickForm.productos];
    const itemId = itemCat.id || itemCat._id;
    const precioFinal = itemCat.discountPrice ? itemCat.discountPrice : (itemCat.price || 15000);
    let tallasDisponibles = itemCat.stock ? Object.keys(itemCat.stock).filter(k => Number(itemCat.stock[k]) > 0) : [];
    let tallaAUsar = tallasDisponibles.length > 0 ? tallasDisponibles[0] : (updated[index].talla || 'L');
    
    const stockActualTalla = itemCat.stock ? (Number(itemCat.stock[tallaAUsar]) || 0) : null;
    
    updated[index] = {
      ...updated[index],
      productoId: itemId,
      nombre: itemCat.name,
      precioTotal: precioFinal * (Number(updated[index].cantidad) || 1),
      talla: tallaAUsar,
      stockDisponible: stockActualTalla,
      imageSrc: itemCat.imageSrc || (itemCat.images?.[0]?.url || ''),
      type: itemCat.type || 'Camiseta',
      ubicacion: itemCat.ubicacion || ''
    };
    
    setQuickForm(prev => ({ ...prev, productos: updated }));
  };

  const handleQuickSaleSubmit = async (e) => {
    e.preventDefault();
    if (!quickForm.cedula || !quickForm.nombre || !quickForm.numero) {
      return toast.warning("Por favor completa los datos del cliente.");
    }
    
    for (const p of quickForm.productos) {
      if (p.tipoVenta === 'stock' && p.productoId && p.stockDisponible !== null) {
        const cantVendida = Number(p.cantidad) || 1;
        if (cantVendida > p.stockDisponible) {
          return toast.error(`Stock insuficiente para "${p.nombre}" en talla ${p.talla}. Disponibles: ${p.stockDisponible} unds.`);
        }
      }
    }
    
    const hasEmptyChema = quickForm.productos.some(p => !p.nombre || p.nombre.trim() === '');
    if (hasEmptyChema) {
      return toast.warning("Por favor escribe el nombre/modelo de todas las prendas agregadas.");
    }
    
    setSubmitting(true);
    try {
      const resumenChemas = quickForm.productos
        .map(p => `${p.cantidad}x ${p.nombre} (${p.talla})${p.type ? ` [${p.type}]` : ''}`)
        .join(' + ');
        
      const salePayload = {
        cedula: quickForm.cedula,
        nombre: quickForm.nombre,
        numero: quickForm.numero,
        totalPago: subTotalPrendasCalc,
        costoEnvio: quickForm.requiereEnvio ? costoEnvioCalc : 0,
        direccionEnvio: quickForm.requiereEnvio ? quickForm.direccionEnvio : "",
        montoTotal: granTotalConEnvio,
        tallaVendida: quickForm.productos[0]?.talla || 'L',
        cantidad: totalCantidadPrendas,
        productoNombre: resumenChemas,
        productos: quickForm.productos,
        vendedor: quickForm.vendedorAsignado,
        fecha: new Date().toISOString()
      };
      
      const res = await fetch(`${API_BASE}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user': displayName },
        body: JSON.stringify(salePayload),
      });
      
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(`Venta registrada con éxito. ¡Inventario actualizado!`);
        const avisos = (data?.stockWarnings || []);
        if (avisos.length) {
          toast.warning(`Ojo: no se descontó stock de ${avisos.map((a) => `${a.nombre} (${a.talla})`).join(", ")}. Revisa ese inventario.`, { autoClose: 8000 });
        }

        setShowQuickSaleModal(false);
        setQuickForm({
          cedula: "",
          nombre: "",
          numero: "",
          costoEnvio: 0,
          vendedorAsignado: getInitialVendedor(),
          requiereEnvio: false,
          direccionEnvio: "",
          productos: [{ tipoVenta: 'stock', productoId: null, nombre: "", talla: 'L', cantidad: 1, precioTotal: 15000, stockDisponible: null, imageSrc: "", type: "", ubicacion: "" }]
        });
        cargarPanel();
        fetchCatalogoProductos();
      } else {
        throw new Error(data.error || "Error al registrar la venta rápida.");
      }
    } catch (error) {
      toast.error(error.message || "Error al registrar la venta rápida.");
    } finally {
      setSubmitting(false);
    }
  };

  let globalChemas = 0;
  let globalTacos = 0;
  ranking.forEach(emp => {
    const conteo = getPrendasVendedor(emp._id);
    globalChemas += conteo.totalChemas;
    globalTacos += conteo.totalTacos;
  });
  
  const totalAbonosGlobal = apartadosActivos.reduce((acc, curr) => acc + (Number(curr.abono) || 0), 0);
  const totalDineroIngresado = ranking.reduce((acc, curr) => acc + (curr.montoTotal || 0), 0) + totalAbonosGlobal;

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans">
      <div className="grow pt-40 pb-16 px-4 md:px-8 max-w-6xl mx-auto w-full">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 bg-[#111] p-4 rounded-2xl border border-gray-800">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 px-4 py-2 bg-black border border-gray-700 rounded-xl text-gray-300 hover:text-[#22D3EE] hover:border-[#22D3EE] transition font-bold text-xs uppercase cursor-pointer"
          >
            <FaArrowLeft /> Volver
          </button>
          
          <div className="flex items-center gap-3 w-full sm:w-auto justify-end flex-wrap">
            {isSuperUser && (
              <button
                onClick={() => setShowResetModal(true)}
                className="px-4 py-3 bg-red-600/20 border border-red-600/40 hover:bg-red-600 text-red-400 hover:text-white font-black rounded-xl transition flex items-center gap-2 text-xs uppercase tracking-widest active:scale-95 cursor-pointer"
              >
                <FaRedo size={12} /> Resetear Ventas
              </button>
            )}
            <button
              onClick={abrirVentaRapida}
              className="px-6 py-3 bg-green-600 hover:bg-green-700 text-white font-black rounded-xl transition shadow-[0_0_20px_rgba(22,163,74,0.3)] flex items-center gap-2 text-xs uppercase tracking-widest active:scale-95 cursor-pointer"
            >
              <FaPlus size={14} /> Agregar Venta Rápida
            </button>
          </div>
        </div>
        
        <div className="border-b border-gray-800 pb-6 mb-6 flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
          <div>
            <h1 className="text-3xl font-black italic uppercase text-[#22D3EE] flex items-center gap-3 tracking-tighter">
              <FaTrophy /> Ventas & Estadísticas
            </h1>
            <p className="text-gray-400 text-xs mt-1">Monitoreo de rendimiento del equipo y productos más vendidos.</p>
            <select
              value={mes}
              onChange={(e) => setMes(e.target.value)}
              className="mt-3 bg-[#111] border border-gray-700 text-white text-xs font-bold uppercase rounded-xl px-3 py-2 cursor-pointer focus:outline-none focus:border-[#22D3EE]"
            >
              {ultimosMeses().map(({ valor, nombre }) => (
                <option key={valor} value={valor}>{nombre}</option>
              ))}
            </select>
          </div>
          
          <div className="flex gap-4 w-full md:w-auto">
            <div className="bg-[#111] border border-gray-800 p-4 rounded-xl flex-1 md:w-44 text-center shadow-lg">
              <span className="text-[10px] text-gray-500 uppercase font-black tracking-widest block">Prendas Movidas</span>
              {loading ? (
                <div className="flex flex-col items-center gap-2 mt-2">
                  <Shimmer className="h-6 w-20" />
                  <Shimmer className="h-2.5 w-16" />
                </div>
              ) : (
                <>
                  <span className="text-2xl font-black text-white mt-1 block">
                    {globalChemas + globalTacos} <span className="text-xs text-[#22D3EE] font-normal">unds</span>
                  </span>
                  <div className="flex justify-center gap-3 mt-1 text-[10px] text-gray-500 font-bold">
                    <span>👕 {globalChemas}</span>
                    <span>👟 {globalTacos}</span>
                  </div>
                </>
              )}
            </div>
            
            <div className="bg-[#111] border border-[#22D3EE]/40 p-4 rounded-xl flex-1 md:w-52 text-center shadow-[0_0_15px_rgba(34, 211, 238,0.08)]">
              <span className="text-[10px] text-[#22D3EE] uppercase font-black tracking-widest block">Ingreso Bruto Total</span>
              {loading ? (
                <div className="flex justify-center mt-2"><Shimmer className="h-7 w-32" /></div>
              ) : (
                <span className="text-2xl font-black text-green-500 mt-1 block">₡{totalDineroIngresado.toLocaleString()}</span>
              )}
            </div>
          </div>
        </div>

       {/* 🔥 PESTAÑAS PARA ALTERNAR VISTAS */}
       <div className="flex items-center gap-2 mb-8 bg-[#111] p-1.5 rounded-xl border border-gray-800 w-full sm:w-fit">
          <button
            onClick={() => setActiveTab('empleados')}
            className={`flex-1 sm:flex-none px-6 py-2.5 rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer ${
              activeTab === 'empleados' ? 'text-black shadow-md' : 'bg-transparent text-gray-500 hover:text-white'
            }`}
            style={activeTab === 'empleados' ? { backgroundColor: '#22D3EE' } : {}}
          >
            Empleados
          </button>
          <button
            onClick={() => setActiveTab('productos')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer ${
              activeTab === 'productos' ? 'text-black shadow-md' : 'bg-transparent text-gray-500 hover:text-white'
            }`}
            style={activeTab === 'productos' ? { backgroundColor: '#22D3EE' } : {}}
          >
            <FaStar className={activeTab === 'productos' ? 'text-black' : 'text-gray-600'}/> Top Chemas
          </button>
        </div>
        
        {/* 🔥 RENDER CONDICIONAL SEGÚN LA PESTAÑA */}
        {activeTab === 'empleados' ? (
          loading ? (
            <SalesPanelSkeleton />
          ) : rankingConApartados.length === 0 ? (
            <div className="text-center py-20 bg-[#111] rounded-2xl border border-dashed border-gray-800 text-gray-500 text-sm font-bold uppercase">
              Aún no se han registrado ventas en el sistema.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {rankingConApartados.map((emp, index) => {
                const esOro = index === 0;
                const esPlata = index === 1;
                const esBronce = index === 2;
                
                const abonosDelVendedor = apartadosActivos
                  .filter(ap => mismoVendedor(ap.vendedor, emp._id))
                  .reduce((acc, curr) => acc + (Number(curr.abono) || 0), 0);
                  
                const aporteTotalReal = (emp.montoTotal || 0) + abonosDelVendedor;
                const statsVendedor = getPrendasVendedor(emp._id);
                
                return (
                  <div
                    key={emp._id}
                    className={`bg-[#0a0a0a] rounded-2xl p-6 border transition-all relative overflow-hidden flex flex-col justify-between ${
                      esOro ? 'border-[#22D3EE] shadow-[0_0_25px_rgba(34, 211, 238,0.15)] bg-gradient-to-b from-[#0d1a1d] to-[#0a0a0a]' :
                      esPlata ? 'border-gray-400 shadow-lg' :
                      esBronce ? 'border-cyan-700/60 shadow-md' : 'border-gray-800'
                    }`}
                  >
                    <div className="absolute top-4 right-4 text-2xl">
                      {esOro && <span title="1er Lugar">🥇</span>}
                      {esPlata && <span title="2do Lugar">🥈</span>}
                      {esBronce && <span title="3er Lugar">🥉</span>}
                      {index > 2 && <span className="text-xs font-black bg-gray-800 text-gray-400 px-2 py-1 rounded-full">#{index + 1}</span>}
                    </div>
                    
                    <div>
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-12 h-12 rounded-full bg-black border border-gray-700 flex items-center justify-center text-[#22D3EE] font-black text-lg shadow-inner">
                          <FaUserTie />
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest block">Vendedor</span>
                          <h3 className="font-black text-lg text-white truncate max-w-[150px] uppercase">{emp._id}</h3>
                        </div>
                      </div>
                      
                      <div className="space-y-2 my-6 border-y border-gray-800/80 py-4 text-xs">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-400 flex items-center gap-2"><FaCashRegister className="text-gray-600"/> Transacciones:</span>
                          <span className="font-bold text-white">{emp.totalVentas}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-400 flex items-center gap-2"><FaTshirt className="text-gray-600"/> Chemas movidas:</span>
                          <span className="font-black text-[#22D3EE] text-sm">{statsVendedor.totalChemas} unds</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-400 flex items-center gap-2">👟 Tacos movidos:</span>
                          <span className="font-black text-[#22D3EE] text-sm">{statsVendedor.totalTacos} prs</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-400 flex items-center gap-2"><FaTruck className="text-gray-600"/> Envíos cobrados:</span>
                          <span className="font-bold text-cyan-400">₡{emp.enviosGenerados?.toLocaleString() || 0}</span>
                        </div>
                      </div>
                    </div>
                    
                    <div>
                      <div className="bg-black/60 p-3 rounded-xl border border-gray-800 flex justify-between items-center mt-2">
                        <span className="text-[10px] uppercase font-black text-gray-400 tracking-wider">Aporte Total</span>
                        <span className="text-lg font-black text-green-500">₡{aporteTotalReal.toLocaleString()}</span>
                      </div>
                      
                      {isSuperUser && (
                        <button
                          type="button"
                          onClick={() => {
                            setVendedorComision({
                              nombre: emp._id,
                              cantidadChemas: statsVendedor.totalChemas,
                              cantidadTacos: statsVendedor.totalTacos
                            });
                            setShowComisionModal(true);
                          }}
                          className="w-full mt-3 py-2.5 bg-cyan-600/15 hover:bg-cyan-600 text-cyan-400 hover:text-white border border-cyan-500/30 hover:border-cyan-600 rounded-xl text-[10px] font-black uppercase tracking-widest transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                        >
                          Sacar Comisión
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* 🔥 AQUI CARGAMOS EL NUEVO COMPONENTE DE TOP VENTAS */
          <TopProductsBoard />
        )}
        
        {showComisionModal && (
          <div className="fs-modal fixed inset-0 z-[300] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
            <div className="fs-dialog bg-white text-black p-6 rounded-[2rem] shadow-2xl max-w-sm w-full text-center relative animate-in zoom-in-95 duration-200">
              <div className="w-14 h-14 bg-cyan-100 text-cyan-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-cyan-200 shadow-inner">
                <FaMoneyBillWave size={24} />
              </div>
              
              <h3 className="font-black uppercase text-base tracking-tight mb-1">
                Comisión para: <span className="text-cyan-600">{vendedorComision?.nombre || 'Vendedor'}</span>
              </h3>
              
              <p className="text-xs text-gray-600 font-medium mb-4 px-2">
                Se calculará la comisión multiplicando las ventas por sus respectivos montos unitarios.
              </p>
              
              <div className="bg-gray-50 p-4 rounded-xl border text-left mb-6 space-y-4">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1"><FaTshirt className="text-gray-400"/> Comisión Chemas</label>
                    <span className="text-[10px] font-black bg-gray-200 text-gray-700 px-2 py-0.5 rounded">{vendedorComision?.cantidadChemas || 0} vendidas</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={comisionPorChema}
                    onChange={e => setComisionPorChema(e.target.value)}
                    placeholder="600"
                    className="w-full border p-2 rounded-xl text-sm font-black text-green-700 bg-white focus:border-black outline-none font-mono"
                  />
                </div>
                
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">👟 Comisión Tacos</label>
                    <span className="text-[10px] font-black bg-gray-200 text-gray-700 px-2 py-0.5 rounded">{vendedorComision?.cantidadTacos || 0} vendidos</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={comisionPorTacos}
                    onChange={e => setComisionPorTacos(e.target.value)}
                    placeholder="3000"
                    className="w-full border p-2 rounded-xl text-sm font-black text-green-700 bg-white focus:border-black outline-none font-mono"
                  />
                </div>
                
                <div className="flex justify-between items-center pt-3 border-t border-gray-200 font-black">
                  <span className="text-gray-600 uppercase text-[10px]">Total a registrar:</span>
                  <span className="text-green-600 text-lg">
                    ₡{(((vendedorComision?.cantidadChemas || 0) * (Number(comisionPorChema) || 0)) + ((vendedorComision?.cantidadTacos || 0) * (Number(comisionPorTacos) || 0))).toLocaleString()}
                  </span>
                </div>
              </div>
              
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowComisionModal(false);
                    setVendedorComision(null);
                  }}
                  className="w-1/2 py-3 border rounded-xl font-bold text-xs text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={submittingComision || ((vendedorComision?.cantidadChemas || 0) === 0 && (vendedorComision?.cantidadTacos || 0) === 0)}
                  onClick={handleRegistrarComision}
                  className="w-1/2 py-3 bg-black hover:bg-zinc-800 text-white rounded-xl font-black text-xs shadow-md transition uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {submittingComision ? 'Guardando...' : 'REGISTRAR GASTO '}
                </button>
              </div>
            </div>
          </div>
        )}
        
        {showResetModal && (
          <div className="fs-modal fixed inset-0 z-[300] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
            <div className="fs-dialog bg-white text-black p-6 rounded-[2rem] shadow-2xl max-w-sm w-full text-center relative animate-in zoom-in-95 duration-200">
              <div className="w-14 h-14 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-200">
                <FaExclamationTriangle size={24} />
              </div>
              <h3 className="font-black uppercase text-base tracking-tight mb-2">¿Realizar Cierre de Mes?</h3>
              <p className="text-xs text-gray-600 font-medium mb-6 px-2">
                Esta acción borrará <strong className="text-red-600">todas las ventas y comisiones</strong> del ranking actual para dejar las cuentas en cero. ¿Estás completamente seguro?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="w-1/2 py-3 border rounded-xl font-bold text-xs text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={confirmResetMonthlySales}
                  className="w-1/2 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-xs shadow-md transition uppercase tracking-wider cursor-pointer"
                >
                  {resetting ? 'Vaciando...' : 'SÍ, RESETEAR '}
                </button>
              </div>
            </div>
          </div>
        )}
        
        <QuickSaleModal
          showQuickSaleModal={showQuickSaleModal}
          setShowQuickSaleModal={setShowQuickSaleModal}
          quickForm={quickForm}
          setQuickForm={setQuickForm}
          handleQuickSaleSubmit={handleQuickSaleSubmit}
          submitting={submitting}
          loadingCedula={loadingCedula}
          catalogo={catalogo}
          VENDEDORES={listaVendedores}
          displayName={displayName}
          totalCantidadChemas={totalCantidadPrendas}
          granTotalConEnvio={granTotalConEnvio}
          handleProductoChange={handleProductoChange}
          handleRemoveProducto={handleRemoveProducto}
          handleAddProducto={handleAddProducto}
          handleSelectFromCatalogo={handleSelectFromCatalogo}
        />
      </div>
      <Footer />
    </div>
  );
}
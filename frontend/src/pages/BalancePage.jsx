import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  FaArrowLeft, FaChartLine, FaPlus, FaTimes, FaTrash, 
  FaCalendarAlt, FaFilePdf, FaExclamationTriangle
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import Footer from '../components/Footer';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const API_BASE = "https://fut-store.onrender.com";

// 🗓️ Función segura para obtener YYYY-MM en hora de Costa Rica
const getMonthStringCR = (dateInput = new Date()) => {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const crDate = new Date(d.toLocaleString('en-US', { timeZone: 'America/Costa_Rica' }));
  const year = crDate.getFullYear();
  const month = String(crDate.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

export default function BalancePage({ user }) {
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [apartadosActivos, setApartadosActivos] = useState([]);
  const [loading, setLoading] = useState(true);
  
  const [selectedMonth, setSelectedMonth] = useState(getMonthStringCR());

  // Estado del modal de gastos
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    categoria: 'Publicidad',
    descripcion: '',
    monto: ''
  });

  // Estado del modal de confirmación de eliminación
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState(null);

  const displayName = user?.firstName || user?.username || 'Admin';

  useEffect(() => {
    fetchData();
  }, [selectedMonth]);

  const fetchData = async () => {
    setLoading(true);
    try {
      // 👇 Pedimos ?includeArchived=true para que el Balance NUNCA pierda datos aunque se resetee el mes
      const [resSales, resExpenses, resApartados] = await Promise.all([
        fetch(`${API_BASE}/api/sales?includeArchived=true`),
        fetch(`${API_BASE}/api/expenses`),
        fetch(`${API_BASE}/api/apartados/balance`)
      ]);

      const dataSales = resSales.ok ? await resSales.json() : [];
      const dataExpenses = resExpenses.ok ? await resExpenses.json() : [];
      const dataApartados = resApartados.ok ? await resApartados.json() : [];

      setSales(Array.isArray(dataSales) ? dataSales : []);
      setExpenses(Array.isArray(dataExpenses) ? dataExpenses : []);
      setApartadosActivos(Array.isArray(dataApartados) ? dataApartados : []);
    } catch (error) {
      toast.error("Error al cargar los datos financieros");
    } finally {
      setLoading(false);
    }
  };
  
  // 🧮 LÓGICA DE COSTOS POR PRODUCTO (Blindada para Ventas Tienda, Web y Apartados)
  const getCategoriaCosto = (prod) => {
    const tipo = (prod.type || prod.version || '').toLowerCase();
    const nombre = (prod.nombre || prod.productoNombre || prod.name || '').toLowerCase();
    const talla = (prod.talla || prod.tallaVendida || prod.size || '').toLowerCase();

    if (
      tipo.includes('nacional') || 
      nombre.includes('saprissa') || 
      nombre.includes('alajuelense') || 
      nombre.includes('liga') || 
      nombre.includes('herediano') || 
      nombre.includes('cartagines') || 
      nombre.includes('costa rica') ||
      nombre.includes('sele')
    ) {
      return 'nacionales';
    }
    if (tipo.includes('tacos') || nombre.includes('tacos') || talla.includes('us')) {
      return 'tacos';
    }
    if (tipo.includes('bola') || tipo.includes('balon') || tipo.includes('balón') || nombre.includes('bola') || nombre.includes('balon') || nombre.includes('balón')) {
      return 'balones';
    }
    return 'generales';
  };

  const calcularCostoItem = (prod) => {
    const cat = getCategoriaCosto(prod);
    const cant = Number(prod.cantidad || prod.quantity) || 1;

    if (cat === 'nacionales') return 15000 * cant;
    if (cat === 'tacos') return 20000 * cant;
    if (cat === 'balones') return 11000 * cant;
    return 9000 * cant;
  };

  // 🔍 FILTRADO EXACTO POR MES EN ZONA HORARIA DE COSTA RICA
  const salesFiltradas = sales.filter(s => {
    const fechaRaw = s.fecha || s.createdAt;
    if (!fechaRaw) return false;
    return getMonthStringCR(fechaRaw) === selectedMonth;
  });

  const expensesFiltrados = expenses.filter(e => {
    const fechaRaw = e.fecha || e.createdAt;
    if (!fechaRaw) return false;
    return getMonthStringCR(fechaRaw) === selectedMonth;
  });

  const apartadosFiltrados = apartadosActivos.filter(ap => {
    const fechaRaw = ap.fecha || ap.fechaCreacion || ap.createdAt;
    if (!fechaRaw) return false;
    return getMonthStringCR(fechaRaw) === selectedMonth;
  });
  
  const totalAbonosMes = apartadosFiltrados.reduce((sum, ap) => sum + (Number(ap.abono) || 0), 0);

  // 📈 CÁLCULO DE MÉTRICAS FINANCIERAS
  const ingresoBrutoTotal = salesFiltradas.reduce((sum, s) => sum + (Number(s.montoTotal) || 0), 0) + totalAbonosMes;
  const totalEnviosCobrados = salesFiltradas.reduce((sum, s) => sum + (Number(s.costoEnvio) || 0), 0);
  
  let costoTotalChemas = 0;
  let totalInversionNacionales = 0;
  let totalInversionTacos = 0;
  let totalInversionBalones = 0;
  let totalInversionGenerales = 0;

  salesFiltradas.forEach(sale => {
    if (sale.productos && sale.productos.length > 0) {
      sale.productos.forEach(p => {
        const costoUnitario = calcularCostoItem(p);
        const cat = getCategoriaCosto(p);

        costoTotalChemas += costoUnitario;
        if (cat === 'nacionales') totalInversionNacionales += costoUnitario;
        else if (cat === 'tacos') totalInversionTacos += costoUnitario;
        else if (cat === 'balones') totalInversionBalones += costoUnitario;
        else totalInversionGenerales += costoUnitario;
      });
    } else {
      const cant = Number(sale.cantidad) || 1;
      const objFallback = {
        type: sale.type || '',
        nombre: sale.productoNombre || '',
        talla: sale.tallaVendida || '',
        cantidad: cant
      };

      const costoUnitario = calcularCostoItem(objFallback);
      const cat = getCategoriaCosto(objFallback);

      costoTotalChemas += costoUnitario;
      if (cat === 'nacionales') totalInversionNacionales += costoUnitario;
      else if (cat === 'tacos') totalInversionTacos += costoUnitario;
      else if (cat === 'balones') totalInversionBalones += costoUnitario;
      else totalInversionGenerales += costoUnitario;
    }
  });

  const totalGastosManuales = expensesFiltrados.reduce((sum, e) => sum + (Number(e.monto) || 0), 0);

  const utilidadBruta = ingresoBrutoTotal - costoTotalChemas - totalEnviosCobrados;
  const balanceNeto = utilidadBruta - totalGastosManuales;

  // AGREGAR GASTO MANUAL
  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!expenseForm.descripcion || !expenseForm.monto) {
      return toast.warning("Llena la descripción y el monto");
    }

    setSubmitting(true);
    try {
      // Usamos el día 15 al mediodía UTC para que en cualquier zona horaria caiga firme dentro del mes elegido
      const currentMonthCR = getMonthStringCR();
      const fechaPersonalizada = selectedMonth === currentMonthCR 
        ? new Date().toISOString() 
        : `${selectedMonth}-15T18:00:00.000Z`;

      const res = await fetch(`${API_BASE}/api/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user': displayName },
        body: JSON.stringify({
          ...expenseForm,
          monto: Number(expenseForm.monto),
          fecha: fechaPersonalizada
        })
      });

      if (res.ok) {
        toast.success("💸 Gasto registrado correctamente en " + selectedMonth);
        setShowAddModal(false);
        setExpenseForm({ categoria: 'Publicidad', descripcion: '', monto: '' });
        fetchData();
      } else {
        throw new Error("Fallo al guardar");
      }
    } catch (error) {
      toast.error("Error al registrar el gasto");
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDeleteExpense = (id) => {
    setExpenseToDelete(id);
    setShowDeleteModal(true);
  };

  const executeDeleteExpense = async () => {
    if (!expenseToDelete) return;
    try {
      const res = await fetch(`${API_BASE}/api/expenses/${expenseToDelete}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success("Gasto eliminado correctamente");
        setExpenses(prev => prev.filter(e => e._id !== expenseToDelete && e.id !== expenseToDelete));
      } else {
        throw new Error("Error en el servidor");
      }
    } catch (error) {
      toast.error("No se pudo eliminar el gasto");
    } finally {
      setShowDeleteModal(false);
      setExpenseToDelete(null);
    }
  };

  const exportarPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFillColor(17, 17, 17); 
    doc.rect(0, 0, pageWidth, 42, 'F');

    doc.setFillColor(34, 211, 238); 
    doc.rect(0, 42, pageWidth, 3, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text("FUTSTORE CR - REPORTE FINANCIERO", 14, 20);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(200, 200, 200);
    doc.text(`Período: ${selectedMonth}   |   Generado por: ${displayName}`, 14, 30);
    doc.text(`Fecha de emisión: ${new Date().toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' })}`, 14, 36);

    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("RESUMEN EJECUTIVO DEL MES", 14, 58);

    const drawMetricBox = (x, y, w, h, title, value, isAccent = false) => {
      doc.setFillColor(isAccent ? 240 : 248, isAccent ? 253 : 249, isAccent ? 244 : 250);
      doc.setDrawColor(isAccent ? 34 : 220, isAccent ? 197 : 220, isAccent ? 94 : 220);
      doc.roundedRect(x, y, w, h, 3, 3, 'FD');
      
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(110, 110, 110);
      doc.text(title.toUpperCase(), x + 6, y + 8);

      doc.setFontSize(13);
      doc.setTextColor(isAccent ? 22 : 17, isAccent ? 163 : 17, isAccent ? 74 : 17);
      doc.text(`CRC ${value.toLocaleString()}`, x + 6, y + 18);
    };

    const boxW = (pageWidth - 36) / 2;
    drawMetricBox(14, 64, boxW, 24, "Ingreso Bruto Total", ingresoBrutoTotal);
    drawMetricBox(18 + boxW, 64, boxW, 24, "Costo Mercadería + Envíos", costoTotalChemas + totalEnviosCobrados);
    drawMetricBox(14, 93, boxW, 24, "Gastos Operativos", totalGastosManuales);
    drawMetricBox(18 + boxW, 93, boxW, 24, "Balance Neto (Utilidad)", balanceNeto, true);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(50, 50, 50);
    doc.text("Desglose de Inversión en Mercadería y Logística:", 14, 128);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    
    let lineY = 136;
    doc.text(`• Costo de Camisetas (Retro, Player, Fan, Niños): CRC ${totalInversionGenerales.toLocaleString()}`, 18, lineY);
    lineY += 7;
    doc.text(`• Costo de Zapatos / Tacos: CRC ${totalInversionTacos.toLocaleString()}`, 18, lineY);
    lineY += 7;
    doc.text(`• Costo de Ediciones Nacionales: CRC ${totalInversionNacionales.toLocaleString()}`, 18, lineY);
    lineY += 7;
    doc.text(`• Costo de Balones: CRC ${totalInversionBalones.toLocaleString()}`, 18, lineY);
    lineY += 7;
    doc.text(`• Costo de Envíos Cubiertos: CRC ${totalEnviosCobrados.toLocaleString()}`, 18, lineY);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(0, 0, 0);
    doc.text("DETALLE DE GASTOS OPERATIVOS", 14, lineY + 15);

    if (expensesFiltrados.length > 0) {
      const rows = expensesFiltrados.map(exp => [
        new Date(exp.fecha).toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' }),
        exp.categoria.toUpperCase(),
        exp.descripcion,
        exp.registradoPor || 'Admin',
        `CRC ${Number(exp.monto).toLocaleString()}`
      ]);

      autoTable(doc, {
        startY: lineY + 20,
        head: [['FECHA', 'CATEGORÍA', 'DESCRIPCIÓN', 'REGISTRADO POR', 'MONTO']],
        body: rows,
        theme: 'grid',
        headStyles: { 
          fillColor: [17, 17, 17], 
          textColor: [34, 211, 238], 
          fontStyle: 'bold',
          fontSize: 8.5
        },
        styles: { fontSize: 8.5, cellPadding: 4 },
        columnStyles: {
          4: { halign: 'right', fontStyle: 'bold', textColor: [220, 38, 38] }
        },
        alternateRowStyles: { fillColor: [250, 250, 250] }
      });
    } else {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(10);
      doc.setTextColor(120, 120, 120);
      doc.text("No se registraron gastos operativos adicionales en este período.", 14, lineY + 25);
    }

    const pageCount = doc.internal.getNumberOfPages();
    for(let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text(`FutStore Costa Rica - Sistema de Gestión Financiera   |   Página ${i} de ${pageCount}`, 14, doc.internal.pageSize.getHeight() - 10);
    }

    doc.save(`Reporte_Financiero_FutStore_${selectedMonth}.pdf`);
    toast.success("📄 Reporte PDF descargado con éxito");
  };

  const costoSoloChemas = costoTotalChemas - totalInversionTacos;

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans">
      <div className="grow pt-40 pb-16 px-4 md:px-8 max-w-6xl mx-auto w-full">
        
        {/* ENCABEZADO Y VOLVER */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 bg-[#111] p-4 rounded-2xl border border-gray-800">
          <button 
            onClick={() => navigate(-1)} 
            className="flex items-center gap-2 px-4 py-2 bg-black border border-gray-700 rounded-xl text-gray-300 hover:text-[#22D3EE] hover:border-[#22D3EE] transition font-bold text-xs uppercase cursor-pointer"
          >
            <FaArrowLeft /> Volver
          </button>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end flex-wrap">
            
            {/* 📅 SELECTOR MENSUAL */}
            <div className="flex items-center gap-1.5 bg-black border border-gray-700 px-3 py-1.5 rounded-xl text-xs font-bold text-white shadow-inner">
              <FaCalendarAlt className="text-[#22D3EE]" />
              
              <select 
                value={selectedMonth.split('-')[1]} 
                onChange={e => setSelectedMonth(`${selectedMonth.split('-')[0]}-${e.target.value}`)}
                className="bg-transparent outline-none cursor-pointer uppercase appearance-none text-center"
              >
                <option value="01" className="text-black">Ene</option>
                <option value="02" className="text-black">Feb</option>
                <option value="03" className="text-black">Mar</option>
                <option value="04" className="text-black">Abr</option>
                <option value="05" className="text-black">May</option>
                <option value="06" className="text-black">Jun</option>
                <option value="07" className="text-black">Jul</option>
                <option value="08" className="text-black">Ago</option>
                <option value="09" className="text-black">Sep</option>
                <option value="10" className="text-black">Oct</option>
                <option value="11" className="text-black">Nov</option>
                <option value="12" className="text-black">Dic</option>
              </select>
              
              <span className="text-gray-600">/</span>
              
              <select 
                value={selectedMonth.split('-')[0]} 
                onChange={e => setSelectedMonth(`${e.target.value}-${selectedMonth.split('-')[1]}`)}
                className="bg-transparent text-[#22D3EE] outline-none cursor-pointer appearance-none"
              >
                <option value="2025" className="text-black">2025</option>
                <option value="2026" className="text-black">2026</option>
                <option value="2027" className="text-black">2027</option>
              </select>
            </div>
            
            <button 
              onClick={exportarPDF}
              className="px-4 py-2.5 bg-white hover:bg-zinc-700 text-red-600 font-black rounded-xl transition shadow flex items-center gap-2 text-xs uppercase tracking-widest active:scale-95 cursor-pointer border border-zinc-600"
            >
              <FaFilePdf className="text-red-500" size={14} /> Exportar
            </button>

            <button 
              onClick={() => setShowAddModal(true)}
              className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black rounded-xl transition shadow-lg flex items-center gap-2 text-xs uppercase tracking-widest active:scale-95 cursor-pointer"
            >
              <FaPlus size={12} /> Añadir Gasto
            </button>
          </div>
        </div>

        {/* TÍTULO */}
        <div className="border-b border-gray-800 pb-6 mb-8">
          <h1 className="text-3xl font-black italic uppercase text-[#22D3EE] flex items-center gap-3 tracking-tighter">
            <FaChartLine /> Balance General y Rendimiento
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Los datos financieros de cada mes se conservan de forma permanente aunque reinicies la caja mensual.
          </p>
        </div>

        {loading ? (
          <div className="text-center py-20 text-gray-500 font-bold uppercase tracking-widest text-xs animate-pulse">
            Calculando balance financiero...
          </div>
        ) : (
          <>
            {/* 📊 TARJETAS DE MÉTRICAS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              
              {/* 1. INGRESOS */}
              <div className="bg-[#111] p-5 rounded-2xl border border-gray-800 shadow-lg flex flex-col justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 font-black uppercase tracking-widest block mb-1">Ingreso Bruto</span>
                  <span className="text-2xl font-black text-green-400">₡{ingresoBrutoTotal.toLocaleString()}</span>
                </div>
                <span className="text-[10px] text-gray-500 block mt-3">Total cobrado en ventas + envíos</span>
              </div>

              {/* 2. COSTO MERCADERÍA + ENVÍOS */}
              <div className="bg-[#111] p-5 rounded-2xl border border-gray-800 shadow-lg flex flex-col justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 font-black uppercase tracking-widest block mb-1">Costo Mercadería + Envíos</span>
                  <span className="text-2xl font-black text-cyan-500">₡{(costoTotalChemas + totalEnviosCobrados).toLocaleString()}</span>
                </div>
                
                <div className="flex flex-col gap-2 mt-4 pt-3 border-t border-gray-800/80">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-gray-500 font-black uppercase tracking-wider">👕 Chemas</span>
                    <span className="text-[11px] font-bold text-gray-300">₡{costoSoloChemas.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-gray-500 font-black uppercase tracking-wider">👟 Tacos</span>
                    <span className="text-[11px] font-bold text-gray-300">₡{totalInversionTacos.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-gray-500 font-black uppercase tracking-wider">🚚 Envíos</span>
                    <span className="text-[11px] font-bold text-cyan-400">₡{totalEnviosCobrados.toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* 3. GASTOS OPERATIVOS */}
              <div className="bg-[#111] p-5 rounded-2xl border border-gray-800 shadow-lg flex flex-col justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 font-black uppercase tracking-widest block mb-1">Gastos Operativos</span>
                  <span className="text-2xl font-black text-red-400">₡{totalGastosManuales.toLocaleString()}</span>
                </div>
                <span className="text-[10px] text-gray-500 block mt-3">Publicidad, salarios y extras</span>
              </div>

              {/* 4. BALANCE NETO */}
              <div className={`p-5 rounded-2xl border shadow-xl flex flex-col justify-between ${
                balanceNeto >= 0 
                  ? 'bg-gradient-to-br from-green-950/40 to-[#111] border-green-500/50 shadow-green-900/20' 
                  : 'bg-gradient-to-br from-red-950/40 to-[#111] border-red-500/50 shadow-red-900/20'
              }`}>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest block mb-1 text-[#22D3EE]">
                    Balance Neto (Utilidad)
                  </span>
                  <span className={`text-3xl font-black tracking-tight ${balanceNeto >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    ₡{balanceNeto.toLocaleString()}
                  </span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mt-3 block">
                  {balanceNeto >= 0 ? ' Ganancia limpia del mes' : ' Pérdida registrada en el mes'}
                </span>
              </div>

            </div>

            {/* 📋 SECCIÓN DE GASTOS MANUALES REGISTRADOS */}
            <div className="bg-[#111] rounded-2xl border border-gray-800 p-6 mb-8">
              <div className="flex justify-between items-center mb-6 pb-4 border-b border-gray-800">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-white">
                    Historial de Gastos Operativos ({expensesFiltrados.length})
                  </h3>
                  <p className="text-[10px] text-gray-400">Detalle de salidas de dinero manuales registradas para el mes {selectedMonth}.</p>
                </div>
                <button 
                  onClick={() => setShowAddModal(true)}
                  className="text-xs font-bold bg-red-600/20 text-red-400 hover:bg-red-600 hover:text-white px-3 py-1.5 rounded-xl border border-red-600/30 transition cursor-pointer flex items-center gap-1.5"
                >
                  <FaPlus size={10} /> Añadir
                </button>
              </div>

              {expensesFiltrados.length === 0 ? (
                <div className="text-center py-12 text-gray-600 text-xs font-bold uppercase tracking-wider">
                  No hay gastos manuales registrados en este mes.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-gray-800 text-[10px] uppercase text-gray-500 font-black">
                        <th className="py-3 px-4">Fecha</th>
                        <th className="py-3 px-4">Categoría</th>
                        <th className="py-3 px-4">Descripción</th>
                        <th className="py-3 px-4">Registrado Por</th>
                        <th className="py-3 px-4 text-right">Monto</th>
                        <th className="py-3 px-4 text-center">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/60 text-xs font-medium">
                      {expensesFiltrados.map(exp => {
                        const id = exp._id || exp.id;
                        return (
                          <tr key={id} className="hover:bg-black/40 transition">
                            <td className="py-3 px-4 text-gray-400 font-mono text-[11px]">
                              {new Date(exp.fecha).toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' })}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                                exp.categoria === 'Publicidad' ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' :
                                exp.categoria === 'Salarios' ? 'bg-zinc-500/20 text-zinc-400 border border-zinc-500/30' :
                                'bg-gray-500/20 text-gray-300 border border-gray-500/30'
                              }`}>
                                {exp.categoria}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-bold text-white">{exp.descripcion}</td>
                            <td className="py-3 px-4 text-gray-400 text-[11px]">{exp.registradoPor || 'Admin'}</td>
                            <td className="py-3 px-4 text-right font-black text-red-400">
                              -₡{Number(exp.monto).toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button 
                                onClick={() => confirmDeleteExpense(id)}
                                className="text-gray-600 hover:text-red-500 transition p-1 cursor-pointer"
                                title="Eliminar gasto"
                              >
                                <FaTrash size={12} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

      </div>

      {/* ⚠️ MODAL ELEGANTE PARA ELIMINAR GASTO */}
      {showDeleteModal && (
        <div className="fs-modal fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="fs-dialog bg-white text-black rounded-[2rem] shadow-2xl w-full max-w-sm flex flex-col p-6 relative animate-in zoom-in-95 duration-200 overflow-hidden text-center">
            
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <FaExclamationTriangle size={20} />
            </div>

            <h3 className="font-black uppercase text-base tracking-tight mb-1 text-gray-900">
              ¿Eliminar este gasto?
            </h3>
            
            <p className="text-xs text-gray-500 font-medium mb-6 leading-relaxed">
              Esta acción no se puede deshacer. El balance del mes se recalculará automáticamente.
            </p>

            <div className="flex gap-3">
              <button 
                type="button" 
                onClick={() => { setShowDeleteModal(false); setExpenseToDelete(null); }}
                className="w-1/2 py-3 border border-gray-200 rounded-xl font-bold text-xs text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button 
                type="button" 
                onClick={executeDeleteExpense}
                className="w-1/2 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-xs shadow-md transition uppercase tracking-wider cursor-pointer"
              >
                Sí, Eliminar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 🚀 MODAL PARA AÑADIR GASTO MANUAL */}
      {showAddModal && (
        <div className="fs-modal fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="fs-dialog bg-white text-black rounded-[2rem] shadow-2xl w-full max-w-md flex flex-col max-h-[90vh] relative animate-in zoom-in-95 duration-200 overflow-hidden">
            
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shadow font-black text-sm">
                  $
                </div>
                <div>
                  <h3 className="font-black uppercase text-sm tracking-tight">Añadir Gasto a {selectedMonth}</h3>
                  <p className="text-[10px] text-gray-500 font-bold uppercase">Se registrará en el mes seleccionado</p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-full bg-gray-200 hover:bg-black hover:text-white flex items-center justify-center transition cursor-pointer"
              >
                <FaTimes size={12} />
              </button>
            </div>

            <form onSubmit={handleAddExpense} className="p-6 space-y-4 overflow-y-auto flex-1">
              
              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Categoría del Gasto *</label>
                <select 
                  value={expenseForm.categoria}
                  onChange={e => setExpenseForm({...expenseForm, categoria: e.target.value})}
                  className="w-full border p-2.5 rounded-xl text-xs font-bold focus:border-black outline-none bg-gray-50"
                >
                  <option value="Publicidad">Publicidad (Ads / Marketing)</option>
                  <option value="Salarios">Salarios</option>
                  <option value="Otro">Otro Gasto</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Descripción / Motivo *</label>
                <input 
                  type="text" 
                  required 
                  placeholder="Ej: Pauta en Instagram semana 3, Pago quincena Justin..."
                  value={expenseForm.descripcion}
                  onChange={e => setExpenseForm({...expenseForm, descripcion: e.target.value})}
                  className="w-full border p-2.5 rounded-xl text-xs font-bold focus:border-black outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Monto Gastado (₡) *</label>
                <input 
                  type="number" 
                  required 
                  min="1"
                  placeholder="Ej: 25000"
                  value={expenseForm.monto}
                  onChange={e => setExpenseForm({...expenseForm, monto: e.target.value})}
                  className="w-full border p-2.5 rounded-xl text-sm font-black text-red-600 focus:border-black outline-none bg-red-50/30"
                />
              </div>

              <div className="pt-3 border-t flex gap-2">
                <button 
                  type="button" 
                  onClick={() => setShowAddModal(false)}
                  className="w-1/3 py-3 border rounded-xl font-bold text-xs text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  disabled={submitting}
                  className="w-2/3 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-xs shadow-md transition uppercase tracking-wider cursor-pointer"
                >
                  {submitting ? 'Guardando...' : 'REGISTRAR GASTO '}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
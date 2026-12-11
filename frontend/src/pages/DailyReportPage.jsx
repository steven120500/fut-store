import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaArrowLeft, FaCalendarAlt, FaMoneyBillWave, FaTshirt, FaTruck, FaCashRegister, FaFilePdf, FaExclamationTriangle, FaTrash, FaMapMarkerAlt, FaGlobe } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import Header from '../components/Header';
import Footer from '../components/Footer';
import ConfirmDialog from '../components/ConfirmDialog';

const API_BASE = "https://fut-store.onrender.com";

// Obtener el mes actual en formato YYYY-MM según hora de Costa Rica
const getCurrentMonthCR = () => {
  const now = new Date();
  const crDate = new Date(now.toLocaleString('en-US', { timeZone: 'America/Costa_Rica' }));
  const year = crDate.getFullYear();
  const month = String(crDate.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

// Obtener el YYYY-MM de cualquier fecha guardada en BD
const getItemMonthCR = (dateString) => {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return '';
  const crDate = new Date(d.toLocaleString('en-US', { timeZone: 'America/Costa_Rica' }));
  const year = crDate.getFullYear();
  const month = String(crDate.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

export default function DailyReportPage({ user, onLogout }) {
  const navigate = useNavigate();
  
  const [sales, setSales] = useState([]);
  const [apartadosActivos, setApartadosActivos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saleToDelete, setSaleToDelete] = useState(null); // venta pendiente de confirmar
  const [deletingSale, setDeletingSale] = useState(false);

  // 📅 Estado para filtrar automáticamente por el mes actual (se resetea solo cada mes)
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthCR());

  // Apartados CREADOS en el mes elegido (cualquier estado, también entregados): las prendas
  // cuentan el día en que se aparta, no cuando se entrega (misma regla que el panel de Ventas).
  // null = no se pudo cargar → se cuenta a la vieja usanza para no mostrar números en cero.
  const [apartadosDelMes, setApartadosDelMes] = useState(null);
  const [cargandoApartadosMes, setCargandoApartadosMes] = useState(false);

  const displayName = user?.firstName || user?.username || 'Admin';

  useEffect(() => {
    fetchAllSales();
    fetchApartadosActivos();
  }, []);

  const fetchApartadosComision = async (mes) => {
    const res = await fetch(`${API_BASE}/api/apartados/comision?mes=${mes}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  };

  useEffect(() => {
    setApartadosDelMes(null);
    if (selectedMonth === 'ALL') { setCargandoApartadosMes(false); return; }
    let vigente = true;
    setCargandoApartadosMes(true);
    fetchApartadosComision(selectedMonth)
      .then(data => { if (vigente) setApartadosDelMes(data); })
      .catch(error => {
        console.error("Error al cargar apartados del mes:", error);
        if (vigente) toast.error("No se pudieron cargar los apartados del mes: las prendas se cuentan al entregar.");
      })
      .finally(() => { if (vigente) setCargandoApartadosMes(false); });
    return () => { vigente = false; };
  }, [selectedMonth]);

  const fetchAllSales = async () => {
    setLoading(true);
    try {
      // Todas las ventas (incluidas las archivadas por cierres viejos): el corte por mes se hace en pantalla
      const res = await fetch(`${API_BASE}/api/sales?includeArchived=true`);
      if (res.ok) {
        const data = await res.json();
        setSales(data);
      } else {
        throw new Error("Error al obtener datos");
      }
    } catch (error) {
      console.error("Error en reporte:", error);
      toast.error("No se pudo cargar el historial de ventas.");
    } finally {
      setLoading(false);
    }
  };

  const fetchApartadosActivos = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/apartados`);
      if (res.ok) {
        const data = await res.json();
        setApartadosActivos(data);
      }
    } catch (error) {
      console.error("Error al cargar apartados:", error);
    }
  };

  // 🗑️ ELIMINAR UNA VENTA INDIVIDUAL (tras confirmar en el diálogo)
  const handleDeleteSale = async () => {
    if (!saleToDelete) return;
    const saleId = saleToDelete._id;
    setDeletingSale(true);
    try {
      const res = await fetch(`${API_BASE}/api/sales/${saleId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo eliminar la venta");

      setSales(prev => prev.filter(s => s._id !== saleId));
      setSaleToDelete(null);
      toast.success(
        data.stockDevuelto > 0
          ? `Venta eliminada. Se devolvieron ${data.stockDevuelto} producto(s) al inventario.`
          : "Venta eliminada correctamente."
      );
    } catch (error) {
      console.error("Error al eliminar venta:", error);
      toast.error(error.message || "Error al conectar con el servidor para eliminar la venta.");
    } finally {
      setDeletingSale(false);
    }
  };

  // 🔄 1. COMBINAR Y ORDENAR TODAS LAS VENTAS Y APARTADOS
  const allCombinedHistory = [
    ...sales.map(s => ({ ...s, isApartado: false, sortDate: new Date(s.fecha || s.createdAt || 0).getTime() })),
    ...apartadosActivos.map(a => ({ ...a, isApartado: true, sortDate: new Date(a.fecha || a.fechaCreacion || a.createdAt || 0).getTime() }))
  ].sort((a, b) => b.sortDate - a.sortDate);

  // 🔄 2. FILTRAR POR EL MES SELECCIONADO (RESETEO AUTOMÁTICO MENSUAL)
  const combinedHistory = selectedMonth === 'ALL'
    ? allCombinedHistory
    : allCombinedHistory.filter(item => {
        const dateStr = item.fecha || item.fechaCreacion || item.createdAt;
        return getItemMonthCR(dateStr) === selectedMonth;
      });

  const idsApartadosDelMes = apartadosDelMes ? new Set(apartadosDelMes.map(ap => String(ap._id))) : null;

  // 👕 FUNCIÓN MEJORADA: Detalle específico y compatible con Ventas Web, Tienda y Apartados
  const getResumenPrendas = (item) => {
    if (item.productos && item.productos.length > 0) {
      return item.productos.map(p => {
        const nombreItem = item.isApartado 
          ? (p.tipoPedido === 'stock' ? p.busqueda : p.descripcionManual) 
          : (p.nombre || p.productoNombre || p.name || item.productoNombre || 'Artículo');
        
        const tallaItem = p.talla || p.tallaVendida || p.size || item.tallaVendida || 'Estándar';
        const versionItem = p.version ? ` [${p.version.toUpperCase()}]` : '';
        const cantItem = p.cantidad || p.quantity || 1;

        return `${cantItem}x ${nombreItem}${versionItem} (${tallaItem})`;
      }).join(' + ');
    }
    return `${item.cantidad || 1}x ${item.productoNombre || 'Camiseta'} (${item.tallaVendida || 'N/A'})`;
  };

  // 🔢 FUNCIÓN AUXILIAR: Contar total de unidades en una transacción
  const getCantidadPrendasItem = (item) => {
    if (item.productos && item.productos.length > 0) {
      return item.productos.reduce((sum, p) => sum + (Number(p.cantidad || p.quantity) || 1), 0);
    }
    return Number(item.cantidad) || 1;
  };

  // 👟 Pares de tacos dentro de una transacción (venta o apartado)
  const getTacosItem = (item) => {
    if (item.productos && item.productos.length > 0) {
      return item.productos.reduce((sum, p) => {
        const nombre = (p.nombre || p.productoNombre || p.descripcionManual || p.busqueda || p.productoObj?.name || '').toLowerCase();
        const tipo = `${p.type || ''} ${p.version || ''} ${p.productoObj?.type || ''}`.toLowerCase();
        const talla = (p.talla || p.tallaVendida || '').toLowerCase();
        const esTaco = tipo.includes('tacos') || nombre.includes('tacos') || talla.includes('us');
        return sum + (esTaco ? (Number(p.cantidad || p.quantity) || 1) : 0);
      }, 0);
    }
    if (!item.isApartado && (item.productoNombre || '').toLowerCase().includes('tacos')) {
      return Number(item.cantidad) || 1;
    }
    return 0;
  };

  // 🧮 Prendas del periodo con la regla de comisión: un apartado cuenta cuando se aparta.
  //    - Ventas normales: cuentan.
  //    - Venta que salió de entregar un apartado (apartadoId): NO cuenta, ya contó el apartado.
  //    - Apartados creados en el periodo (activos o ya entregados): cuentan.
  //    Sin `apartadosCreados` (vista "Todo" o si falló la carga) cada apartado cuenta una sola vez:
  //    activo → como apartado; entregado → por su venta.
  const contarPrendas = (items, apartadosCreados) => {
    const contables = apartadosCreados
      ? [...items.filter(i => !i.isApartado && !i.apartadoId), ...apartadosCreados]
      : items;
    return contables.reduce((acc, item) => ({
      prendas: acc.prendas + getCantidadPrendasItem(item),
      tacos: acc.tacos + getTacosItem(item),
    }), { prendas: 0, tacos: 0 });
  };

  // Columna "Cant." del PDF: la entrega de un apartado de otro periodo sale como 0* (ya contó al apartar)
  const getCantidadFila = (item, idsApartadosCreados) => {
    const cant = getCantidadPrendasItem(item);
    if (!idsApartadosCreados || item.apartadoFuera) return cant;
    const idApartado = item.isApartado ? item._id : item.apartadoId;
    if (!idApartado) return cant; // venta normal
    return idsApartadosCreados.has(String(idApartado)) ? cant : '0*';
  };

  // Apartados creados en el mes que no tienen fila en el reporte (p. ej. se apartaron en diciembre y
  // se entregaron en enero): se agregan como fila para que la columna "Cant." cuadre con el total.
  // Su dinero no se suma aquí (no es caja de este reporte), solo sus prendas.
  const apartadosSinFila = (items, apartadosCreados) => {
    if (!apartadosCreados) return [];
    const conFila = new Set(items.map(i => String(i.isApartado ? i._id : (i.apartadoId || ''))).filter(Boolean));
    return apartadosCreados
      .filter(ap => !conFila.has(String(ap._id)))
      .map(ap => ({
        ...ap,
        isApartado: true,
        apartadoFuera: true,
        nombre: ap.cliente,
        fecha: ap.fechaCreacion,
        sortDate: new Date(ap.fechaCreacion || 0).getTime(),
      }));
  };

  // 📄 EXPORTAR PDF DIARIO
  const exportDailyPDF = async () => {
    const hoyCR = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });

    const dailyCombined = allCombinedHistory.filter(item => {
      const dateString = item.fecha || item.fechaCreacion || item.createdAt;
      if (!dateString) return false;
      const itemDateCR = new Date(dateString).toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });
      return itemDateCR === hoyCR;
    });

    if (dailyCombined.length === 0) {
      return toast.warning(`No hay transacciones registradas hoy (${hoyCR}) para exportar.`);
    }

    // Apartados creados hoy (aunque ya se hayan entregado): salen del mes actual filtrados por día
    let apartadosDeHoy = null;
    try {
      const delMes = await fetchApartadosComision(getCurrentMonthCR());
      apartadosDeHoy = delMes.filter(ap => {
        const f = ap.fechaCreacion || ap.createdAt;
        return f && new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' }) === hoyCR;
      });
    } catch (error) {
      console.error("Error al cargar apartados de hoy:", error);
    }
    const idsApartadosHoy = apartadosDeHoy ? new Set(apartadosDeHoy.map(ap => String(ap._id))) : null;

    const doc = new jsPDF('landscape');
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(33, 33, 33);
    doc.text(`FUTSTORE CR - CORTE DE CAJA DIARIO (${hoyCR})`, 14, 20);

    doc.setFontSize(11);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generado por: ${displayName}`, 14, 28);

    const tableData = dailyCombined.map((item, index) => {
      const cantPrendas = getCantidadFila(item, idsApartadosHoy);
      const dateVal = item.fecha || item.fechaCreacion || item.createdAt;
      return [
        index + 1,
        dateVal ? new Date(dateVal).toLocaleTimeString('es-CR', { timeZone: 'America/Costa_Rica', hour: '2-digit', minute: '2-digit' }) : 'N/A',
        `${item.vendedor || 'General'} ${item.isApartado ? '(APARTADO)' : ''}`,
        item.nombre || item.cliente || 'N/A',
        item.cedula || 'N/A',
        item.numero || item.telefono || 'N/A',
        item.direccionEnvio || 'N/A',
        getResumenPrendas(item),
        cantPrendas,
        `CRC ${(item.isApartado ? item.precioTotal : item.totalPago || 0).toLocaleString()}`,
        item.isApartado ? 'N/A' : `CRC ${(item.costoEnvio || 0).toLocaleString()}`,
        `CRC ${(item.isApartado ? item.abono : item.montoTotal || 0).toLocaleString()}`
      ];
    });

    autoTable(doc, {
      startY: 35,
      head: [['#', 'Hora', 'Vendedor', 'Cliente', 'Cedula', 'Telefono', 'Dirección', 'Detalle Prendas', 'Cant.', 'Prendas (CRC)', 'Envio (CRC)', 'Caja (CRC)']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [0, 0, 0], textColor: [34, 211, 238], fontStyle: 'bold', fontSize: 8 },
      bodyStyles: { fontSize: 7, textColor: [30, 30, 30] },
      alternateRowStyles: { fillColor: [245, 245, 245] },
      margin: { horizontal: 10 },
      columnStyles: { 6: { cellWidth: 35 } }
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    const { prendas: totalChemas } = contarPrendas(dailyCombined, apartadosDeHoy);
    const granTotal = dailyCombined.reduce((sum, item) => sum + (Number(item.isApartado ? item.abono : item.montoTotal) || 0), 0);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(`Total Prendas Movidas Hoy: ${totalChemas} unds`, 14, finalY);
    doc.text(`Gran Total Entrado en Caja Hoy: CRC ${granTotal.toLocaleString()}`, 14, finalY + 6);
    if (idsApartadosHoy && tableData.some(fila => fila[8] === '0*')) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text('* Entrega de un apartado hecho otro día: sus prendas ya contaron cuando se apartó.', 14, finalY + 12);
    }

    doc.save(`Corte_Diario_${hoyCR}.pdf`);
    toast.success("📄 PDF Diario exportado correctamente");
  };

  // 📄 EXPORTAR PDF MENSUAL (Respeta el mes seleccionado)
  const exportMonthlyPDF = () => {
    if (!combinedHistory || combinedHistory.length === 0) {
      return toast.warning("No hay transacciones registradas en este periodo para exportar.");
    }
    if (cargandoApartadosMes) {
      return toast.warning("Todavía se están cargando los apartados del mes. Intenta de nuevo en unos segundos.");
    }

    const doc = new jsPDF('landscape');
    const labelPeriodo = selectedMonth === 'ALL' 
      ? 'HISTORIAL COMPLETO' 
      : new Date(`${selectedMonth}-15T12:00:00`).toLocaleString('es-ES', { month: 'long', year: 'numeric' }).toUpperCase();

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(33, 33, 33);
    doc.text(`FUTSTORE CR - REPORTE MENSUAL DE CAJA (${labelPeriodo})`, 14, 20);

    doc.setFontSize(11);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generado por: ${displayName}`, 14, 28);

    const filasMes = [...combinedHistory, ...apartadosSinFila(combinedHistory, apartadosDelMes)]
      .sort((a, b) => b.sortDate - a.sortDate);

    const tableData = filasMes.map((item, index) => {
      if (item.apartadoFuera) {
        const dateVal = item.fechaCreacion;
        return [
          index + 1,
          dateVal ? new Date(dateVal).toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' }) : 'N/A',
          `${item.vendedor || 'General'} (APARTADO ENTREGADO)`,
          item.cliente || 'N/A',
          item.cedula || 'N/A',
          item.telefono || 'N/A',
          'N/A',
          getResumenPrendas(item),
          getCantidadPrendasItem(item),
          'N/A',
          'N/A',
          '**',
        ];
      }
      const cantPrendas = getCantidadFila(item, idsApartadosDelMes);
      const dateVal = item.fecha || item.fechaCreacion || item.createdAt;
      return [
        index + 1,
        dateVal ? new Date(dateVal).toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' }) : 'N/A',
        `${item.vendedor || 'General'} ${item.isApartado ? '(APARTADO)' : ''}`,
        item.nombre || item.cliente || 'N/A',
        item.cedula || 'N/A',
        item.numero || item.telefono || 'N/A',
        item.direccionEnvio || 'N/A',
        getResumenPrendas(item),
        cantPrendas,
        `CRC ${(item.isApartado ? item.precioTotal : item.totalPago || 0).toLocaleString()}`,
        item.isApartado ? 'N/A' : `CRC ${(item.costoEnvio || 0).toLocaleString()}`,
        `CRC ${(item.isApartado ? item.abono : item.montoTotal || 0).toLocaleString()}`
      ];
    });

    autoTable(doc, {
      startY: 35,
      head: [['#', 'Fecha', 'Vendedor', 'Cliente', 'Cedula', 'Telefono', 'Dirección', 'Detalle Prendas', 'Cant.', 'Prendas (CRC)', 'Envio (CRC)', 'Caja (CRC)']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [0, 0, 0], textColor: [34, 211, 238], fontStyle: 'bold', fontSize: 8 },
      bodyStyles: { fontSize: 7, textColor: [30, 30, 30] },
      alternateRowStyles: { fillColor: [245, 245, 245] },
      margin: { horizontal: 10 },
      columnStyles: { 6: { cellWidth: 35 } }
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    const { prendas: totalChemasMes } = contarPrendas(combinedHistory, apartadosDelMes);
    const granTotalMes = combinedHistory.reduce((sum, item) => sum + (Number(item.isApartado ? item.abono : item.montoTotal) || 0), 0);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(`Total Prendas Movidas en el Mes: ${totalChemasMes} unds`, 14, finalY);
    doc.text(`Ingreso Bruto Total Mensual (Caja): CRC ${granTotalMes.toLocaleString()}`, 14, finalY + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    let notaY = finalY + 12;
    if (tableData.some(fila => fila[8] === '0*')) {
      doc.text('* Apartado de otro mes (o su entrega): sus prendas ya contaron en el mes en que se apartó.', 14, notaY);
      notaY += 5;
    }
    if (tableData.some(fila => fila[11] === '**')) {
      doc.text('** Apartado de este mes que ya se entregó en otro mes: sus prendas cuentan aquí; su dinero entró con la entrega.', 14, notaY);
    }

    doc.save(`Reporte_Mensual_Caja_${labelPeriodo.replace(/\s+/g, '_')}.pdf`);
    toast.success("📄 PDF Mensual exportado correctamente");
  };

  // 🏆 LÓGICA EXACTA DE TOTALES DEL MES SELECCIONADO (SIN MEZCLAR MESES PASADOS)
  const ventasDelPeriodo = combinedHistory.filter(i => !i.isApartado);
  const apartadosDelPeriodo = combinedHistory.filter(i => i.isApartado);

  const totalDineroEnvios = ventasDelPeriodo.reduce((sum, item) => sum + (Number(item.costoEnvio) || 0), 0);
  const totalAbonosActivos = apartadosDelPeriodo.reduce((sum, ap) => sum + (Number(ap.abono) || 0), 0);
  const totalVentasDirectas = ventasDelPeriodo.reduce((sum, item) => sum + (Number(item.montoTotal) || 0), 0);
  const granTotalCaja = totalVentasDirectas + totalAbonosActivos;

  // Mismas reglas que el panel de Ventas: un apartado cuenta cuando se aparta, no cuando se entrega
  const { prendas: countPrendasGlobal, tacos: countTacos } = contarPrendas(combinedHistory, apartadosDelMes);

  const countChemas = Math.max(0, countPrendasGlobal - countTacos);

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

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
            {/* 📅 SELECTOR DE MES AUTOMÁTICO */}
            <div className="flex items-center gap-2 bg-black border border-gray-700 px-3 py-2 rounded-xl">
              <span className="text-[10px] text-gray-400 font-black uppercase tracking-wider">Mes:</span>
              <input
                type="month"
                value={selectedMonth === 'ALL' ? '' : selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthCR())}
                className="bg-transparent text-[#22D3EE] font-black text-xs outline-none cursor-pointer"
              />
              <button
                onClick={() => setSelectedMonth(selectedMonth === 'ALL' ? getCurrentMonthCR() : 'ALL')}
                className={`text-[10px] px-2 py-1 rounded font-black uppercase transition cursor-pointer ${
                  selectedMonth === 'ALL' ? 'bg-[#22D3EE] text-black' : 'bg-zinc-800 text-gray-400 hover:text-white'
                }`}
                title="Ver todos los meses o solo el mes actual"
              >
                {selectedMonth === 'ALL' ? 'Viendo Todo' : 'Ver Todo'}
              </button>
            </div>

            <button 
              onClick={exportDailyPDF}
              className="px-4 py-3 bg-white hover:bg-gray-200 text-black font-black rounded-xl transition shadow-lg flex items-center gap-2 text-xs uppercase tracking-widest cursor-pointer"
            >
              <FaFilePdf size={14} /> PDF Diario 
            </button>

            <button 
              onClick={exportMonthlyPDF}
              className="px-4 py-3 bg-white hover:bg-gray-200 text-black font-black rounded-xl transition shadow-lg flex items-center gap-2 text-xs uppercase tracking-widest cursor-pointer"
            >
              <FaFilePdf size={14} /> PDF Mensual 
            </button>
          </div>
        </div>

        <div className="border-b border-gray-800 pb-6 mb-8 flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
          <div>
            <h1 className="text-3xl font-black italic uppercase text-[#22D3EE] flex items-center gap-3 tracking-tighter">
              <FaCalendarAlt /> Historial y Reportes de Caja
            </h1>
            <p className="text-gray-400 text-xs mt-1">
              Mostrando corte automático del periodo: <strong className="text-white uppercase">{selectedMonth === 'ALL' ? 'Todos los meses' : selectedMonth}</strong> (Se reinicia automáticamente el 1° de cada mes).
            </p>
          </div>
        </div>

        {/* 🏆 ENCABEZADO DE TARJETAS */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
          <div className="bg-[#0a0a0a] border border-gray-800 p-5 rounded-2xl shadow-lg">
            <span className="text-[10px] text-gray-500 uppercase font-black tracking-widest block flex items-center gap-1.5 mb-1">
              <FaCashRegister className="text-gray-400"/> Movimientos
            </span>
            <span className="text-2xl font-black text-white">{combinedHistory.length} <span className="text-xs font-normal text-gray-500">reg.</span></span>
          </div>

          <div className="bg-[#0a0a0a] border border-gray-800 p-5 rounded-2xl shadow-lg">
            <span className="text-[10px] text-gray-500 uppercase font-black tracking-widest block flex items-center gap-1.5 mb-1">
              <FaTshirt className="text-[#22D3EE]"/> Chemas
            </span>
            <span className="text-2xl font-black text-[#22D3EE]">{countChemas} <span className="text-xs font-normal text-gray-500">unds</span></span>
          </div>

          <div className="bg-[#0a0a0a] border border-gray-800 p-5 rounded-2xl shadow-lg">
            <span className="text-[10px] text-gray-500 uppercase font-black tracking-widest block flex items-center gap-1.5 mb-1">
              <span className="text-gray-300">👟</span> Tacos
            </span>
            <span className="text-2xl font-black text-gray-300">{countTacos} <span className="text-xs font-normal text-gray-500">prs</span></span>
          </div>

          <div className="bg-[#0a0a0a] border border-gray-800 p-5 rounded-2xl shadow-lg">
            <span className="text-[10px] text-gray-500 uppercase font-black tracking-widest block flex items-center gap-1.5 mb-1">
              <FaTruck className="text-cyan-400"/> Envíos
            </span>
            <span className="text-2xl font-black text-cyan-400">₡{totalDineroEnvios.toLocaleString()}</span>
          </div>

          <div className="bg-[#111] border border-green-500/50 p-5 rounded-2xl shadow-[0_0_20px_rgba(34,197,94,0.1)] col-span-2 md:col-span-1">
            <span className="text-[10px] text-green-400 uppercase font-black tracking-widest block flex items-center gap-1.5 mb-1">
              <FaMoneyBillWave /> Total Caja
            </span>
            <span className="text-2xl md:text-3xl font-black text-green-500">₡{granTotalCaja.toLocaleString()}</span>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-20 text-gray-500 font-bold uppercase tracking-widest text-xs animate-pulse">
            Cargando registros...
          </div>
        ) : combinedHistory.length === 0 ? (
          <div className="text-center py-20 bg-[#111] rounded-2xl border border-dashed border-gray-800 text-gray-500 text-sm font-bold uppercase">
            No se encontraron ingresos registrados en este mes ({selectedMonth}).
          </div>
        ) : (
          <div className="bg-[#0a0a0a] border border-gray-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#111] border-b border-gray-800 text-gray-400 uppercase font-black tracking-wider text-[10px]">
                  <tr>
                    <th className="p-4">Fecha / Vendedor</th>
                    <th className="p-4">Cliente / Cédula / Tel</th>
                    <th className="p-4">Dirección</th>
                    <th className="p-4">Detalle Prendas</th>
                    <th className="p-4 text-center">Cant.</th>
                    <th className="p-4 text-right">Prendas</th>
                    <th className="p-4 text-right">Envío</th>
                    <th className="p-4 text-right">Total (Caja)</th>
                    <th className="p-4 text-center">Acción</th> 
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/60 font-medium">
                  {combinedHistory.map((item) => {
                    const itemId = item._id || item.id;
                    const isApartado = item.isApartado;
                    const isWebSale = (item.vendedor || '').toLowerCase().includes('web');
                    const dateString = item.fecha || item.fechaCreacion || item.createdAt;
                    const cantPrendas = getCantidadPrendasItem(item);

                    return (
                      <tr key={itemId} className="hover:bg-zinc-900/40 transition">
                        <td className="p-4">
                          <span className="font-bold text-white block">
                            {dateString ? new Date(dateString).toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' }) : 'N/A'}
                          </span>
                          <span className="text-[10px] text-[#22D3EE] font-black uppercase tracking-widest flex items-center gap-1">
                            {isWebSale && <FaGlobe size={10} className="text-cyan-400" />}
                            {item.vendedor}
                          </span>
                          {isApartado && (
                            <span className="text-[9px] bg-zinc-500/20 text-zinc-400 px-1.5 py-0.5 rounded border border-zinc-500/30 mt-1 inline-block font-black uppercase tracking-wider">
                              APARTADO
                            </span>
                          )}
                        </td>
                        <td className="p-4 min-w-[140px]">
                          <span className="font-bold text-gray-200 block uppercase">{item.nombre || item.cliente}</span>
                          <span className="text-[10px] text-gray-500 font-mono">ID: {item.cedula} | Tel: {item.numero || item.telefono}</span>
                        </td>
                        
                        <td className="p-4">
                          <div className="flex items-start gap-1">
                            {item.direccionEnvio ? <FaMapMarkerAlt className="text-gray-500 mt-0.5 shrink-0" size={10} /> : null}
                            <span className="text-[10px] text-gray-400 block max-w-[140px] truncate" title={item.direccionEnvio || 'No requiere'}>
                              {item.direccionEnvio || 'No requiere'}
                            </span>
                          </div>
                        </td>

                        <td className="p-4 max-w-[240px]">
                          <span className="font-black text-white uppercase block leading-snug">
                            {getResumenPrendas(item)}
                          </span>
                        </td>
                        <td className="p-4 text-center font-black text-white text-sm">
                          {cantPrendas}
                        </td>
                        <td className="p-4 text-right font-bold text-gray-300">
                          ₡{(isApartado ? item.precioTotal : item.totalPago)?.toLocaleString()}
                          {isApartado && <span className="block text-[9px] text-gray-500 font-normal">Valor Total</span>}
                        </td>
                        <td className="p-4 text-right font-bold text-cyan-400">
                          {isApartado ? 'N/A' : `₡${(item.costoEnvio || 0).toLocaleString()}`}
                        </td>
                        <td className="p-4 text-right font-black text-green-500 text-sm">
                          ₡{(isApartado ? item.abono : item.montoTotal)?.toLocaleString()}
                          {isApartado && <span className="block text-[9px] text-green-400/70 font-black uppercase tracking-wider">Abono</span>}
                        </td>
                        
                        <td className="p-4 text-center">
                          {isApartado ? (
                            <span className="text-[9px] text-gray-500 font-bold uppercase cursor-default block" title="Los apartados se gestionan en el Tablero de Apartados">En Tablero</span>
                          ) : (
                            <button
                              onClick={() => setSaleToDelete(item)}
                              className="p-2 bg-red-600/10 text-red-400 hover:bg-red-600 hover:text-white rounded-xl transition cursor-pointer"
                              title="Eliminar venta"
                            >
                              <FaTrash size={12} />
                            </button>
                          )}
                        </td>

                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>

      <ConfirmDialog
        open={Boolean(saleToDelete)}
        title="Eliminar venta"
        subtitle="Esta acción no se puede deshacer"
        message="La venta se quitará del reporte y los productos de inventario se devolverán al stock."
        loading={deletingSale}
        onClose={() => !deletingSale && setSaleToDelete(null)}
        onConfirm={handleDeleteSale}
        details={saleToDelete && (
          <div className="overflow-hidden rounded-2xl border border-zinc-200">
            <div className="flex items-center justify-between bg-zinc-50 px-4 py-2.5">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">Cliente</span>
              <span className="truncate pl-3 text-sm font-bold text-zinc-900">{saleToDelete.nombre || 'Sin nombre'}</span>
            </div>
            <div className="space-y-1 px-4 py-3">
              <p className="line-clamp-2 text-xs font-bold uppercase text-zinc-700">{getResumenPrendas(saleToDelete)}</p>
              <p className="text-[11px] text-zinc-500">
                {new Date(saleToDelete.fecha || saleToDelete.createdAt).toLocaleDateString('es-CR', { day: '2-digit', month: 'short', year: 'numeric' })}
                {saleToDelete.vendedor ? ` · ${saleToDelete.vendedor}` : ''}
              </p>
            </div>
            <div className="flex items-end justify-between border-t border-zinc-100 px-4 py-3">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">Total</span>
              <span className="font-display text-2xl tracking-wide text-red-600">₡{Number(saleToDelete.montoTotal || 0).toLocaleString()}</span>
            </div>
          </div>
        )}
      />

      <Footer />
    </div>
  );
}
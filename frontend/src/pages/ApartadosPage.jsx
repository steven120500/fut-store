import { cld } from "../utils/cloudinary";
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  FaPlus, FaArrowRight, FaCheck, FaBoxOpen, FaTruck, FaStore, 
  FaImage, FaSearch, FaUserTie, FaTrash, FaChevronDown, FaChevronUp, FaFilePdf, FaTags, FaArrowLeft, FaExclamationTriangle
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import NewApartadoModal from '../components/NewApartadoModal'; 
import RestockBoard from '../components/RestockBoard'; 
import { NOMBRES_VENDEDORES, vendedorDeUsuario } from '../utils/vendedores';

const API_BASE = "https://fut-store.onrender.com";

// Lee la foto, la reduce (máx. 1200px) y la pasa a JPEG liviano antes de enviarla:
// de varios MB a ~150-300 KB. El servidor la sube a Cloudinary y guarda solo la URL.
const MAX_LADO = 1200;
const leerComoDataURL = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

const getBase64 = async (file) => {
  if (!file) return null;
  if (typeof file === 'string') return file;
  const original = await leerComoDataURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = original;
    });
    const escala = Math.min(1, MAX_LADO / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // fondo blanco para PNG con transparencia
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return original; // formato que el navegador no sabe dibujar (p. ej. HEIC): se manda tal cual
  }
};

// Para el PDF: convierte una URL (Cloudinary, WebP, etc.) en JPEG data URL que jsPDF sí incrusta.
const urlAJpeg = async (src) => {
  if (!src || typeof src !== 'string') return null;
  if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/png')) return src;
  try {
    const res = await fetch(cld(src, 'detail'));
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const escala = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
};

export default function ApartadosPage({ user }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('apartados'); 

  const [apartados, setApartados] = useState([]);
  const [showAddModal, setShowAddModal] = useState(false);
  // Evita apartados duplicados por doble clic (ya pasó: dos iguales con 2 s de diferencia y dos abonos)
  const [guardandoApartado, setGuardandoApartado] = useState(false);
  const guardandoRef = useRef(false);
  const [showDeliverModal, setShowDeliverModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [apartadoSeleccionado, setApartadoSeleccionado] = useState(null);
  const [apartadoToDelete, setApartadoToDelete] = useState(null);
  const [isExporting, setIsExporting] = useState(false);

  const [filtroBusqueda, setFiltroBusqueda] = useState('');
  const [productosStock, setProductosStock] = useState([]);
  const [activeDropdownIndex, setActiveDropdownIndex] = useState(null); 
  const searchRef = useRef(null);

  const [showEmployeeDropdown, setShowEmployeeDropdown] = useState(false);
  const employeeDropdownRef = useRef(null);
  const listaEmpleados = NOMBRES_VENDEDORES;

  // Vendedor por defecto = el usuario logueado, con el mismo nombre oficial que usa el ranking
  const currentUser = vendedorDeUsuario(user);

  const [form, setForm] = useState({
    vendedor: currentUser, 
    cliente: '',
    cedula: '',
    telefono: '',
    abono: '',
    requiereEnvio: false,
    direccionEnvio: '',
    costoEnvio: 0,
    productos: [
      {
        id: Date.now(),
        tipoPedido: 'stock', 
        busqueda: '',
        productoObj: null, 
        descripcionManual: '',
        nombreCamiseta: '', 
        numeroCamiseta: '', 
        version: 'Player', 
        parches: '', 
        talla: 'L',
        cantidad: 1,
        precioItem: '',
        type: '',
        imagen1: null,
        imagen2: null,
        previewImg1: null,
        previewImg2: null 
      }
    ]
  });

  const [buscandoCedula, setBuscandoCedula] = useState(false); 

  useEffect(() => {
    const fetchApartados = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/apartados`);
        if (res.ok) {
          const data = await res.json();
          setApartados(data);
        }
      } catch (error) {
        console.error("Error al cargar apartados", error);
      }
    };
    fetchApartados();
  }, []);

  useEffect(() => {
    const fetchProductos = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/products/all-pos`);
        if (res.ok) {
          const data = await res.json();
          let listaProductos = Array.isArray(data) ? data : (data.items || data.products || data.data || []);
          setProductosStock(listaProductos);
        }
      } catch (error) {
        console.error("Error al cargar stock", error);
        setProductosStock([]);
      }
    };
    fetchProductos();
  }, []);

  const handleCedulaChange = async (e) => {
    const cedulaInput = e.target.value;
    setForm(prev => ({ ...prev, cedula: cedulaInput }));

    const cleanCedula = cedulaInput.replace(/\D/g, '');
    if (cleanCedula.length === 9) {
      setBuscandoCedula(true);
      try {
        const response = await fetch(`https://api.hacienda.go.cr/fe/ae?identificacion=${cleanCedula}`);
        if (response.ok) {
          const data = await response.json();
          if (data && data.nombre) {
            setForm(prev => ({ ...prev, cliente: data.nombre }));
            toast.success("Cliente encontrado en el registro");
          }
        }
      } catch (error) {
        console.log("No se pudo conectar al TSE o cliente no encontrado.");
      } finally {
        setBuscandoCedula(false);
      }
    }
  };

  const calcularTotalPedido = () => {
    const subtotal = form.productos.reduce((sum, prod) => sum + (Number(prod.precioItem) * Number(prod.cantidad || 1)), 0);
    const envio = form.requiereEnvio ? (Number(form.costoEnvio) || 0) : 0;
    return subtotal + envio;
  };

  const totalCalculado = calcularTotalPedido();
  const faltanteCalculado = totalCalculado - Number(form.abono);

  const agregarOtraChema = () => {
    setForm({
      ...form,
      productos: [...form.productos, { 
        id: Date.now(), tipoPedido: 'stock', busqueda: '', productoObj: null, 
        descripcionManual: '', nombreCamiseta: '', numeroCamiseta: '', version: 'Player', 
        parches: '', talla: 'L', cantidad: 1, precioItem: '', type: '', 
        imagen1: null, imagen2: null, previewImg1: null, previewImg2: null 
      }]
    });
  };

  const eliminarChema = (index) => {
    const nuevos = form.productos.filter((_, i) => i !== index);
    setForm({ ...form, productos: nuevos });
  };

  const actualizarProducto = (index, campo, valor) => {
    const nuevos = [...form.productos];
    nuevos[index][campo] = valor;
    if (campo === 'busqueda' && nuevos[index].productoObj) {
      nuevos[index].productoObj = null;
      nuevos[index].type = '';
    }
    setForm({ ...form, productos: nuevos });
  };

  const seleccionarProductoDelStock = (index, itemCat) => {
    const nuevos = [...form.productos];
    const precioFinal = itemCat.discountPrice ? itemCat.discountPrice : (itemCat.price || 15000);

    let tallasDisponibles = itemCat.stock ? Object.keys(itemCat.stock).filter(k => Number(itemCat.stock[k]) > 0) : [];
    let tallaAUsar = tallasDisponibles.length > 0 ? tallasDisponibles[0] : (nuevos[index].talla || 'L');

    nuevos[index].productoObj = itemCat;
    nuevos[index].busqueda = itemCat.name;
    nuevos[index].precioItem = precioFinal * (Number(nuevos[index].cantidad) || 1);
    nuevos[index].talla = tallaAUsar;
    nuevos[index].type = itemCat.type || 'Camiseta';

    setForm({ ...form, productos: nuevos });
    setActiveDropdownIndex(null);
  };

  const handleImageChange = (e, index, imgNumber) => {
    const file = e.target.files[0];
    if (file) {
      const nuevos = [...form.productos];
      nuevos[index][`imagen${imgNumber}`] = file;
      nuevos[index][`previewImg${imgNumber}`] = URL.createObjectURL(file);
      setForm({ ...form, productos: nuevos });
    }
  };

  const handleCrearApartado = async (e) => {
    e.preventDefault();
    if (!form.vendedor) return toast.warning("Debes asignar un vendedor a la venta");
    if (Number(form.abono) > totalCalculado) return toast.warning("El abono no puede ser mayor al precio total");
    if (guardandoRef.current) return;
    guardandoRef.current = true;
    setGuardandoApartado(true);

    try {
      const productosProcesados = await Promise.all(form.productos.map(async (prod) => {
        let b64_1 = null;
        let b64_2 = null;

        if (prod.tipoPedido === 'nuevo') {
          if (prod.imagen1) b64_1 = await getBase64(prod.imagen1);
          if (prod.imagen2) b64_2 = await getBase64(prod.imagen2);
        } else {
          b64_1 = prod.productoObj?.images?.[0]?.url || prod.productoObj?.imageSrc || null;
        }

        return {
          ...prod,
          imagen1: b64_1,
          imagen2: b64_2,
          previewImg1: null, 
          previewImg2: null
        };
      }));

      const portada1 = productosProcesados[0]?.imagen1 || null;
      const portada2 = productosProcesados[0]?.imagen2 || null;

      const payload = {
        vendedor: form.vendedor,
        cliente: form.cliente,
        cedula: form.cedula,
        telefono: form.telefono,
        productos: productosProcesados,
        precioTotal: totalCalculado,
        abono: Number(form.abono),
        faltante: faltanteCalculado,
        costoEnvio: form.requiereEnvio ? Number(form.costoEnvio) : 0,
        direccionEnvio: form.requiereEnvio ? form.direccionEnvio : '',
        imagen: portada1,
        imagen2: portada2 
      };

      const res = await fetch(`${API_BASE}/api/apartados`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setApartados([...apartados, data.apartado]);
        setShowAddModal(false);
        // Mostrar el tablero donde quedó: Apartados si todo es de stock, Pedidos si hay algo por encargo
        setActiveTab(productosProcesados.some(p => p.tipoPedido !== 'stock') ? 'pedidos' : 'apartados');
        toast.success(`Apartado creado a nombre de ${form.vendedor}. Abono de ₡${Number(form.abono).toLocaleString()} registrado.`);
        const avisos = (data?.stockWarnings || []);
        if (avisos.length) {
          toast.warning(`Ojo: no se descontó stock de ${avisos.map((a) => `${a.nombre} (${a.talla})`).join(", ")}. Revisa ese inventario.`, { autoClose: 8000 });
        }

        setForm({ 
          vendedor: currentUser, cliente: '', cedula: '', telefono: '', abono: '',
          requiereEnvio: false, direccionEnvio: '', costoEnvio: 0,
          productos: [{ 
            id: Date.now(), tipoPedido: 'stock', busqueda: '', productoObj: null, 
            descripcionManual: '', nombreCamiseta: '', numeroCamiseta: '', version: 'Player', 
            parches: '', talla: 'L', cantidad: 1, precioItem: '', type: '',
            imagen1: null, imagen2: null, previewImg1: null, previewImg2: null 
          }] 
        });
      } else {
        toast.error(data.error || "Error al guardar en el servidor.");
      }
    } catch (error) {
      console.error(error);
      toast.error("Error de conexión");
    } finally {
      guardandoRef.current = false;
      setGuardandoApartado(false);
    }
  };

  // 🔥 MAGIA: ENVIAR RE-STOCK DIRECTO AL TABLERO CON LAS FOTOS DEL CATÁLOGO YA INCLUIDAS
  const handleCrearRestockAlTablero = async (pedidoList) => {
    try {
      let productosProcesados = [];
      for (const item of pedidoList) {
        for (const [talla, cantidad] of Object.entries(item.tallasPedidas)) {
          if (cantidad > 0) {
            
            productosProcesados.push({
              tipoPedido: 'nuevo', 
              descripcionManual: item.name,
              talla: talla,
              cantidad: Number(cantidad),
              version: item.type || 'Fan',
              // Recibe las imágenes tal cual como vienen (son URLs)
              imagen1: item.imagen1 || null,
              imagen2: item.imagen2 || null,
              precioItem: 0,
              nombreCamiseta: item.nombreCamiseta || '',
              numeroCamiseta: item.numeroCamiseta || '',
              parches: item.parches || ''
            });
          }
        }
      }

      if(productosProcesados.length === 0) {
        toast.warning("No asignaste cantidades para encargar.");
        return false;
      }

      const payload = {
        vendedor: currentUser,
        cliente: 'FUTSTORE RE-STOCK', 
        cedula: '000000000',
        telefono: 'N/A',
        productos: productosProcesados,
        precioTotal: 0,
        abono: 0,
        faltante: 0,
        costoEnvio: 0,
        direccionEnvio: '',
        // Asignamos la portada del pedido
        imagen: productosProcesados[0]?.imagen1 || null,
        imagen2: productosProcesados[0]?.imagen2 || null
      };

      const res = await fetch(`${API_BASE}/api/apartados`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const data = await res.json();
        setApartados([...apartados, data.apartado]);
        toast.success("¡Tarjeta de Re-Stock creada exitosamente en el tablero!");
        setActiveTab('pedidos'); 
        return true; 
      } else {
        toast.error("Error al crear la tarjeta en el servidor");
        return false;
      }
    } catch (error) {
      console.error(error);
      toast.error("Error de conexión al guardar");
      return false;
    }
  };

  const moverApartado = async (id, nuevoEstado) => {
    const previo = apartados;
    setApartados(prev => prev.map(ap => (ap._id === id || ap.id === id) ? { ...ap, estado: nuevoEstado } : ap));
    try {
      const res = await fetch(`${API_BASE}/api/apartados/${id}/estado`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado: nuevoEstado })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "No se pudo cambiar el estado");
      }
    } catch (error) {
      console.error("Error cambiando estado", error);
      setApartados(previo); // revertir: la pantalla nunca muestra algo que no se guardó
      toast.error(error.message || "No se pudo cambiar el estado");
    }
  };

  const confirmarBorrado = (id) => {
    setApartadoToDelete(id);
    setShowDeleteModal(true);
  };

  const ejecutarBorrado = async () => {
    if (!apartadoToDelete) return;
    const id = apartadoToDelete;
    const previo = apartados;
    setApartados(prev => prev.filter(ap => (ap._id !== id && ap.id !== id)));
    setShowDeleteModal(false);
    setApartadoToDelete(null);

    try {
      const res = await fetch(`${API_BASE}/api/apartados/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error en servidor");
      toast.success(
        data.stockDevuelto > 0
          ? `Apartado eliminado. Se devolvieron ${data.stockDevuelto} producto(s) al stock.`
          : "Apartado eliminado."
      );
    } catch (error) {
      console.error("Error eliminando", error);
      setApartados(previo); // revertir si el servidor no lo eliminó
      toast.error(error.message || "Hubo un problema al eliminar.");
    }
  };

  const confirmarEntrega = (apartado) => { setApartadoSeleccionado(apartado); setShowDeliverModal(true); };

  const ejecutarEntrega = async () => {
    const id = apartadoSeleccionado._id || apartadoSeleccionado.id;
    try {
      const res = await fetch(`${API_BASE}/api/apartados/${id}/entregar`, { method: 'POST' });
      if (res.ok) {
        setApartados(prev => prev.filter(item => (item._id !== id && item.id !== id)));
        setShowDeliverModal(false);
        setApartadoSeleccionado(null);
        toast.success(`¡Entregado exitosamente! Ganancia sumada a Chemas.`);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Error al procesar la entrega en el servidor.");
      }
    } catch (error) {
      console.error(error);
      toast.error("Error de conexión al entregar.");
    }
  };

  const contarArticulos = (apartadosArr) => {
    let chemas = 0;
    let tacos = 0;
    
    apartadosArr.forEach(ap => {
      (ap.productos || []).forEach(p => {
        const tipo = (p.type || '').toLowerCase();
        const nombre = (p.nombre || p.busqueda || p.descripcionManual || '').toLowerCase();
        const version = (p.version || '').toLowerCase();
        const talla = (p.talla || '').toLowerCase();
        
        const cant = Number(p.cantidad) || 1;

        if (tipo.includes('tacos') || nombre.includes('tacos') || version.includes('tacos') || talla.includes('us')) {
          tacos += cant;
        } else {
          chemas += cant;
        }
      });
    });
    
    return { chemas, tacos };
  };

  const generarPDFPedidos = async () => {
    if (pendientes.length === 0) {
      return toast.warning("No hay pedidos pendientes para exportar.");
    }

    const hayPedidosEspeciales = pendientes.some(ap => ap.productos.some(prod => prod.tipoPedido === 'nuevo'));
    if (!hayPedidosEspeciales) {
      return toast.warning("No hay 'Pedidos Especiales' en estado pendiente. (Las de stock no se exportan)");
    }

    setIsExporting(true);
    toast.info("Generando PDF, por favor espera...", { autoClose: 2000 });

    try {
      const productosAplanados = [];
      for (const ap of pendientes) {
        for (const prod of ap.productos) {

          if (prod.tipoPedido === 'stock') continue; 

          let genero = "Men";
          const versionLower = prod.version?.toLowerCase() || '';
          const tallaLower = prod.talla?.toLowerCase() || '';
          const tipoLower = (prod.type || '').toLowerCase();
          
          const isTaco = versionLower.includes('tacos') || tallaLower.includes('us') || tipoLower.includes('tacos');

          if (isTaco) genero = "Calzado";
          else if (versionLower.includes("mujer")) genero = "Women";
          else if (versionLower.includes("niño") || versionLower.includes("kid")) genero = "Kids";

          productosAplanados.push({
            imagen1: prod.imagen1 || ap.imagen, 
            imagen2: prod.imagen2 || ap.imagen2,
            nombre: prod.descripcionManual,
            genero: genero,
            version: prod.version || 'Fan',
            talla: prod.talla,
            dorsalNombre: prod.nombreCamiseta || '',
            dorsalNumero: prod.numeroCamiseta ? `#${prod.numeroCamiseta}` : '',
            parches: prod.parches || '',
            unidades: prod.cantidad
          });
        }
      }

      // Las fotos ahora son URLs: se descargan y pasan a JPEG antes de armar el PDF
      await Promise.all(productosAplanados.map(async (p) => {
        [p.imagen1, p.imagen2] = await Promise.all([urlAJpeg(p.imagen1), urlAJpeg(p.imagen2)]);
      }));

      const doc = new jsPDF('landscape');
      const pageWidth = doc.internal.pageSize.getWidth();

      doc.setFillColor(17, 17, 17);
      doc.rect(0, 0, pageWidth, 42, 'F');

      doc.setFillColor(34, 211, 238); 
      doc.rect(0, 42, pageWidth, 3, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(20);
      doc.text("FUTSTORE CR - PEDIDOS ESPECIALES (PROVEEDOR)", 14, 20);

      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(200, 200, 200);
      doc.text(`Fecha de emisión: ${new Date().toLocaleDateString('es-CR')}`, 14, 30);

      const rows = productosAplanados.map(p => [
        { content: '', imagen1: p.imagen1, imagen2: p.imagen2 }, 
        p.nombre,
        p.genero,
        p.version,
        p.talla,
        p.dorsalNombre,
        p.dorsalNumero,
        p.parches,
        p.unidades
      ]);

      autoTable(doc, {
        startY: 55,
        head: [['Fotos', 'Nombre Producto', 'Categoria', 'Versión', 'Talla', 'Dorsal Nombre', 'Dorsal Numero', 'Parche', 'Unidades']],
        body: rows,
        theme: 'grid',
        headStyles: { 
          fillColor: [17, 17, 17], textColor: [34, 211, 238], halign: 'center', valign: 'middle', 
          fontStyle: 'bold', fontSize: 9
        },
        bodyStyles: { 
          textColor: [30, 30, 30], halign: 'center', valign: 'middle', fontSize: 8
        },
        alternateRowStyles: { fillColor: [245, 245, 245] },
        columnStyles: { 0: { cellWidth: 50, minCellHeight: 35 }, 1: { cellWidth: 40 } }, 

        didDrawCell: function (data) {
          if (data.column.index === 0 && data.cell.section === 'body') {
            const rawCell = data.cell.raw || {};
            const imagen1 = rawCell.imagen1;
            const imagen2 = rawCell.imagen2;
            const padding = 2;
            const x = data.cell.x;
            const y = data.cell.y;

            if (imagen1 && imagen2) {
              const w = (data.cell.width - padding * 3) / 2;
              const h = data.cell.height - (padding * 2);
              try {
                const format1 = imagen1.startsWith('data:image/png') ? 'PNG' : 'JPEG';
                doc.addImage(imagen1, format1, x + padding, y + padding, w, h);
                const format2 = imagen2.startsWith('data:image/png') ? 'PNG' : 'JPEG';
                doc.addImage(imagen2, format2, x + (padding * 2) + w, y + padding, w, h);
              } catch(e) { doc.text("Error Img", x + 5, y + 15); }
            } else if (imagen1) {
              const w = data.cell.width - (padding * 2);
              const h = data.cell.height - (padding * 2);
              try {
                const format = imagen1.startsWith('data:image/png') ? 'PNG' : 'JPEG';
                doc.addImage(imagen1, format, x + padding, y + padding, w, h);
              } catch(e) { doc.text("Error Img", x + 5, y + 15); }
            } else {
              doc.text("Sin foto", x + 15, y + 15);
            }
          }
        }
      });

      const finalY = doc.lastAutoTable.finalY + 15;
      const totalesPedidos = contarArticulos(pendientes);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(0, 0, 0);
      doc.text(`Resumen a solicitar al proveedor:`, 14, finalY);
      
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(`👕 Camisetas / Ropa: ${totalesPedidos.chemas} unds`, 14, finalY + 7);
      doc.text(`👟 Zapatos / Tacos: ${totalesPedidos.tacos} prs`, 14, finalY + 14);

      doc.save(`Pedidos_Especiales_${new Date().toLocaleDateString('es-CR').replace(/\//g, '-')}.pdf`);
      toast.success("PDF generado exitosamente 🎉");
    } catch (error) {
      console.error(error);
      toast.error("Hubo un problema al generar el PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  const apartadosFiltrados = apartados.filter(ap => {
    const termino = filtroBusqueda.toLowerCase();
    return ap.cedula?.toLowerCase().includes(termino) || ap.cliente?.toLowerCase().includes(termino);
  });

  // Apartado = todo sale del stock (ya está en tienda, solo falta cobrar y entregar).
  // Pedido = lleva al menos un artículo por encargo (o es Re-Stock): hay que pedirlo al proveedor.
  const esPedido = (ap) => (ap.productos || []).some(p => p?.tipoPedido !== 'stock');
  const soloApartados = apartadosFiltrados.filter(ap => !esPedido(ap));
  const soloPedidos = apartadosFiltrados.filter(esPedido);

  const pendientes = soloPedidos.filter(ap => ap.estado === 'PENDIENTE');
  const enCamino = soloPedidos.filter(ap => ap.estado === 'EN_CAMINO');
  const paraEntregar = soloPedidos.filter(ap => ap.estado === 'PARA_ENTREGAR');
  const conteoApartados = contarArticulos(soloApartados);

  const conteoPendientes = contarArticulos(pendientes);
  const conteoCamino = contarArticulos(enCamino);
  const conteoEntregar = contarArticulos(paraEntregar);

  return (
    <div className="min-h-screen bg-black text-white pt-32 pb-16 px-4 md:px-8">
      <div className="max-w-7xl mx-auto">

        {/* BOTÓN VOLVER Y PESTAÑAS JUNTOS */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <button 
            onClick={() => navigate(-1)} 
            className="flex items-center gap-2 px-4 py-2 bg-[#111] border border-gray-800 rounded-xl text-gray-300 hover:text-[#22D3EE] hover:border-[#22D3EE] transition font-bold text-xs uppercase cursor-pointer shadow-sm"
          >
            <FaArrowLeft /> Volver
          </button>

          {/* 🔥 PESTAÑAS PARA ALTERNAR VISTAS */}
          <div className="flex items-center gap-2 bg-[#111] p-1.5 rounded-xl border border-gray-800 w-full sm:w-fit shadow-md">
            <button
              onClick={() => setActiveTab('apartados')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer ${
                activeTab === 'apartados' ? 'text-black shadow-sm' : 'bg-transparent text-gray-500 hover:text-white'
              }`}
              style={activeTab === 'apartados' ? { backgroundColor: '#22D3EE' } : {}}
            >
              <FaStore size={12} /> Apartados
            </button>
            <button
              onClick={() => setActiveTab('pedidos')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer ${
                activeTab === 'pedidos' ? 'text-black shadow-sm' : 'bg-transparent text-gray-500 hover:text-white'
              }`}
              style={activeTab === 'pedidos' ? { backgroundColor: '#22D3EE' } : {}}
            >
              <FaBoxOpen size={12} /> Pedidos
            </button>
            <button
              onClick={() => setActiveTab('restock')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer ${
                activeTab === 'restock' ? 'text-white shadow-sm' : 'bg-transparent text-gray-500 hover:text-white'
              }`}
              style={activeTab === 'restock' ? { backgroundColor: '#dc2626' } : {}} 
            >
              <FaExclamationTriangle size={12} /> Alerta Re-Stock
            </button>
          </div>
        </div>

        {/* 🔥 RENDER CONDICIONAL SEGÚN PESTAÑA */}
        {activeTab !== 'restock' ? (
          <>
            {/* ENCABEZADO Y BUSCADOR GENERAL (Apartados y Pedidos) */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 border-b border-gray-800 pb-6 animate-in fade-in duration-300">
              <div>
                <h1 className="text-3xl font-black italic uppercase text-[#22D3EE] flex items-center gap-3">
                  {activeTab === 'apartados' ? 'Tablero de Apartados' : 'Tablero de Pedidos'}
                </h1>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                <div className="flex items-center gap-2 bg-[#111] border border-gray-800 rounded-xl px-4 py-2.5 w-full sm:w-auto shadow-inner">
                  <FaSearch className="text-gray-500" size={14} />
                  <input 
                    type="text" 
                    placeholder="Buscar cédula o cliente..." 
                    value={filtroBusqueda}
                    onChange={(e) => setFiltroBusqueda(e.target.value)}
                    className="bg-transparent text-sm font-bold text-white outline-none w-full sm:w-48 placeholder-gray-600"
                  />
                </div>

                <button 
                  onClick={() => setShowAddModal(true)}
                  className="w-full sm:w-auto bg-white hover:bg-gray-600 text-black px-4 py-2.5 rounded-xl font-black flex items-center justify-center gap-2 transition cursor-pointer shadow-lg active:scale-95 uppercase tracking-widest text-xs"
                >
                  <FaPlus /> Nuevo Apartado
                </button>
              </div>
            </div>

            {activeTab === 'apartados' ? (
            /* TABLERO DE APARTADOS: prendas de stock, listas para cobrar y entregar */
            <div className="bg-[#111] border border-gray-800 rounded-2xl p-4 min-h-[500px] animate-in slide-in-from-bottom-4 duration-500">
              <div className="mb-4 border-b border-gray-800 pb-2">
                <h2 className="font-black uppercase text-gray-300 flex items-center gap-2 text-sm tracking-wider">
                  <FaStore className="text-cyan-500" /> Apartados en tienda ({soloApartados.length})
                </h2>
                <div className="flex gap-3 mt-1 text-[10px] text-gray-500 font-bold">
                  <span>👕 {conteoApartados.chemas}</span>
                  <span>👟 {conteoApartados.tacos}</span>
                </div>
              </div>
              {soloApartados.length === 0 && <p className="text-xs text-gray-600 text-center py-10 font-bold uppercase">No hay apartados activos</p>}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
                {soloApartados.map(ap => <TarjetaApartado key={ap._id || ap.id} data={ap} accion={() => confirmarEntrega(ap)} btnTexto="Entregar y Cobrar" colorBtn="bg-green-600 hover:bg-green-900" onDelete={() => confirmarBorrado(ap._id || ap.id)} />)}
              </div>
            </div>
            ) : (
            /* TABLERO DE PEDIDOS (KANBAN) */
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start animate-in slide-in-from-bottom-4 duration-500">
              
              <div className="bg-[#111] border border-gray-800 rounded-2xl p-4 min-h-[500px]">
                <div className="flex justify-between items-center mb-4 border-b border-gray-800 pb-2">
                  <div>
                    <h2 className="font-black uppercase text-gray-300 flex items-center gap-2 text-sm tracking-wider">
                      <FaStore className="text-cyan-500" /> Hacer Pedido ({pendientes.length})
                    </h2>
                    <div className="flex gap-3 mt-1 text-[10px] text-gray-500 font-bold">
                      <span>👕 {conteoPendientes.chemas}</span>
                      <span>👟 {conteoPendientes.tacos}</span>
                    </div>
                  </div>
                  <button 
                    onClick={generarPDFPedidos}
                    disabled={isExporting}
                    className={`bg-white hover:bg-gray-300 text-black text-[10px] px-3 py-1.5 rounded-lg font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${isExporting ? 'opacity-50' : ''}`}
                  >
                    <FaFilePdf size={12} /> {isExporting ? 'Generando...' : 'Exportar'}
                  </button>
                </div>

                <div className="space-y-3">
                  {pendientes.length === 0 && <p className="text-xs text-white text-center py-10 font-bold uppercase">Sin pedidos pendientes</p>}
                  {pendientes.map(ap => <TarjetaApartado key={ap._id || ap.id} data={ap} accion={() => moverApartado(ap._id || ap.id, 'EN_CAMINO')} btnTexto="Marcar Pedido" btnIcon={<FaArrowRight />} colorBtn="bg-green-600 hover:bg-green-900" onDelete={() => confirmarBorrado(ap._id || ap.id)} />)}
                </div>
              </div>

              <div className="bg-[#111] border border-gray-800 rounded-2xl p-4 min-h-[500px]">
                <div className="mb-4 border-b border-gray-800 pb-2">
                  <h2 className="font-black uppercase text-gray-300 flex items-center gap-2 text-sm tracking-wider">
                    <FaTruck className="text-cyan-500" /> En Proceso / Camino ({enCamino.length})
                  </h2>
                  <div className="flex gap-3 mt-1 text-[10px] text-gray-500 font-bold">
                    <span>👕 {conteoCamino.chemas}</span>
                    <span>👟 {conteoCamino.tacos}</span>
                  </div>
                </div>
                <div className="space-y-3">
                  {enCamino.length === 0 && <p className="text-xs text-gray-600 text-center py-10 font-bold uppercase">Nada en camino por ahora</p>}
                  {enCamino.map(ap => <TarjetaApartado key={ap._id || ap.id} data={ap} accion={() => moverApartado(ap._id || ap.id, 'PARA_ENTREGAR')} btnTexto="Ya me llegó" btnIcon={<FaArrowRight />} colorBtn="bg-green-600 hover:bg-green-900 text-white" onDelete={() => confirmarBorrado(ap._id || ap.id)} />)}
                </div>
              </div>

              <div className="bg-[#111] border border-gray-800 rounded-2xl p-4 min-h-[500px]">
                <div className="mb-4 border-b border-gray-800 pb-2">
                  <h2 className="font-black uppercase text-gray-300 flex items-center gap-2 text-sm tracking-wider">
                    <FaCheck className="text-green-500" /> Para Entregar ({paraEntregar.length})
                  </h2>
                  <div className="flex gap-3 mt-1 text-[10px] text-gray-500 font-bold">
                    <span>👕 {conteoEntregar.chemas}</span>
                    <span>👟 {conteoEntregar.tacos}</span>
                  </div>
                </div>
                <div className="space-y-3">
                  {paraEntregar.length === 0 && <p className="text-xs text-gray-600 text-center py-10 font-bold uppercase">No hay entregas pendientes</p>}
                  {paraEntregar.map(ap => <TarjetaApartado key={ap._id || ap.id} data={ap} accion={() => confirmarEntrega(ap)} btnTexto="Entregar y Cobrar" colorBtn="bg-green-600 hover:bg-green-900" onDelete={() => confirmarBorrado(ap._id || ap.id)} />)}
                </div>
              </div>
            </div>
            )}
          </>
        ) : (
          <RestockBoard productosStock={productosStock} onCrearRestock={handleCrearRestockAlTablero} />
        )}
      </div>

      <NewApartadoModal 
        showAddModal={showAddModal}
        setShowAddModal={setShowAddModal}
        form={form}
        setForm={setForm}
        handleCrearApartado={handleCrearApartado}
        guardando={guardandoApartado}
        employeeDropdownRef={employeeDropdownRef}
        showEmployeeDropdown={showEmployeeDropdown}
        setShowEmployeeDropdown={setShowEmployeeDropdown}
        listaEmpleados={listaEmpleados.includes(currentUser) ? listaEmpleados : [...listaEmpleados, currentUser]}
        buscandoCedula={buscandoCedula}
        handleCedulaChange={handleCedulaChange}
        agregarOtraChema={agregarOtraChema}
        searchRef={searchRef}
        productosStock={productosStock}
        eliminarChema={eliminarChema}
        actualizarProducto={actualizarProducto}
        seleccionarProductoDelStock={seleccionarProductoDelStock}
        handleImageChange={handleImageChange}
        totalCalculado={totalCalculado}
        faltanteCalculado={faltanteCalculado}
        activeDropdownIndex={activeDropdownIndex}
        setActiveDropdownIndex={setActiveDropdownIndex}
      />

      {showDeliverModal && apartadoSeleccionado && (
        <div className="fs-modal fixed inset-0 z-[999] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="fs-dialog bg-white text-black rounded-[2rem] shadow-2xl w-full max-w-sm flex flex-col p-6 relative animate-in zoom-in-95 duration-200 text-center">

            <div className="w-14 h-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <FaCheck size={24} />
            </div>

            <h3 className="font-black uppercase text-lg tracking-tight mb-2">Entregar Pedido</h3>

            <div className="bg-gray-50 rounded-xl p-4 mb-6 text-left border border-gray-100">
              <p className="text-[10px] text-gray-500 font-bold uppercase mb-1">Cliente</p>
              <p className="font-black text-sm mb-3">{apartadoSeleccionado.cliente}</p>

              <div className="border-t border-dashed pt-3 flex justify-between items-center">
                <span className="text-[11px] font-black uppercase text-red-500">Cobrar Faltante:</span>
                <span className="text-xl font-black text-red-600">₡{apartadoSeleccionado.faltante.toLocaleString()}</span>
              </div>
            </div>

            <p className="text-[10px] text-gray-400 mb-4 font-bold flex items-center justify-center gap-1">
              <FaUserTie /> Vendido por: {apartadoSeleccionado.vendedor}
            </p>

            <div className="flex gap-3">
              <button onClick={() => setShowDeliverModal(false)} className="w-1/2 py-3 border rounded-xl font-bold text-xs text-gray-600 hover:bg-gray-100 transition cursor-pointer">Cancelar</button>
              <button onClick={ejecutarEntrega} className="w-1/2 py-3 bg-green-600 hover:bg-green-700 text-white rounded-xl font-black text-[11px] shadow-md transition uppercase tracking-wider cursor-pointer">Confirmar Cobro</button>
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div className="fs-modal fixed inset-0 z-[999] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="fs-dialog bg-white text-black rounded-[2rem] shadow-2xl w-full max-w-sm flex flex-col p-6 relative animate-in zoom-in-95 duration-200 text-center">

            <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <FaTrash size={24} />
            </div>

            <h3 className="font-black uppercase text-lg tracking-tight mb-2">Eliminar Apartado</h3>
            <p className="text-xs text-gray-500 font-medium mb-6 px-2">
              Esta acción borrará el pedido por completo y devolverá los artículos al stock. No se puede deshacer.
            </p>

            <div className="flex gap-3">
              <button onClick={() => { setShowDeleteModal(false); setApartadoToDelete(null); }} className="w-1/2 py-3 border rounded-xl font-bold text-xs text-gray-600 hover:bg-gray-100 transition cursor-pointer">Cancelar</button>
              <button onClick={ejecutarBorrado} className="w-1/2 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-[11px] shadow-md transition uppercase tracking-wider cursor-pointer">Sí, Eliminar</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// 🃏 TARJETA INDIVIDUAL
function TarjetaApartado({ data, accion, btnTexto, btnIcon, colorBtn, onDelete }) {
  const [isExpanded, setIsExpanded] = useState(false);

  let imgSrc1 = null;
  if (data.imagen && typeof data.imagen !== 'string') imgSrc1 = URL.createObjectURL(data.imagen);
  else if (data.imagen) imgSrc1 = data.imagen; 

  let imgSrc2 = null;
  if (data.imagen2 && typeof data.imagen2 !== 'string') imgSrc2 = URL.createObjectURL(data.imagen2);
  else if (data.imagen2) imgSrc2 = data.imagen2; 

  const primerProducto = data.productos[0];
  const nombrePrincipal = primerProducto.tipoPedido === 'stock' ? primerProducto.busqueda : primerProducto.descripcionManual;
  const masArticulos = data.productos.length > 1 ? ` +${data.productos.length - 1} más` : '';

  const isRestock = data.cliente === 'FUTSTORE RE-STOCK';

  return (
    <div className={`bg-black border ${isRestock ? 'border-red-600 shadow-[0_0_15px_rgba(220,38,38,0.15)]' : 'border-gray-700'} p-4 rounded-xl shadow-lg hover:border-gray-500 transition relative overflow-hidden group`}>

      <button 
        onClick={onDelete}
        className="absolute top-3 right-3 text-red-500/50 hover:text-red-500 hover:bg-red-500/10 p-1.5 rounded-md transition cursor-pointer"
        title="Borrar apartado"
      >
        <FaTrash size={12} />
      </button>

      <div className="flex items-center justify-between gap-1 text-[#22D3EE] mb-3 border-b border-gray-800 pb-2 pr-8">
        <div className="flex items-center gap-1">
          <FaUserTie size={10} />
          <span className="text-[9px] font-black uppercase tracking-wider">Vendió: {data.vendedor.split(' ')[0]}</span>
        </div>
        <span className="text-[9px] text-gray-500 font-mono">{new Date(data.fecha || data.fechaCreacion).toLocaleDateString('es-CR')}</span>
      </div>

      <div className="flex gap-2 items-center mb-3">
        <div className="flex gap-1 shrink-0">
          <div className="w-12 h-12 rounded-lg bg-gray-900 border border-gray-800 overflow-hidden flex items-center justify-center">
            {imgSrc1 ? <img src={cld(imgSrc1, "thumb")} alt="Ref 1" className="w-full h-full object-cover" /> : <FaImage className="text-gray-700" size={16} />}
          </div>
          {imgSrc2 && (
            <div className="w-12 h-12 rounded-lg bg-gray-900 border border-gray-800 overflow-hidden flex items-center justify-center">
              <img src={cld(imgSrc2, "thumb")} alt="Ref 2" className="w-full h-full object-cover" />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 pr-2 pl-1">
          <p className="text-xs font-bold text-white truncate leading-tight">
            {nombrePrincipal} <span className="text-gray-400">{masArticulos}</span>
          </p>
          {isRestock ? (
             <p className="text-[10px] text-red-500 mt-1 truncate font-black tracking-widest uppercase">🚨 PARA RE-STOCK</p>
          ) : (
             <p className="text-[10px] text-gray-400 mt-1 truncate">Cliente: <span className="text-gray-200">{data.cliente}</span></p>
          )}
        </div>
      </div>

      {data.costoEnvio > 0 && !isRestock && (
        <div className="bg-cyan-900/20 border border-cyan-800/50 rounded-lg p-2 mb-3">
          <p className="text-[9px] font-black text-cyan-400 uppercase flex items-center gap-1 mb-1">
            <FaTruck size={10}/> Requiere Envío (₡{data.costoEnvio})
          </p>
          <p className="text-[10px] text-gray-300 font-medium leading-tight">
            {data.direccionEnvio}
          </p>
        </div>
      )}

      <button 
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-center gap-1 py-1 text-[9px] font-black uppercase text-gray-500 hover:text-white transition bg-gray-900/50 rounded-lg mb-3 cursor-pointer"
      >
        {isExpanded ? <>Ver Menos <FaChevronUp size={8}/></> : <>Ver Más Detalles <FaChevronDown size={8}/></>}
      </button>

      {isExpanded && (
        <div className="mb-3 space-y-2 animate-in slide-in-from-top-2 duration-200">
          {data.productos.map((prod, idx) => (
            <div key={idx} className="bg-gray-900 border border-gray-800 rounded p-2">
              <div className="flex justify-between items-start mb-1">
                <span className={`text-[8px] px-1.5 py-0.5 rounded font-black uppercase ${prod.tipoPedido === 'stock' ? 'bg-cyan-900/50 text-cyan-400' : 'bg-zinc-900/50 text-zinc-400'}`}>
                  {prod.tipoPedido === 'stock' ? 'Stock' : 'Pedido'}
                </span>
                <span className="text-[9px] font-bold text-gray-400">Talla: <span className="text-white">{prod.talla}</span> x{prod.cantidad}</span>
              </div>

              <p className="font-bold text-gray-300 text-[10px] leading-tight">
                {prod.tipoPedido === 'stock' ? prod.busqueda : prod.descripcionManual}
              </p>

              {prod.tipoPedido === 'nuevo' && (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  <span className="text-[8px] bg-gray-800 text-gray-300 px-1 py-0.5 rounded uppercase font-bold border border-gray-700">
                    Ver: {prod.version}
                  </span>
                  {prod.parches && (
                    <span className="text-[8px] bg-zinc-900/40 text-zinc-300 px-1 py-0.5 rounded uppercase font-bold border border-zinc-800/50 flex items-center gap-1">
                      <FaTags size={7}/> {prod.parches}
                    </span>
                  )}
                </div>
              )}

              {prod.tipoPedido === 'nuevo' && (prod.nombreCamiseta || prod.numeroCamiseta) && (
                <p className="text-[9px] font-black text-[#22D3EE] uppercase tracking-wider mt-1.5 border-t border-gray-800 pt-1">
                  Dorsal: {prod.nombreCamiseta || 'SIN NOMBRE'} {prod.numeroCamiseta ? `- #${prod.numeroCamiseta}` : ''}
                </p>
              )}
            </div>
          ))}

          {!isRestock && (
            <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-gray-800">
              <div>
                <p className="text-[9px] text-gray-500 uppercase font-bold">Cédula</p>
                <p className="text-[10px] text-gray-300 font-mono truncate">{data.cedula}</p>
              </div>
              <div className="text-right">
                <p className="text-[9px] text-gray-500 uppercase font-bold">Teléfono</p>
                <p className="text-[10px] text-gray-300 font-mono">{data.telefono}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {!isRestock && (
        <div className="bg-[#111] rounded-lg p-2 flex justify-between items-center mt-3 border border-gray-800">
          <div>
            <p className="text-[9px] text-gray-500 uppercase font-bold">Abonado</p>
            <p className="text-xs text-green-500 font-bold">₡{data.abono.toLocaleString()}</p>
          </div>
          <div className="text-right">
            <p className="text-[9px] text-gray-500 uppercase font-bold">Faltante</p>
            <p className="text-xs text-red-400 font-black">₡{data.faltante.toLocaleString()}</p>
          </div>
        </div>
      )}

      <button 
        onClick={accion}
        className={`mt-3 w-full py-2.5 rounded-lg text-[11px] font-black uppercase flex items-center justify-center gap-2 transition cursor-pointer ${colorBtn}`}
      >
        {btnTexto} {btnIcon}
      </button>
    </div>
  );
}
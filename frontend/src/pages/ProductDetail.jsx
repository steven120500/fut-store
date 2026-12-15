import { cld } from "../utils/cloudinary";
import { TALLAS_TACOS } from "../utils/tallasTacos";
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { FaWhatsapp, FaTimes, FaChevronLeft, FaChevronRight, FaEdit, FaTrash, FaShoppingCart, FaArrowLeft, FaExclamationTriangle } from 'react-icons/fa';
import { motion, AnimatePresence } from "framer-motion";
import { useCart } from '../context/CartContext';

// Componentes
import Header from '../components/Header'; 
import Footer from '../components/Footer';
import LoginModal from '../components/LoginModal'; 
import RegisterUserModal from '../components/RegisterUserModal'; 
import Medidas from '../components/Medidas';

const API_BASE = "https://fut-store.onrender.com";
const TALLAS_ADULTO = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
const TALLAS_NINO   = ['16', '18', '20', '22', '24', '26', '28'];
const TALLAS_BALON  = ['3', '4', '5'];
// 👟 Tallas de Tacos SIEMPRE con COMAS
const ACCEPTED_TYPES = ['image/png', 'image/jpg', 'image/jpeg', 'image/heic'];
const PLACEHOLDER_IMG = "https://via.placeholder.com/600x600?text=No+Image";

// 🛡️ FUNCIÓN BLINDADA PARA DETECTAR LA TALLA CORRECTA SIN IMPORTAR MAYÚSCULAS/MINÚSCULAS
const getTallasByTipo = (tipo) => {
  const t = String(tipo || "").toLowerCase().trim();
  if (t === "balón" || t === "balon") return TALLAS_BALON;
  if (t === "tacos") return TALLAS_TACOS;
  if (t === "niño" || t === "nino") return TALLAS_NINO;
  return TALLAS_ADULTO;
};

export default function ProductDetail({ 
  user, 
  onUpdate,
  onLogout,
  setShowUserListModal,
  setShowHistoryModal
}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  
  const [product, setProduct] = useState(null);
  const [loadingFetch, setLoadingFetch] = useState(true);
  const [selectedSize, setSelectedSize] = useState("");
  const [idx, setIdx] = useState(0); 
  const [showDecisionModal, setShowDecisionModal] = useState(false);

  // Estados para Modales Locales
  const [showLogin, setShowLogin] = useState(false);
  const [showRegisterUserModal, setShowRegisterUserModal] = useState(false);
  const [showMedidas, setShowMedidas] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [loadingAction, setLoadingAction] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);

  // Estados de edición directos
  const [editedName, setEditedName] = useState('');
  const [editedPrice, setEditedPrice] = useState(0);
  const [editedDiscountPrice, setEditedDiscountPrice] = useState('');
  const [editedType, setEditedType] = useState('Player');
  const [editedStock, setEditedStock] = useState({});
  const [editedIsNew, setEditedIsNew] = useState(false);
  const [editedIsMundial, setEditedIsMundial] = useState(false); 
  const [editedUbicacion, setEditedUbicacion] = useState(''); 
  const [localImages, setLocalImages] = useState([]);

  const isSuperUser = user?.isSuperUser || user?.roles?.includes("edit");
  const canDelete = user?.isSuperUser || user?.roles?.includes("delete");
  const canSeeHistory = user?.isSuperUser || user?.roles?.includes("edit");
  
  const displayName = user?.username || user?.email || 'Admin';

  useEffect(() => {
    const fetchProduct = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/products/${id}`);
        if (!res.ok) throw new Error("Producto no encontrado");
        const data = await res.json();
        setProduct(data);
        syncEditState(data);
      } catch (err) {
        console.error(err);
        toast.error("Error cargando producto");
      } finally {
        setLoadingFetch(false);
      }
    };
    fetchProduct();
  }, [id]);

  useEffect(() => {
    const handleUnload = () => {
      if (isEditing) {
        navigator.sendBeacon(`${API_BASE}/api/products/${id}/unlock`);
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      if (isEditing) unlockProduct(); 
    };
  }, [isEditing, id]);

  const syncEditState = (data) => {
    setEditedName(data.name || '');
    setEditedPrice(data.price ?? 0);
    setEditedDiscountPrice(data.discountPrice ?? '');
    setEditedType(data.type || 'Player');
    setEditedStock({ ...(data.stock || {}) });
    setEditedIsNew(Boolean(data.isNew));
    setEditedIsMundial(Boolean(data.isMundial)); 
    setEditedUbicacion(data.ubicacion || ''); 
    
    let imgs = [];
    if (Array.isArray(data.images) && data.images.length > 0) {
      imgs = data.images.map(img => (typeof img === 'object' ? img.url : img)).filter(url => url && url.startsWith('http'));
    }
    if (imgs.length === 0 && data.imageSrc && data.imageSrc.startsWith('http')) {
      imgs.push(data.imageSrc);
      if (data.imageSrc2 && data.imageSrc2.startsWith('http')) imgs.push(data.imageSrc2);
    }
    if (imgs.length === 0) imgs.push(PLACEHOLDER_IMG);
    setLocalImages(imgs.map(src => ({ src, isNew: false })));
  };

  const lockProduct = async () => {
    if (!id) return false;
    setLoadingAction(true);
    try {
      const res = await fetch(`${API_BASE}/api/products/${id}/lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user": displayName },
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(`🔒 ${data.lockedBy || 'Alguien'} ya está editando este producto.`);
        setLoadingAction(false);
        return false;
      }
      setLoadingAction(false);
      return true;
    } catch (error) {
      toast.error("Error al conectar con el servidor.");
      setLoadingAction(false);
      return false;
    }
  };

  const unlockProduct = async () => {
    if (!id) return;
    try {
      await fetch(`${API_BASE}/api/products/${id}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user": displayName },
      });
    } catch (error) {
      console.error("Error desbloqueando el producto", error);
    }
  };

  const handleEditClick = async () => {
    const hasLock = await lockProduct();
    if (hasLock) {
      setIsEditing(true);
    }
  };

  const handleCancelEditClick = () => {
    setIsEditing(false);
    unlockProduct();
    if (product) syncEditState(product);
  };

  // 🔥 GUARDADO DIRECTO: SIN MODAL DE VENTAS
  const handleSave = async () => {
    if (loadingAction) return;
    setLoadingAction(true);
    try {
      const cleanStock = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, Math.max(0, parseInt(v, 10) || 0)]));
      const payload = {
        name: editedName.trim(),
        price: parseInt(editedPrice, 10) || 0,
        discountPrice: editedDiscountPrice ? parseInt(editedDiscountPrice, 10) : null,
        type: editedType,
        stock: cleanStock(editedStock),
        images: localImages.map(i => i.src), 
        isNew: editedIsNew,
        isMundial: editedIsMundial, 
        ubicacion: editedUbicacion.trim(),
      };
      
      const res = await fetch(`${API_BASE}/api/products/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-user': displayName },
        body: JSON.stringify(payload),
      });
      
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        if (res.status === 409) {
          throw new Error(`Producto bloqueado por ${errorData.lockedBy || 'otro usuario'}`);
        }
        throw new Error("Error al actualizar");
      }
      
      const updated = await res.json();
      setProduct(updated);
      syncEditState(updated);
      setIsEditing(false);
      
      if (onUpdate) onUpdate(updated);
      toast.success("Producto guardado correctamente");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingAction(false);
    }
  };

  const executeDelete = async () => {
    if (loadingAction) return;
    setLoadingAction(true);
    try {
      const res = await fetch(`${API_BASE}/api/products/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', 'x-user': displayName },
      });
      if (!res.ok) throw new Error("Error al eliminar");
      toast.success("Producto eliminado");
      if (onUpdate) onUpdate(null, id);
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(err.message);
      setShowConfirmDelete(false);
    } finally {
      setLoadingAction(false);
    }
  };

  const handleImageChange = (e, index) => {
    const file = e.target.files?.[0];
    if (!file || !ACCEPTED_TYPES.includes(file.type)) return toast.error("Formato inválido");
    const reader = new FileReader();
    reader.onload = () => {
      setLocalImages(prev => {
        const copy = [...prev];
        if (copy.length === 1 && copy[0].src === PLACEHOLDER_IMG) {
           return [{ src: reader.result, isNew: true }];
        }
        if (index >= copy.length) copy.push({ src: reader.result, isNew: true });
        else copy[index] = { src: reader.result, isNew: true };
        return copy;
      });
      setIdx(index);
    };
    reader.readAsDataURL(file);
  };

  const handleImageRemove = (index) => {
    const newImages = localImages.filter((_, i) => i !== index);
    if (newImages.length === 0) newImages.push({ src: PLACEHOLDER_IMG, isNew: false });
    setLocalImages(newImages);
    setIdx(0);
  };

  const handleBuyWhatsApp = () => {
    if (!selectedSize) return toast.warning("Por favor, selecciona una talla.");
    const precioFinal = product.discountPrice || product.price;
    const currentUrl = window.location.href; 
    let mensaje = `👋 Hola, me interesa esta camiseta:\n\n*Modelo:* ${product.name}\n*Versión:* ${product.type}\n*Talla:* ${selectedSize}\n*Precio:* ₡${precioFinal.toLocaleString()}\n*Link:* ${currentUrl}\n\n¿Está disponible? Quedo atento. ✅`;
    window.open(`https://wa.me/50672327096?text=${encodeURIComponent(mensaje)}`, '_blank');
  };

  const handleAddToCart = () => {
    if (!selectedSize) return toast.warning("Selecciona una talla primero");
    addToCart(product, selectedSize);
    setShowDecisionModal(true);
  };

  if (loadingFetch) return <div className="h-screen flex items-center justify-center font-bold text-xl text-black">Cargando...</div>;
  if (!product) return <div className="h-screen flex items-center justify-center text-black">Producto no encontrado</div>;

  const currentSrc = localImages[idx]?.src || PLACEHOLDER_IMG;
  const currentType = isEditing ? editedType : product.type;
  
  // Usamos la función blindada para reconocer los Tacos
  const tallasVisibles = getTallasByTipo(currentType);
  // 👟 En tacos hay muchas tallas: al cliente solo se le muestran las que tienen stock
  const tallasCompra = tallasVisibles === TALLAS_TACOS
    ? tallasVisibles.filter(size => (product?.stock?.[size] || 0) > 0)
    : tallasVisibles;
  
  const stockRestante = selectedSize ? (isEditing ? editedStock[selectedSize] : product.stock?.[selectedSize]) : 0;

  return (
    <>
      {showLogin && (
        <LoginModal 
          isOpen={showLogin} 
          onClose={() => setShowLogin(false)} 
          onLoginSuccess={() => window.location.reload()} 
          onRegisterClick={() => {
            setShowLogin(false);
            setTimeout(() => setShowRegisterUserModal(true), 100);
          }} 
        />
      )}
      {showRegisterUserModal && (
        <RegisterUserModal onClose={() => setShowRegisterUserModal(false)} />
      )}
      {showMedidas && (
        <Medidas 
          open={showMedidas} 
          onClose={() => setShowMedidas(false)} 
          currentType={product.type || "Todos"} 
        />
      )}

      <Header 
        user={user}
        onLoginClick={() => setShowLogin(true)} 
        onLogout={onLogout}
        isSuperUser={isSuperUser}
        canSeeHistory={canSeeHistory}
        setShowRegisterUserModal={setShowRegisterUserModal}
        setShowUserListModal={setShowUserListModal}
        setShowHistoryModal={setShowHistoryModal}
        onMedidasClick={() => setShowMedidas(true)}
        onLogoClick={() => navigate('/')}
      /> 

      <div className="min-h-screen bg-white pb-24 px-4 md:px-8 max-w-7xl mx-auto" style={{ paddingTop: "calc(var(--nav-h) + 28px)" }}>
        <button onClick={() => { if (isEditing) unlockProduct(); navigate(-1); }} className="mb-6 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-600 transition hover:border-black hover:text-black">
          <FaArrowLeft /> Volver al catálogo
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          {/* FOTOS */}
          <div className="space-y-4">
            <div className="relative aspect-square bg-white rounded-2xl overflow-hidden border border-gray-100 flex items-center justify-center shadow-sm group">
              <AnimatePresence mode="wait">
                <motion.img
                  key={currentSrc}
                  src={cld(currentSrc, "detail")}
                  onError={(e) => { e.target.src = PLACEHOLDER_IMG; e.target.onerror = null; }}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="w-full h-full object-contain p-2"
                />
              </AnimatePresence>
              {!isEditing && localImages.length > 1 && (
                <>
                  <button onClick={() => setIdx((i) => (i - 1 + localImages.length) % localImages.length)} className="absolute left-4 bg-white/90 p-3 rounded-full shadow hover:scale-110 transition opacity-0 group-hover:opacity-100 text-black"><FaChevronLeft /></button>
                  <button onClick={() => setIdx((i) => (i + 1) % localImages.length)} className="absolute right-4 bg-white/90 p-3 rounded-full shadow hover:scale-110 transition opacity-0 group-hover:opacity-100 text-black"><FaChevronRight /></button>
                </>
              )}
            </div>
            {localImages.length > 1 && (
              <div className="flex gap-3 overflow-x-auto pb-2">
                {localImages.map((img, i) => (
                  <div key={i} className="relative shrink-0">
                    <img src={cld(img.src, "thumb")} onClick={() => setIdx(i)} onError={(e) => e.target.src = PLACEHOLDER_IMG}
                      className={`w-20 h-20 object-cover rounded-lg cursor-pointer border-2 transition ${idx === i ? 'border-black' : 'border-gray-100'}`} 
                    />
                    {isEditing && <button onClick={() => handleImageRemove(i)} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 text-xs"><FaTimes /></button>}
                  </div>
                ))}
              </div>
            )}
            {isEditing && localImages.length < 5 && (
              <div className="mt-2">
                  <label className="w-full h-12 border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center cursor-pointer hover:border-black text-gray-500 hover:text-black transition gap-2">
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageChange(e, localImages.length)} />
                    <span className="text-sm font-bold">+ AÑADIR FOTO</span>
                  </label>
              </div>
            )}
          </div>

          {/* INFO */}
          <div className="flex flex-col">
            {isEditing ? (
              <div className="bg-gray-50 p-6 rounded-xl border border-gray-200 space-y-4 text-black">
                  <h3 className="font-bold text-lg mb-4 flex items-center gap-2"><FaEdit/> Editando Producto</h3>
                  <div className="space-y-3">
                      <div>
                          <label className="text-xs font-bold text-gray-500">NOMBRE</label>
                          <input type="text" value={editedName} onChange={e => setEditedName(e.target.value)} className="w-full border p-2 rounded" />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                          <div>
                              <label className="text-xs font-bold text-gray-500">TIPO</label>
                              <select value={editedType} onChange={e => setEditedType(e.target.value)} className="w-full border p-2 rounded">
                                  {['Player','Fan','Mujer','Nacional','Abrigos','Retro','Niño','Balón','Tacos','NBA'].map(t => <option key={t}>{t}</option>)}
                              </select>
                          </div>
                          <div>
                              <label className="text-xs font-bold text-gray-500">OPCIONES</label>
                              <div className="flex flex-col gap-2 mt-1">
                                  <label className="flex items-center gap-2 cursor-pointer select-none">
                                      <input type="checkbox" checked={editedIsNew} onChange={e => setEditedIsNew(e.target.checked)} />
                                      <span className="text-xs">¿Etiqueta Nuevo?</span>
                                  </label>
                                  <label className="flex items-center gap-2 cursor-pointer select-none text-cyan-700 font-bold">
                                      <input type="checkbox" checked={editedIsMundial} onChange={e => setEditedIsMundial(e.target.checked)} />
                                      <span className="text-xs">¿Colección Mundial 2026?</span>
                                  </label>
                              </div>
                          </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                          <div>
                              <label className="text-xs font-bold text-gray-500">PRECIO</label>
                              <input type="number" value={editedPrice} onChange={e => setEditedPrice(e.target.value)} className="w-full border p-2 rounded" />
                          </div>
                          <div>
                              <label className="text-xs font-bold text-gray-500">OFERTA (Opcional)</label>
                              <input type="number" value={editedDiscountPrice} onChange={e => setEditedDiscountPrice(e.target.value)} className="w-full border p-2 rounded" placeholder="0" />
                          </div>
                      </div>
                      <div>
                          <label className="text-xs font-bold text-gray-500">UBICACIÓN / CAJA</label>
                          <input type="text" value={editedUbicacion} onChange={e => setEditedUbicacion(e.target.value)} placeholder="Ej: Caja 1 (S-M), Caja 3 (L-XL)" className="w-full border p-2 rounded bg-cyan-50/30 text-cyan-900 font-medium focus:outline-none focus:border-black" maxLength={100} />
                      </div>
                  </div>
                  
                  {/* Inventario por talla alineado perfectamente */}
                  <div className="bg-white p-4 rounded border mt-3">
                    <p className="text-xs font-bold mb-3 uppercase text-center text-gray-800">Inventario por Talla</p>
                    
                    <div className={`grid gap-3 ${getTallasByTipo(editedType) === TALLAS_TACOS ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-4 sm:grid-cols-5'}`}>
                      {tallasVisibles.map(t => (
                        <div key={t} className="flex flex-col justify-end h-full">
                          <span className="text-[10px] text-gray-500 font-bold mb-1.5 text-center leading-tight flex items-end justify-center min-h-[28px]">
                            {t}
                          </span>
                          <input type="number" className="w-full border border-gray-300 text-center p-1.5 rounded-lg text-sm focus:border-black outline-none bg-gray-50 transition-colors" 
                                value={editedStock[t] ?? 0} 
                                onWheel={(e) => e.target.blur()}
                                onChange={(e) => setEditedStock(prev => ({ ...prev, [t]: e.target.value }))} />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-3 pt-4 border-t">
                    {/* 🔥 BOTÓN DE GUARDADO DIRECTO */}
                    <button onClick={handleSave} disabled={loadingAction} className="flex-1 bg-black text-white py-3 rounded-lg font-bold hover:bg-gray-800 transition cursor-pointer">
                        {loadingAction ? 'Guardando...' : 'GUARDAR CAMBIOS'}
                    </button>
                    <button onClick={handleCancelEditClick} disabled={loadingAction} className="px-4 border border-gray-300 text-red-500 rounded-lg font-bold hover:bg-gray-800 cursor-pointer">CANCELAR</button>
                  </div>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="px-2 py-1 bg-gray-100 text-gray-600 font-bold text-[10px] uppercase rounded tracking-widest">{product.type}</span>
                      {product.isNew && <span className="px-2 py-1 bg-black text-white font-bold text-[10px] uppercase rounded tracking-widest">NUEVO</span>}
                      {product.isMundial && <span className="px-2 py-1 bg-gradient-to-r from-cyan-500 to-cyan-400 text-black font-black text-[10px] uppercase rounded tracking-widest shadow">MUNDIAL 2026</span>}
                      
                      {isSuperUser && product.ubicacion && (
                        <span className="px-2 py-1 bg-cyan-50 text-cyan-700 font-bold text-[10px] uppercase rounded tracking-widest border border-cyan-200 shadow-sm flex items-center gap-1">
                          📍 {product.ubicacion}
                        </span>
                      )}
                  </div>
                  <h1 className="text-3xl md:text-5xl font-black uppercase italic leading-tight text-black">{product.name}</h1>
                  <div className="mt-4 flex items-baseline gap-3">
                    {product.discountPrice ? (
                      <>
                        <span className="text-4xl font-light text-red-600">₡{product.discountPrice.toLocaleString()}</span>
                        <span className="text-xl text-gray-400 line-through">₡{product.price.toLocaleString()}</span>
                      </>
                    ) : (
                      <span className="text-4xl font-light text-black">₡{product.price.toLocaleString()}</span>
                    )}
                  </div>
                </div>

                <div className="mb-8 p-4 bg-gray-50 rounded-xl border border-gray-100">
                  {product.type === "Player" && (
                    <div className="mb-4 flex items-center gap-3 bg-cyan-50 border border-cyan-200 p-3 rounded-lg text-cyan-800 shadow-sm">
                      <FaExclamationTriangle className="shrink-0 text-cyan-400" />
                      <p className="text-xs font-bold leading-relaxed">
                        VERSIÓN PLAYER (Corte Ajustado): Se recomienda elegir una talla más de la habitual para un ajuste óptimo.
                      </p>
                    </div>
                  )}

                  {product.type === "Mujer" && (
                    <div className="mb-4 flex items-center gap-3 bg-zinc-50 border border-zinc-200 p-3 rounded-lg text-zinc-900 shadow-sm">
                      <FaExclamationTriangle className="shrink-0 text-zinc-400" />
                      <p className="text-xs font-bold leading-relaxed">
                        VERSIÓN MUJER (Corte Estilizado): Diseño sileteado con cintura definida. pedir una talla más si prefieres un ajuste holgado.
                      </p>
                    </div>
                  )}

                  <p className="font-bold text-xs mb-3 uppercase tracking-wide text-gray-500">Selecciona tu talla:</p>
                  <div className="flex flex-wrap gap-2">
                    {tallasCompra.length === 0 && (
                      <p className="text-sm font-bold text-gray-400">Agotado en todas las tallas</p>
                    )}
                    {tallasCompra.map(size => {
                      const qty = product.stock?.[size] || 0;
                      return (
                        <button
                          key={size}
                          disabled={qty <= 0}
                          onClick={() => setSelectedSize(size)}
                          className={`h-[45px] px-3 flex items-center justify-center gap-1.5 border rounded-lg font-bold text-sm transition-all relative cursor-pointer
                            ${qty <= 0 ? 'opacity-30 cursor-not-allowed bg-gray-100 border-gray-200 line-through text-gray-400' : ''}
                            ${selectedSize === size ? 'bg-black text-white border-black shadow-md transform scale-105' : 'bg-white border-gray-200 text-black hover:border-black hover:shadow-sm'}
                          `}
                        >
                          <span>{size}</span>
                          
                          {isSuperUser && (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-black ${selectedSize === size ? 'bg-gray-700 text-white' : 'bg-gray-200 text-gray-700'}`}>
                              {qty}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                  <AnimatePresence>
                    {selectedSize && stockRestante > 0 && stockRestante < 15 && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-3 flex items-center gap-2 text-cyan-600 bg-cyan-50 p-2 rounded-md border border-cyan-100">
                        <p className="font-bold text-xs">¡Date prisa! Solo quedan pocas unidades en talla {selectedSize}.</p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {tallasVisibles === TALLAS_TACOS && (
                    <a
                      href={`https://wa.me/50672327096?text=${encodeURIComponent(`👋 Hola, me interesan estos tacos:\n\n*Modelo:* ${product.name}\n*Link:* ${window.location.href}\n\nNo encontré mi talla en la web. ¿Me pueden consultar disponibilidad con el proveedor? Mi talla es: `)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 flex flex-col gap-2.5 rounded-xl border-2 border-green-500 bg-green-50 p-3 transition hover:bg-green-100 active:scale-[0.98] cursor-pointer"
                    >
                      <p className="text-xs leading-snug text-green-900">
                        <span className="font-black uppercase tracking-wide">¿No ves tu talla?</span>{' '}
                        Te consultamos la disponibilidad con el proveedor.
                      </p>
                      <span className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 py-2.5 text-sm font-black text-white shadow-md shadow-green-200">
                        <FaWhatsapp size={20} /> CONSULTAR MI TALLA
                      </span>
                    </a>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <button onClick={handleAddToCart} className="w-full bg-black text-white py-4 rounded-xl font-black text-lg hover:bg-gray-800 transition shadow-lg flex items-center justify-center gap-3 active:scale-[0.98] cursor-pointer">
                    <FaShoppingCart /> AÑADIR AL CARRITO
                  </button>
                  <button onClick={handleBuyWhatsApp} className="w-full bg-green-600 text-white py-4 rounded-xl font-black text-lg hover:bg-green-700 transition shadow-lg shadow-green-100 flex items-center justify-center gap-3 active:scale-[0.98] cursor-pointer">
                    <FaWhatsapp size={26} /> COMPRAR DIRECTO
                  </button>
                </div>

                {(isSuperUser || canDelete) && (
                  <div className="mt-12 pt-6 border-t border-gray-100">
                    <p className="text-[10px] font-bold text-gray-400 uppercase mb-3 text-center tracking-widest">Zona Administrativa</p>
                    <div className="flex gap-3">
                      {isSuperUser && <button onClick={handleEditClick} disabled={loadingAction} className="flex-1 py-3 bg-gray-100 text-gray-700 font-bold rounded-lg hover:bg-gray-200 flex items-center justify-center gap-2 text-sm cursor-pointer"><FaEdit /> EDITAR INVENTARIO</button>}
                      {canDelete && <button onClick={() => setShowConfirmDelete(true)} className="flex-1 py-3 bg-red-50 text-red-600 font-bold rounded-lg hover:bg-red-100 flex items-center justify-center gap-2 text-sm cursor-pointer"><FaTrash /> ELIMINAR</button>}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        
        {/* MODAL DECISIÓN */}
        <AnimatePresence>
          {showDecisionModal && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fs-modal fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
            >
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                className="fs-dialog bg-white p-8 rounded-2xl shadow-2xl max-w-sm w-full text-center"
              >
                <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4 text-black">
                  <FaShoppingCart size={30} />
                </div>
                <h3 className="text-xl font-black italic uppercase mb-2 text-black">¡Agregado al carrito!</h3>
                <p className="text-gray-500 text-sm mb-6">¿Qué te gustaría hacer ahora?</p>
                
                <div className="flex flex-col gap-3">
                  <button 
                    onClick={() => navigate('/checkout')} 
                    className="w-full bg-black text-white py-3 rounded-xl font-bold hover:bg-gray-800 transition cursor-pointer"
                  >
                    FINALIZAR COMPRA
                  </button>
                  <button 
                    onClick={() => { setShowDecisionModal(false); navigate('/'); }} 
                    className="w-full bg-white text-black border-2 border-black py-3 rounded-xl font-bold hover:bg-gray-50 transition cursor-pointer"
                  >
                    SEGUIR VIENDO
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        
        <AnimatePresence>
          {showConfirmDelete && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fs-modal fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
              <div className="fs-dialog bg-white p-6 rounded-2xl shadow-2xl max-w-xs w-full text-center">
                <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4 text-red-500"><FaTrash size={24} /></div>
                <h3 className="text-lg font-bold mb-2 text-black">¿Eliminar producto viejo?</h3>
                <p className="text-gray-500 text-xs mb-6">Esta acción no se puede deshacer.</p>
                <div className="flex gap-2">
                  <button onClick={() => setShowConfirmDelete(false)} className="flex-1 py-2 border rounded-lg font-bold text-sm text-black cursor-pointer">Cancelar</button>
                  <button onClick={executeDelete} className="flex-1 py-2 bg-red-600 text-white rounded-lg font-bold text-sm hover:bg-red-700 cursor-pointer">{loadingAction ? '...' : 'Eliminar'}</button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <Footer />
    </>
  );
}
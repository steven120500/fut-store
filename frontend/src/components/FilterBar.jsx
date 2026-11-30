import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";

const tipos = [
  "Player", "Fan", "Mujer", "Niño", "Retro",
  "Abrigos", "Nacional", "Balón", "Tacos", "Ofertas",
  "Mundial", "NBA", "MLB", "Todos",
];

// 🗂️ Tallas agrupadas por categoría
const TALLAS_ADULTO = ["S", "M", "L", "XL", "XXL", "3XL", "4XL"];
const TALLAS_NINO = ["16", "18", "20", "22", "24", "26", "28"];
const TALLAS_TACOS_NINO = ["1 US", "1.5 US", "2 US", "2.5 US", "3 US", "3.5 US", "4 US", "4.5 US", "5 US", "5.5 US", "6 US", "6.5 US"];
const TALLAS_TACOS = ["7 US", "7.5 US", "8 US", "8.5 US", "9 US", "9.5 US", "10 US", "10.5 US", "11 US", "11.5 US", "12 US", "12.5 US", "13 US"];

// Equivalencias de Tacos para el texto chiquito
const tallasCRC = {
  "1 US": "32", "1.5 US": "33", "2 US": "33.5", "2.5 US": "34", "3 US": "35", "3.5 US": "35.5",
  "4 US": "36", "4.5 US": "36.5", "5 US": "37.5", "5.5 US": "38", "6 US": "38.5", "6.5 US": "39",
  "7 US": "40", "7.5 US": "40.5", "8 US": "41", "8.5 US": "42", "9 US": "42.5", 
  "9.5 US": "43", "10 US": "44", "10.5 US": "44.5", "11 US": "45", "11.5 US": "45.5", "12 US": "46",
  "12.5 US": "46.5", "13 US": "47"
};

const silverGradient = "linear-gradient(135deg, #e0e0e0 0%, #ffffff 50%, #d1d1d1 100%)";

export default function FilterBar({
  searchTerm,
  setSearchTerm,
  filterType,
  setFilterType,
  filterSizes,
  setFilterSizes
}) {
  const [showTipos, setShowTipos] = useState(false);
  const [showTallas, setShowTallas] = useState(false);
  const [localSearch, setLocalSearch] = useState(searchTerm);

  const tiposRef = useRef(null);
  const tallasRef = useRef(null);

  const isDisponibles = window.__verDisponiblesActivo === true;

  useEffect(() => {
    if (filterType === "Mundial") {
      setLocalSearch("");
    }
  }, [filterType]);

  useEffect(() => {
    if (localSearch.trim() === "") {
      if (searchTerm !== "") setSearchTerm(""); 
      return;
    }
    const timeout = setTimeout(() => {
      setSearchTerm(localSearch.trim());
    }, 150); 
    return () => clearTimeout(timeout);
  }, [localSearch, searchTerm, setSearchTerm]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (tiposRef.current && !tiposRef.current.contains(event.target)) setShowTipos(false);
      if (tallasRef.current && !tallasRef.current.contains(event.target)) setShowTallas(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const tipoLabel = isDisponibles ? "Disponibles" : (filterType || "Versión"); 

  const handleClear = () => {
    setLocalSearch("");
    setSearchTerm("");
    setFilterSizes([]);
    if (!isDisponibles) setFilterType("");
  };

  const handleTipoClick = (t) => {
    if (isDisponibles) delete window.__verDisponiblesActivo;
    setFilterType(t === "Todos" ? "" : t);
    setShowTipos(false);
  };

  // 🛠️ HELPER PARA OBTENER EL VALOR EXACTO ALMACENADO (Soluciona el error del 3XL y Tacos)
  const getStoredValue = (t, isTaco) => {
    if (isTaco && tallasCRC[t]) {
      const numOriginal = t.replace(' US', ''); 
      const numConComa = numOriginal.replace('.', ','); 
      const eqConComa = tallasCRC[t].replace('.', ','); 
      return `${numConComa} US (${eqConComa})`;
    }
    return t;
  };

  // Función para manejar clics en tallas
  const toggleSize = (t, isTaco = false) => {
    const valueToFilter = getStoredValue(t, isTaco);
    
    // Agrega o quita la talla de forma exacta
    setFilterSizes(filterSizes.includes(valueToFilter) 
      ? filterSizes.filter((s) => s !== valueToFilter) 
      : [...filterSizes, valueToFilter]
    );
  };

  const renderSizeGroup = (title, sizesArray, isTaco = false, cols = 2) => {
    // Revisa si alguna talla exacta de este grupo está seleccionada para poner el puntito negro
    const hasAnySelected = sizesArray.some(t => filterSizes.includes(getStoredValue(t, isTaco)));

    return (
      <div className="mb-4 last:mb-0">
        <div className="text-[10px] font-black uppercase text-gray-400 mb-2 border-b border-gray-100 pb-1 flex items-center justify-between">
          {title}
          {hasAnySelected && (
            <span className="w-1.5 h-1.5 rounded-full bg-black"></span>
          )}
        </div>
        <div className={`grid gap-1.5 ${cols === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {sizesArray.map((t) => {
            const storedVal = getStoredValue(t, isTaco);
            // 👈 AHORA ES UNA COMPARACIÓN EXACTA (Evita que "3XL" seleccione "L" o "XL")
            const isSelected = filterSizes.includes(storedVal);

            return (
              <div
                key={t}
                className={`text-center py-2 px-1 text-xs rounded-lg cursor-pointer transition-all border ${
                  isSelected 
                    ? "bg-black text-white border-black font-bold shadow-md transform scale-[0.98]"
                    : "bg-gray-50 text-gray-600 border-gray-200 hover:border-black hover:bg-gray-100"
                }`}
                onClick={() => toggleSize(t, isTaco)}
              >
                <span className={isTaco ? "font-bold" : ""}>{t}</span>
                {isTaco && tallasCRC[t] && (
                  <span className={`block text-[9px] mt-0.5 ${isSelected ? "text-gray-300" : "text-gray-400"}`}>
                    ({tallasCRC[t]})
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="sticky z-40 w-full rounded-2xl border border-zinc-200/80 bg-white/85 shadow-[0_8px_30px_rgba(0,0,0,0.06)] backdrop-blur-xl" style={{ top: "calc(var(--nav-h) + 10px)" }}>
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-3 py-3 sm:px-4 md:flex-row">
        
        {/* 🔍 BARRA DE BÚSQUEDA */}
        <div className="group relative w-full md:max-w-md">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <svg className="h-5 w-5 text-gray-400 group-focus-within:text-black transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <input
            type="text"
            placeholder="Buscar equipo, jugador..."
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            className="w-full rounded-full border border-zinc-200 bg-zinc-50 py-2.5 pl-10 pr-4 text-sm font-medium text-black outline-none transition-all placeholder:text-zinc-400 focus:border-cyan-500 focus:bg-white focus:ring-4 focus:ring-cyan-400/20"
          />
        </div>

        {/* 🔽 BOTONES DE FILTRO PLATEADOS */}
        <div className="flex w-full flex-wrap items-center justify-center gap-2 md:w-auto md:justify-end">
          <span className="mr-1 hidden text-[10px] font-bold uppercase tracking-[0.25em] text-zinc-400 sm:block">
            Filtrar:
          </span>

          {/* Versión */}
          <div className="relative" ref={tiposRef}>
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => { setShowTipos(!showTipos); setShowTallas(false); }}
              className="flex items-center gap-2 rounded-full border border-zinc-300 px-5 py-2.5 text-sm font-bold text-zinc-900 shadow-sm transition-all hover:border-zinc-400 hover:shadow-md"
              style={{ background: silverGradient }}
            >
              {tipoLabel}
              <svg className={`w-4 h-4 transition-transform ${showTipos ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
            </motion.button>

            <AnimatePresence>
              {showTipos && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
                  className="absolute z-50 mt-2 w-52 overflow-hidden rounded-2xl border border-zinc-100 bg-white shadow-2xl"
                >
                  <div className="max-h-64 overflow-y-auto py-1">
                    {tipos.map((t) => (
                      <button key={t} type="button" className={`flex w-full items-center justify-between rounded-none border-0 px-4 py-2.5 text-left text-sm transition-colors hover:bg-zinc-100 ${(filterType || "Todos") === t ? "bg-zinc-50 font-bold text-black" : "text-zinc-700"}`} onClick={() => handleTipoClick(t)}>
                        {t}
                        {(filterType || "Todos") === t && <span className="h-1.5 w-1.5 rounded-full bg-cyan-500" />}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Tallas (Mejorado con categorías) */}
          <div className="relative" ref={tallasRef}>
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => { setShowTallas(!showTallas); setShowTipos(false); }}
              className="flex items-center gap-2 rounded-full border border-zinc-300 px-5 py-2.5 text-sm font-bold text-zinc-900 shadow-sm transition-all hover:border-zinc-400 hover:shadow-md"
              style={{ background: silverGradient }}
            >
              {filterSizes.length > 0 ? `Tallas (${filterSizes.length})` : "Tallas"}
              <svg className={`w-4 h-4 transition-transform ${showTallas ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
            </motion.button>

            <AnimatePresence>
              {showTallas && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
                  className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-zinc-100 bg-white shadow-2xl"
                >
                  <div className="max-h-[420px] overflow-y-auto p-4 custom-scrollbar">
                    {renderSizeGroup("Adulto", TALLAS_ADULTO)}
                    {renderSizeGroup("Niño", TALLAS_NINO)}
                    {renderSizeGroup("Tacos Niño", TALLAS_TACOS_NINO, true, 3)}
                    {renderSizeGroup("Tacos Adulto", TALLAS_TACOS, true, 3)}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Limpiar */}
          {(localSearch || filterType || filterSizes.length > 0) && (
            <motion.button
              initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}
              whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
              onClick={handleClear}
              className="rounded-full bg-black px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-md transition-colors hover:bg-zinc-800"
            >
              Limpiar
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );
}
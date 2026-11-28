import React, { useEffect, useState } from 'react';

// Pantalla de carga del panel de ventas: tarjetas "esqueleto" con la misma forma que las reales,
// un brillo que las recorre y un balón girando con mensajes que van cambiando.

const MENSAJES = [
  'Contando las chemas del equipo...',
  'Sumando los apartados del mes...',
  'Armando el ranking...',
  'Calculando el aporte de cada vendedor...',
];

// Barra gris con un brillo cian que la recorre de izquierda a derecha
export function Shimmer({ className = '' }) {
  return (
    <div className={`relative overflow-hidden rounded-md bg-gray-800/70 ${className}`}>
      <div
        className="absolute inset-0 bg-gradient-to-r from-transparent via-[#22D3EE]/15 to-transparent"
        style={{ animation: 'shimmer 1.6s ease-in-out infinite' }}
      />
    </div>
  );
}

function TarjetaEsqueleto({ index }) {
  const destacada = index === 0;
  return (
    <div
      className={`bg-[#0a0a0a] rounded-2xl p-6 border relative overflow-hidden animate-in fade-in slide-in-from-bottom-4 ${
        destacada ? 'border-[#22D3EE]/50 shadow-[0_0_25px_rgba(34,211,238,0.10)]' : 'border-gray-800'
      }`}
      style={{ animationDelay: `${index * 80}ms` }}
    >
      <div className="flex items-center gap-3 mb-4">
        <div className="w-12 h-12 rounded-full bg-black border border-gray-700 flex items-center justify-center">
          <Shimmer className="w-6 h-6 rounded-full" />
        </div>
        <div className="flex-1 space-y-2">
          <Shimmer className="h-2 w-16" />
          <Shimmer className="h-4 w-32" />
        </div>
        <Shimmer className="w-7 h-7 rounded-full" />
      </div>

      <div className="space-y-3 my-6 border-y border-gray-800/80 py-4">
        {[0, 1, 2, 3].map((fila) => (
          <div key={fila} className="flex justify-between items-center">
            <Shimmer className="h-3 w-28" />
            <Shimmer className="h-3 w-14" />
          </div>
        ))}
      </div>

      <div className="bg-black/60 p-3 rounded-xl border border-gray-800 flex justify-between items-center">
        <Shimmer className="h-2.5 w-20" />
        <Shimmer className="h-5 w-24" />
      </div>
      <Shimmer className="h-9 w-full mt-3 rounded-xl" />
    </div>
  );
}

export default function SalesPanelSkeleton({ tarjetas = 6 }) {
  const [mensaje, setMensaje] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setMensaje((m) => (m + 1) % MENSAJES.length), 1400);
    return () => clearInterval(t);
  }, []);

  return (
    <div role="status" aria-live="polite">
      <div className="flex flex-col items-center justify-center gap-4 mb-8">
        <div className="relative w-16 h-16">
          {/* Anillo que gira */}
          <div className="absolute inset-0 rounded-full border-4 border-gray-800" />
          <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#22D3EE] border-r-[#22D3EE]/40 animate-spin" />
          {/* Balón al centro, rebotando suave */}
          <div className="absolute inset-0 flex items-center justify-center text-2xl animate-bounce">⚽</div>
        </div>
        <p key={mensaje} className="text-[11px] text-gray-400 font-black uppercase tracking-widest animate-in fade-in">
          {MENSAJES[mensaje]}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {Array.from({ length: tarjetas }, (_, i) => (
          <TarjetaEsqueleto key={i} index={i} />
        ))}
      </div>
    </div>
  );
}

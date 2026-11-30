// src/registerSW.js
import { Workbox } from 'workbox-window';

// Antes el Service Worker nuevo se activaba pero la página seguía corriendo el código viejo
// hasta cerrar la app por completo. En el cel (app instalada que casi nunca se cierra)
// eso dejaba versiones viejas por días: p. ej. el panel de ventas contaba distinto que en la compu.
export function registerSW() {
  if (!('serviceWorker' in navigator)) return;

  const wb = new Workbox('/sw.js', { scope: '/' });

  // Hay una versión nueva esperando: que tome el control de una vez
  wb.addEventListener('waiting', () => {
    wb.messageSkipWaiting();
  });

  // Cuando la versión nueva toma el control, recargar para usar su código (solo si ya había una versión antes)
  let recargando = false;
  wb.addEventListener('controlling', (event) => {
    if (!event.isUpdate || recargando) return;
    recargando = true;
    window.location.reload();
  });

  wb.register();

  // Buscar versiones nuevas al volver a la app y cada 30 minutos
  const buscarActualizacion = () => wb.update().catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') buscarActualizacion();
  });
  setInterval(buscarActualizacion, 30 * 60 * 1000);
}

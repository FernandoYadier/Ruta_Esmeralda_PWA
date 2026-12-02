'use client';

import { useEffect } from 'react';

/**
 * Registra /sw.js solo en producción (en desarrollo el service worker
 * cachea archivos y rompe el hot reload).
 *
 * Ubicación sugerida: src/components/RegisterSW.js
 * Úsalo una sola vez en src/app/layout.js, dentro de <body>:
 *
 *   import RegisterSW from '@/components/RegisterSW';
 *   ...
 *   <body>
 *     <RegisterSW />
 *     {children}
 *   </body>
 */
export default function RegisterSW() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') return;

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch((err) => console.error('No se pudo registrar el service worker:', err));
    };

    if (document.readyState === 'complete') {
      register();
      return undefined;
    }

    window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}

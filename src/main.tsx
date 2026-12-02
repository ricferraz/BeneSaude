import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { initPwaServiceWorker } from './utils/pwa';
import { PartnerLookupPortal } from './components/PartnerLookupPortal';

initPwaServiceWorker();

const MainApp = lazy(() => import('./App.tsx'));

function isPartnerLookupPortalMode(): boolean {
  const meta = document.querySelector('meta[name="x-portal-mode"]');
  if (meta?.getAttribute('content') === 'partner_lookup') {
    return true;
  }
  const pathname = window.location.pathname || '/';
  return pathname === '/consulta' || pathname.startsWith('/consulta/');
}

const partnerPortalOnly = isPartnerLookupPortalMode();

createRoot(document.getElementById('root')!).render(
  partnerPortalOnly ? (
    <PartnerLookupPortal />
  ) : (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <MainApp />
    </Suspense>
  )
);


import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../utils/pwa';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 print:hidden flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2 text-xs font-semibold text-amber-900 shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
      <span>Modo Offline — Sem conexão com o servidor.</span>
    </div>
  );
};

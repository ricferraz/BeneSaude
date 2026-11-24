import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { PrintOrientation } from './PrintOrientationToggle';

interface ActivePortalEntry {
  id: symbol;
  orientation: PrintOrientation;
}

const DYNAMIC_PRINT_STYLE_ID = 'dynamic-print-page-orientation';
const activePortals: ActivePortalEntry[] = [];

const syncPrintPortalState = () => {
  if (typeof document === 'undefined') return;

  if (activePortals.length === 0) {
    document.body.classList.remove('has-print-modal');
    const existing = document.getElementById(DYNAMIC_PRINT_STYLE_ID);
    if (existing) {
      existing.remove();
    }
    return;
  }

  document.body.classList.add('has-print-modal');
  const activeOrientation = activePortals[activePortals.length - 1].orientation;

  let styleEl = document.getElementById(DYNAMIC_PRINT_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = DYNAMIC_PRINT_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: A4 ${activeOrientation}; margin: 8mm; } }`;
};

interface PrintableModalPortalProps {
  children: React.ReactNode;
  orientation?: PrintOrientation;
  overlayClassName?: string;
  cardClassName?: string;
}

/**
 * Invólucro de modal imprimível montado via Portal diretamente em `document.body`.
 *
 * Em `@media print`, a classe `has-print-modal` no `<body>` (e o seletor `:has([data-print-modal="true"])`)
 * oculta integralmente `#root` e qualquer outro elemento da tela de fundo, garantindo que
 * apenas o documento aberto no modal seja enviado para a impressora — tanto ao clicar em
 * "Imprimir" quanto ao pressionar Ctrl+P, já na orientação Retrato ou Paisagem escolhida.
 */
export const PrintableModalPortal: React.FC<PrintableModalPortalProps> = ({
  children,
  orientation = 'portrait',
  overlayClassName = 'fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto',
  cardClassName = 'bg-white rounded-2xl max-w-4xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 my-4 max-h-[95vh] flex flex-col',
}) => {
  const portalIdRef = useRef<symbol>(Symbol('print-portal'));

  useEffect(() => {
    const id = portalIdRef.current;
    const existingIdx = activePortals.findIndex((entry) => entry.id === id);
    if (existingIdx >= 0) {
      activePortals[existingIdx].orientation = orientation;
    } else {
      activePortals.push({ id, orientation });
    }
    syncPrintPortalState();

    return () => {
      const idx = activePortals.findIndex((entry) => entry.id === id);
      if (idx >= 0) {
        activePortals.splice(idx, 1);
      }
      syncPrintPortalState();
    };
  }, [orientation]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      data-print-modal="true"
      data-print-orientation={orientation}
      className={overlayClassName}
    >
      <div data-print-modal-card="true" className={cardClassName}>
        {children}
      </div>
    </div>,
    document.body
  );
};

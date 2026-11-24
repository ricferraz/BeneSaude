import React, { useState, useCallback } from 'react';

export type PrintOrientation = 'portrait' | 'landscape';

export type PrintDocumentType =
  | 'boletos'
  | 'medical_guide'
  | 'receipt'
  | 'cards_batch'
  | 'card_single'
  | 'cash_closing';

const STORAGE_PREFIX = 'benesaude_print_orientation_';

const readSavedOrientation = (
  documentType: PrintDocumentType,
  defaultOrientation: PrintOrientation
): PrintOrientation => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return defaultOrientation;
    }
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${documentType}`);
    if (raw === 'portrait' || raw === 'landscape') {
      return raw;
    }
  } catch {
    // Ignora falhas de acesso ao localStorage (ex: modo privado restrito)
  }
  return defaultOrientation;
};

/**
 * Gerencia a orientação de impressão (Retrato / Paisagem) com persistência independente por tipo de documento.
 */
export const usePrintOrientation = (
  documentType: PrintDocumentType,
  defaultOrientation: PrintOrientation = 'portrait'
): [PrintOrientation, (next: PrintOrientation) => void] => {
  const [orientation, setOrientationState] = useState<PrintOrientation>(() =>
    readSavedOrientation(documentType, defaultOrientation)
  );

  const setOrientation = useCallback(
    (next: PrintOrientation) => {
      setOrientationState(next);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(`${STORAGE_PREFIX}${documentType}`, next);
        }
      } catch {
        // Ignora falhas de gravação no localStorage
      }
    },
    [documentType]
  );

  return [orientation, setOrientation];
};

interface PrintOrientationToggleProps {
  value: PrintOrientation;
  onChange: (value: PrintOrientation) => void;
  compact?: boolean;
  className?: string;
}

const PortraitPageIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3.5" y="1.75" width="9" height="12.5" rx="1.5" />
    <line x1="6" y1="5.25" x2="10" y2="5.25" />
    <line x1="6" y1="8" x2="10" y2="8" />
    <line x1="6" y1="10.75" x2="8.5" y2="10.75" />
  </svg>
);

const LandscapePageIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="1.75" y="3.5" width="12.5" height="9" rx="1.5" />
    <line x1="4.5" y1="6.5" x2="11.5" y2="6.5" />
    <line x1="4.5" y1="9.25" x2="9.5" y2="9.25" />
  </svg>
);

/**
 * Controle segmentado padronizado para alternar entre Retrato e Paisagem nos modais de impressão.
 */
export const PrintOrientationToggle: React.FC<PrintOrientationToggleProps> = ({
  value,
  onChange,
  compact = false,
  className = '',
}) => {
  const btnPadding = compact ? 'px-2.5 py-1' : 'px-2.5 py-1.5';

  return (
    <div
      role="group"
      aria-label="Orientação de impressão"
      className={`inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold print:hidden shrink-0 ${className}`}
    >
      <button
        type="button"
        onClick={() => onChange('portrait')}
        aria-pressed={value === 'portrait'}
        title="Imprimir / gerar PDF em orientação Retrato (vertical)"
        className={`${btnPadding} rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
          value === 'portrait'
            ? 'bg-white text-sky-700 shadow-2xs font-bold'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <PortraitPageIcon className="w-3.5 h-3.5 shrink-0" />
        <span>Retrato</span>
      </button>
      <button
        type="button"
        onClick={() => onChange('landscape')}
        aria-pressed={value === 'landscape'}
        title="Imprimir / gerar PDF em orientação Paisagem (horizontal)"
        className={`${btnPadding} rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
          value === 'landscape'
            ? 'bg-white text-sky-700 shadow-2xs font-bold'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <LandscapePageIcon className="w-3.5 h-3.5 shrink-0" />
        <span>Paisagem</span>
      </button>
    </div>
  );
};

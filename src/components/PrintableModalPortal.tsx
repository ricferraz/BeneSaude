import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

let activePrintModalCount = 0;

interface PrintableModalPortalProps {
  children: React.ReactNode;
  overlayClassName?: string;
  cardClassName?: string;
}

/**
 * Invólucro de modal imprimível montado via Portal diretamente em `document.body`.
 *
 * Em `@media print`, a classe `has-print-modal` no `<body>` (e o seletor `:has([data-print-modal="true"])`)
 * oculta integralmente `#root` e qualquer outro elemento da tela de fundo, garantindo que
 * apenas o documento aberto no modal seja enviado para a impressora — tanto ao clicar em
 * "Imprimir" quanto ao pressionar Ctrl+P, independentemente da profundidade de aninhamento do modal.
 */
export const PrintableModalPortal: React.FC<PrintableModalPortalProps> = ({
  children,
  overlayClassName = 'fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto',
  cardClassName = 'bg-white rounded-2xl max-w-4xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 my-4 max-h-[95vh] flex flex-col',
}) => {
  useEffect(() => {
    activePrintModalCount += 1;
    document.body.classList.add('has-print-modal');

    return () => {
      activePrintModalCount = Math.max(0, activePrintModalCount - 1);
      if (activePrintModalCount === 0) {
        document.body.classList.remove('has-print-modal');
      }
    };
  }, []);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div data-print-modal="true" className={overlayClassName}>
      <div data-print-modal-card="true" className={cardClassName}>
        {children}
      </div>
    </div>,
    document.body
  );
};

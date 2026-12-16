import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';

export interface ExportPdfOptions {
  filename?: string;
  orientation?: 'portrait' | 'landscape';
  scale?: number;
  marginMm?: number;
  autoPrint?: boolean;
  /** Remove padding/borda/sombra da moldura de pré-visualização no clone para evitar margens duplicadas no PDF */
  stripFrameStyles?: boolean;
  /** Padding inferior extra em pixels no clone (padrão 36px para lotes de boletos/carteirinhas; 0 para folhas únicas) */
  extraBottomPaddingPx?: number;
  /** Largura fixa em pixels para normalizar a proporção A4 no clone independente do tamanho da janela */
  captureWidthPx?: number;
}

/**
 * Dispara o diálogo nativo de impressão de forma segura.
 * Tenta executar window.print() capturando qualquer exceção do navegador / iframe sandbox.
 */
export const triggerNativePrint = (): boolean => {
  try {
    window.print();
    return true;
  } catch (err) {
    console.warn('window.print() bloqueado ou indisponível:', err);
    return false;
  }
};

/**
 * Captura um elemento DOM e gera um arquivo PDF completo e de alta resolução para download e impressão física.
 * Utiliza html2canvas-pro com suporte nativo total ao Tailwind v4 (oklch, oklab, lab).
 * 
 * Correções críticas aplicadas:
 * 1. Expansão de contêineres scrollable e remoção de restrições de max-height no documento clonado para não cortar o final do documento.
 * 2. Cálculo explícito de altura para carteirinhas (aspect-[1.586/1]), impedindo que saiam cortadas pela metade.
 * 3. Divisão de fatias página a página (multi-page) via offscreen canvas, garantindo que o último boleto ou carteirinha nunca saia incompleto.
 * 4. Suporte a autoPrint para que o arquivo PDF, ao ser aberto, já solicite a impressão na impressora do usuário.
 */
export const exportElementToPdf = async (
  elementIdOrElement: string | HTMLElement,
  options: ExportPdfOptions = {}
): Promise<boolean> => {
  const {
    filename = 'documento.pdf',
    orientation = 'portrait',
    scale = 2,
    marginMm = 8,
    autoPrint = false,
    stripFrameStyles = false,
    extraBottomPaddingPx = 36,
    captureWidthPx,
  } = options;

  const targetElement =
    typeof elementIdOrElement === 'string'
      ? document.getElementById(elementIdOrElement)
      : elementIdOrElement;

  if (!targetElement) {
    console.error('Elemento para geração de PDF não encontrado:', elementIdOrElement);
    return false;
  }

  try {
    // Guarda posição de rolagem original se aplicável
    const originalScrollTop = targetElement.scrollTop;
    targetElement.scrollTop = 0;

    const canvasPromise = html2canvas(targetElement, {
      scale,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: '#ffffff',
      onclone: (clonedDoc: Document, clonedEl: HTMLElement) => {
        // Encontra o elemento alvo no documento clonado
        const target =
          clonedEl ||
          (typeof elementIdOrElement === 'string'
            ? clonedDoc.getElementById(elementIdOrElement)
            : null);

        if (target) {
          // 1. Desbloqueia todos os ancestrais para que nenhuma rolagem/overflow limite a captura
          let curr: HTMLElement | null = target;
          while (curr && curr !== clonedDoc.body) {
            curr.style.overflow = 'visible';
            curr.style.overflowY = 'visible';
            curr.style.overflowX = 'visible';
            curr.style.maxHeight = 'none';
            curr.style.height = 'auto';
            curr = curr.parentElement;
          }

          // 2. Desbloqueia o próprio elemento e aplica normalização opcional de folha A4
          target.style.overflow = 'visible';
          target.style.overflowY = 'visible';
          target.style.maxHeight = 'none';
          target.style.height = 'auto';

          if (stripFrameStyles) {
            target.style.padding = '0';
            target.style.margin = '0';
            target.style.border = 'none';
            target.style.borderRadius = '0';
            target.style.boxShadow = 'none';
          }

          if (captureWidthPx && captureWidthPx > 0) {
            target.style.width = `${captureWidthPx}px`;
            target.style.maxWidth = 'none';
          }

          if (extraBottomPaddingPx > 0) {
            target.style.paddingBottom = `${extraBottomPaddingPx}px`; // Garante que a linha de corte e rodapé do último item apareçam 100%
          } else if (stripFrameStyles) {
            target.style.paddingBottom = '0px';
          }

          // 3. Corrige proporção de todas as carteirinhas (aspect-[1.586/1]) para não serem cortadas
          const cards = target.querySelectorAll<HTMLElement>('[class*="aspect-"]');
          cards.forEach((card) => {
            const width = card.offsetWidth || 420;
            const calculatedHeight = Math.max(Math.round(width / 1.586), 230);
            card.style.height = `${calculatedHeight}px`;
            card.style.minHeight = `${calculatedHeight}px`;
            card.style.aspectRatio = 'auto';
          });

          // 4. Remove restrição de elementos filhos com scroll
          const internalScrolls = target.querySelectorAll<HTMLElement>(
            '.overflow-y-auto, .overflow-hidden, .overflow-auto'
          );
          internalScrolls.forEach((sc) => {
            sc.style.overflow = 'visible';
            sc.style.maxHeight = 'none';
            sc.style.height = 'auto';
          });
        }
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Tempo limite excedido na renderização do PDF')), 15000)
    );

    const canvas = await Promise.race([canvasPromise, timeoutPromise]);

    // Restaura rolagem no elemento original
    targetElement.scrollTop = originalScrollTop;

    // Inicializa jsPDF com dimensões exatas de página A4
    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidth = orientation === 'portrait' ? 210 : 297;
    const pageHeight = orientation === 'portrait' ? 297 : 210;

    const contentWidth = pageWidth - marginMm * 2;
    const contentHeight = pageHeight - marginMm * 2;

    // Altura proporcional em pixels do canvas correspondente a uma página A4 útil
    const pageCanvasHeightPx = Math.floor((contentHeight * canvas.width) / contentWidth);

    let renderedHeightPx = 0;
    let pageIndex = 0;

    while (renderedHeightPx < canvas.height) {
      // Evita gerar uma página extra praticamente vazia por arredondamento subpixel (<= 4px)
      if (pageIndex > 0 && canvas.height - renderedHeightPx <= 4) {
        break;
      }

      if (pageIndex > 0) {
        pdf.addPage();
      }

      // Altura da fatia a ser desenhada nesta página
      const sliceHeightPx = Math.min(pageCanvasHeightPx, canvas.height - renderedHeightPx);

      // Cria canvas offscreen com dimensões exatas da fatia desta página
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeightPx;
      const ctx = pageCanvas.getContext('2d');

      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

        ctx.drawImage(
          canvas,
          0,
          renderedHeightPx,
          canvas.width,
          sliceHeightPx,
          0,
          0,
          pageCanvas.width,
          sliceHeightPx
        );

        const sliceDataUrl = pageCanvas.toDataURL('image/jpeg', 0.98);
        const sliceHeightMm = (sliceHeightPx * contentWidth) / canvas.width;

        pdf.addImage(
          sliceDataUrl,
          'JPEG',
          marginMm,
          marginMm,
          contentWidth,
          sliceHeightMm,
          undefined,
          'FAST'
        );
      }

      renderedHeightPx += sliceHeightPx;
      pageIndex++;
    }

    if (autoPrint) {
      pdf.autoPrint();
    }

    // Salva o PDF no disco do usuário
    pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
    return true;
  } catch (err) {
    console.error('Erro ao gerar PDF:', err);
    triggerNativePrint();
    return false;
  }
};

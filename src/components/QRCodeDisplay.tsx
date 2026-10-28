import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QRCodeDisplayProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  className?: string;
  title?: string;
}

/**
 * Renderizador de QR Code oficial conforme a norma internacional ISO/IEC 18004.
 * Gera QR Codes 100% legíveis e escaneáveis por qualquer aplicativo bancário (Nubank, Itaú, BB, Caixa, etc.)
 * e câmera de smartphone.
 *
 * Utiliza geração 100% vetorial pura em SVG (sem tags <img> ou carregamentos assíncronos),
 * garantindo:
 * 1. Zero atraso ou travamento no html2canvas-pro e no diálogo nativo de impressão (window.print).
 * 2. Máxima nitidez vetorial impressa em qualquer resolução ou densidade (sem pixelização).
 * 3. Quiet zone (margem de respiro de 2 módulos) embutida no próprio SVG para leitura instantânea.
 */
export const QRCodeDisplay: React.FC<QRCodeDisplayProps> = ({
  value,
  size = 160,
  fgColor = '#0c4a6e',
  bgColor = '#ffffff',
  className = '',
  title,
}) => {
  const qr = useMemo(() => {
    if (!value || typeof value !== 'string') return null;
    try {
      // Nível de correção M (15% de redundância), recomendado para boletos bancários e pagamentos Pix
      const q = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const numModules = q.modules.size;
      const margin = 2; // Quiet zone de 2 módulos conforme norma
      const totalSize = numModules + margin * 2;

      // Monta os módulos pretos em um único path contínuo para renderização ultrarrápida
      let path = '';
      for (let r = 0; r < numModules; r++) {
        for (let c = 0; c < numModules; c++) {
          if (q.modules.get(r, c)) {
            path += `M${c + margin},${r + margin}h1v1h-1z `;
          }
        }
      }

      return { totalSize, path };
    } catch (err) {
      console.error('Falha ao gerar matriz QR Code:', err);
      return null;
    }
  }, [value]);

  if (!value || !qr) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-slate-400 text-[10px] rounded-lg ${className}`}
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        QR Code Indisponível
      </div>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${qr.totalSize} ${qr.totalSize}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={`block select-none ${className}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        maxWidth: '100%',
        backgroundColor: bgColor,
      }}
      role="img"
      aria-label={title || `QR Code Pix: ${value.slice(0, 30)}...`}
    >
      <rect width={qr.totalSize} height={qr.totalSize} fill={bgColor} />
      <path d={qr.path} fill={fgColor} />
    </svg>
  );
};

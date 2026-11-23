import React from 'react';
import { QRCodeDisplay } from './QRCodeDisplay';
import { ShieldCheck, Wifi, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { CompanySettings } from '../types';
import { formatRelationshipBR } from '../utils/formatters';

interface DigitalCardItemProps {
  clientName: string;
  patientName: string;
  role: 'Titular' | 'Dependente';
  relationshipLabel?: string;
  cardNumber: string;
  cpf: string;
  planName: string;
  status: 'active' | 'overdue' | 'blocked' | 'cancelled';
  validUntil?: string;
  settings?: CompanySettings;
  systemName?: string;
  logoUrl?: string;
  onSimulateScan?: () => void;
}

export const DigitalCardItem: React.FC<DigitalCardItemProps> = ({
  clientName,
  patientName,
  role,
  relationshipLabel,
  cardNumber,
  cpf,
  planName,
  status,
  validUntil = '12/2027',
  settings,
  systemName: propSystemName,
  logoUrl: propLogoUrl,
  onSimulateScan,
}) => {
  const isBlocked = status === 'overdue' || status === 'blocked';
  const effectiveSystemName = settings?.systemName || propSystemName || 'BeneSaúde Card';
  const effectiveLogoUrl = settings?.logoUrl || propLogoUrl;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Container do Cartão Físico/Digital com proporção realista */}
      <div 
        className={`relative w-full max-w-md aspect-[1.586/1] min-h-[225px] sm:min-h-[240px] rounded-2xl p-6 text-white shadow-xl overflow-hidden transition-all duration-300 ${
          isBlocked 
            ? 'bg-gradient-to-br from-slate-800 via-rose-950 to-slate-900 border border-rose-500/30' 
            : 'bg-gradient-to-br from-sky-900 via-cyan-800 to-slate-900 border border-sky-400/20'
        }`}
      >
        {/* Padrões sutis de fundo médico/linhas curvas */}
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="card-pattern" width="40" height="40" patternUnits="userSpaceOnUse">
                <circle cx="20" cy="20" r="1.5" fill="white" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#card-pattern)" />
            <path d="M-50,150 Q150,-50 350,150 T750,150" fill="none" stroke="white" strokeWidth="2" opacity="0.3" />
            <path d="M-50,220 Q150,20 350,220 T750,220" fill="none" stroke="white" strokeWidth="1.5" opacity="0.2" />
          </svg>
        </div>

        {/* Linha superior: Marca e Chip */}
        <div className="relative z-10 flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            {effectiveLogoUrl ? (
              <div className="h-7 px-1.5 py-0.5 rounded-md bg-white/90 flex items-center justify-center">
                <img
                  src={effectiveLogoUrl}
                  alt={effectiveSystemName}
                  className="h-5 max-w-[65px] object-contain"
                />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-md bg-white/20 backdrop-blur-xs flex items-center justify-center text-white border border-white/30">
                <ShieldCheck className="w-5 h-5 text-sky-200" />
              </div>
            )}
            <div>
              <div className="text-sm font-extrabold tracking-wider text-white uppercase">
                {effectiveSystemName}
              </div>
              <div className="text-[10px] tracking-widest text-sky-200 uppercase font-medium">
                Cartão de Benefícios
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Símbolo Contactless */}
            <Wifi className="w-5 h-5 text-slate-300 rotate-90 opacity-80" />
            {/* Status visual sutil */}
            <span className={`text-[10px] font-semibold tracking-wider px-2 py-0.5 rounded-sm uppercase ${
              isBlocked ? 'bg-rose-500/80 text-white' : 'bg-emerald-500/80 text-white'
            }`}>
              {isBlocked ? 'Suspenso' : 'Ativo'}
            </span>
          </div>
        </div>

        {/* Área intermediária: Chip metálico e QR Code integrado */}
        <div className="relative z-10 flex items-center justify-between mb-3">
          {/* Chip metálico gráfico */}
          <div className="w-11 h-8 rounded-md bg-gradient-to-br from-amber-200 via-amber-300 to-amber-500 border border-amber-600/50 shadow-inner flex items-center justify-center relative overflow-hidden">
            <div className="w-full h-[1px] bg-amber-800/40 absolute top-2"></div>
            <div className="w-full h-[1px] bg-amber-800/40 absolute bottom-2"></div>
            <div className="h-full w-[1px] bg-amber-800/40 absolute left-3"></div>
            <div className="h-full w-[1px] bg-amber-800/40 absolute right-3"></div>
          </div>

          {/* QR Code de validação */}
          <div className="bg-white p-1 rounded-md shadow-xs border border-white/40">
            <QRCodeDisplay 
              value={`${effectiveSystemName.toUpperCase()}|CARD:${cardNumber}|CPF:${cpf}|STATUS:${status}`} 
              size={56}
              fgColor={isBlocked ? '#881337' : '#0c4a6e'}
            />
          </div>
        </div>

        {/* Número do Cartão */}
        <div className="relative z-10 font-mono tracking-widest text-base sm:text-lg font-bold text-slate-100 tabular-nums drop-shadow-sm mb-3">
          {cardNumber}
        </div>

        {/* Rodapé do Cartão: Nome do Paciente, Validade e Plano */}
        <div className="relative z-10 flex items-end justify-between text-xs">
          <div className="max-w-[70%]">
            <div className="text-[10px] text-slate-300 uppercase tracking-wider">
              {role === 'Titular' ? 'Beneficiário Titular' : `Dependente (${formatRelationshipBR(relationshipLabel)})`}
            </div>
            <div className="font-semibold text-white tracking-wide truncate text-sm">
              {patientName}
            </div>
            {role === 'Dependente' && (
              <div className="text-[10px] text-slate-300 truncate">
                Titular: {clientName}
              </div>
            )}
          </div>

          <div className="text-right">
            <div className="text-[9px] text-slate-300 uppercase tracking-wider">Validade</div>
            <div className="font-mono text-xs font-semibold tabular-nums text-white">
              {validUntil}
            </div>
            <div className="text-[9px] text-sky-200/90 font-medium truncate max-w-[100px]">
              {planName}
            </div>
          </div>
        </div>
      </div>

      {/* Ação de simulação de escaneamento */}
      {onSimulateScan && (
        <button
          onClick={onSimulateScan}
          data-html2canvas-ignore="true"
          className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
        >
          {isBlocked ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
              <span>Testar Validação de Recepção (Simular Leitura)</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Testar Validação de Recepção (Simular Leitura)</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};

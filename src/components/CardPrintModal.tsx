import React, { useState } from 'react';
import { QRCodeDisplay } from './QRCodeDisplay';
import { formatCPF } from '../utils/formatters';
import { exportElementToPdf, triggerNativePrint } from '../utils/printPdf';
import { PrintableModalPortal } from './PrintableModalPortal';
import { PrintOrientationToggle, usePrintOrientation } from './PrintOrientationToggle';
import { X, Printer, ShieldCheck, Wifi, Download, Loader2 } from 'lucide-react';
import { CompanySettings } from '../types';

export interface PrintableCardData {
  clientName: string;
  patientName: string;
  role: 'Titular' | 'Dependente';
  relationshipLabel?: string;
  cardNumber: string;
  cpf: string;
  planName: string;
  status: 'active' | 'overdue' | 'blocked' | 'cancelled';
  validUntil?: string;
}

interface CardPrintModalProps {
  cards: PrintableCardData[];
  settings?: CompanySettings;
  onClose: () => void;
}

export const CardPrintModal: React.FC<CardPrintModalProps> = ({
  cards,
  settings,
  onClose,
}) => {
  const [orientation, setOrientation] = usePrintOrientation('cards_batch');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const systemName = settings?.systemName || 'BeneSaúde Card';
  const logoUrl = settings?.logoUrl;
  const companyName = settings?.companyName || 'BeneSaúde Benefícios';
  const companyCnpj = settings?.cnpj || '12.345.678/0001-90';
  const companyPhone = settings?.phone || '(11) 98765-4321';

  const handlePrint = async () => {
    setIsGeneratingPdf(true);
    try {
      const printed = triggerNativePrint();
      if (!printed) {
        const filename = `imprimir_carteirinhas_${cards.length}beneficiarios_${Date.now()}`;
        await exportElementToPdf('printable-cards-content', {
          filename,
          orientation,
          scale: 2,
          marginMm: 8,
          autoPrint: true,
        });
      }
    } catch (err) {
      console.error('Erro ao acionar impressão de carteirinhas:', err);
      triggerNativePrint();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const filename = `carteirinhas_${cards.length}beneficiarios_${Date.now()}`;
      await exportElementToPdf('printable-cards-content', {
        filename,
        orientation,
        scale: 2,
        marginMm: 8,
      });
    } catch (err) {
      console.error('Erro ao baixar PDF das carteirinhas:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <PrintableModalPortal
      orientation={orientation}
      overlayClassName="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto"
      cardClassName={`bg-white rounded-2xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 my-4 max-h-[95vh] flex flex-col transition-[max-width] duration-200 ${
        orientation === 'landscape' ? 'max-w-5xl' : 'max-w-2xl'
      }`}
    >
        {/* Header do Modal (oculto na impressão) */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-4 border-b border-slate-200 shrink-0 print:hidden mb-4 gap-3">
          <div className="flex items-center gap-2.5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={systemName}
                className="h-9 max-w-[80px] object-contain rounded-lg p-0.5 bg-slate-50 border border-slate-200"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center font-bold">
                <ShieldCheck className="w-5 h-5" />
              </div>
            )}
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Impressão de Carteirinhas ({cards.length})
              </h3>
              <p className="text-xs text-slate-500">
                Cartões em alta resolução com dados completos e QR Code de validação.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto justify-end">
            <PrintOrientationToggle value={orientation} onChange={setOrientation} compact />
            {/* Botão de Salvar em PDF Real (.pdf) */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              title="Gerar e baixar arquivo PDF diretamente no computador"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Gerando PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Salvar PDF (.pdf)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              title="Preparar e enviar para a impressora"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Imprimindo...</span>
                </>
              ) : (
                <>
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir</span>
                </>
              )}
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Lista de Carteirinhas para Impressão com ID para captura html2canvas */}
        <div
          id="printable-cards-content"
          data-print-content="true"
          className="flex-1 overflow-y-auto pr-1 pb-6 print:overflow-visible bg-white"
        >
          <div
            className={
              orientation === 'landscape'
                ? 'grid grid-cols-1 md:grid-cols-2 gap-6 print:grid-cols-2 print:gap-6'
                : 'space-y-6 print:space-y-8'
            }
          >
          {cards.map((c, idx) => {
            const isBlocked = c.status === 'overdue' || c.status === 'blocked';

            return (
              <div
                key={c.cardNumber || idx}
                className={
                  orientation === 'landscape'
                    ? 'w-full print:break-inside-avoid print:py-2'
                    : 'max-w-md mx-auto print:max-w-none print:mx-0 print:break-inside-avoid print:py-4'
                }
              >
                {/* Cartão Estilizado Frente com altura mínima garantida */}
                <div
                  className={`relative w-full aspect-[1.586/1] min-h-[225px] sm:min-h-[240px] rounded-2xl p-5 text-white shadow-md overflow-hidden border print:border-black print:rounded-xl ${
                    isBlocked
                      ? 'bg-gradient-to-br from-slate-900 via-rose-950 to-slate-900 border-rose-500/40'
                      : 'bg-gradient-to-br from-sky-900 via-cyan-900 to-slate-900 border-sky-400/30'
                  }`}
                >
                  {/* Top Bar do Cartão */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      {logoUrl ? (
                        <div className="h-7 px-1.5 py-0.5 rounded-md bg-white/90 flex items-center justify-center">
                          <img
                            src={logoUrl}
                            alt={systemName}
                            className="h-5 max-w-[65px] object-contain"
                          />
                        </div>
                      ) : (
                        <div className="w-7 h-7 rounded-md bg-white/20 backdrop-blur-xs flex items-center justify-center text-white border border-white/30">
                          <ShieldCheck className="w-4 h-4 text-sky-200" />
                        </div>
                      )}
                      <div>
                        <div className="text-xs font-extrabold tracking-wider text-white uppercase">
                          {systemName}
                        </div>
                        <div className="text-[9px] tracking-widest text-sky-200 uppercase font-medium">
                          Cartão de Benefícios
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Wifi className="w-4 h-4 text-slate-300 rotate-90 opacity-80" />
                      <span
                        className={`text-[9px] font-bold px-2 py-0.5 rounded-sm uppercase ${
                          isBlocked ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {isBlocked ? 'Suspenso' : 'Ativo'}
                      </span>
                    </div>
                  </div>

                  {/* Meio: Chip Metálico e QR Code */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-7 rounded-md bg-gradient-to-br from-amber-200 via-amber-300 to-amber-500 border border-amber-600/50 shadow-inner flex items-center justify-center relative overflow-hidden">
                      <div className="w-full h-[1px] bg-amber-800/40 absolute top-2"></div>
                      <div className="w-full h-[1px] bg-amber-800/40 absolute bottom-2"></div>
                      <div className="h-full w-[1px] bg-amber-800/40 absolute left-3"></div>
                      <div className="h-full w-[1px] bg-amber-800/40 absolute right-3"></div>
                    </div>

                    <div className="bg-white p-1 rounded-md shadow-xs border border-white/40">
                      <QRCodeDisplay
                        value={`${systemName.toUpperCase()}|CARD:${c.cardNumber}|CPF:${c.cpf}|NOME:${c.patientName}`}
                        size={56}
                        fgColor="#0c4a6e"
                      />
                    </div>
                  </div>

                  {/* Número do Cartão */}
                  <div className="mb-2">
                    <div className="font-mono text-sm tracking-widest text-white/95 font-bold drop-shadow-xs">
                      {c.cardNumber}
                    </div>
                  </div>

                  {/* Rodapé do Cartão */}
                  <div className="flex items-end justify-between text-xs">
                    <div>
                      <div className="text-[9px] text-sky-200 uppercase tracking-wider font-semibold">
                        {c.role === 'Titular' ? 'Titular' : `Dependente (${c.relationshipLabel || 'Familiar'})`}
                      </div>
                      <div className="font-bold text-white text-sm tracking-wide truncate max-w-[220px]">
                        {c.patientName}
                      </div>
                      <div className="text-[10px] text-slate-300 font-mono">
                        CPF: {formatCPF(c.cpf)}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[9px] text-sky-200 uppercase tracking-wider font-semibold">
                        Plano
                      </div>
                      <div className="font-bold text-white text-xs truncate max-w-[120px]">
                        {c.planName}
                      </div>
                      <div className="text-[9px] text-slate-300">
                        Validade: {c.validUntil || '12/2027'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Verso Informativo para Impressão com Dados da Empresa */}
                <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-xl text-[10px] text-slate-600 space-y-1 print:bg-white print:border-black print:rounded-none">
                  <div className="font-bold text-slate-800 flex items-center justify-between">
                    <span>Instruções de Atendimento na Rede Credenciada:</span>
                    <span className="font-mono">{companyName} · CNPJ: {companyCnpj}</span>
                  </div>
                  <div>
                    1. Apresente este cartão junto a um documento oficial com foto (RG ou CNH).
                  </div>
                  <div>
                    2. Válido em toda a rede de clínicas, laboratórios de exames e farmácias conveniadas.
                  </div>
                  <div className="text-slate-500 pt-0.5">
                    Central de Atendimento ao Beneficiário: {companyPhone} · Atendimento 24h
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>

        {/* Rodapé de Ações (oculto na impressão) */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between shrink-0 print:hidden mt-4 gap-3">
          <div className="text-xs text-slate-500">
            Total a imprimir: <strong className="text-slate-900">{cards.length} carteirinha(s)</strong>
            {' · '}
            <span className="font-semibold text-slate-700">
              {orientation === 'landscape' ? 'Paisagem' : 'Retrato'}
            </span>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Fechar
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Gerando PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Salvar PDF (.pdf)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Imprimindo...</span>
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4" />
                  <span>Imprimir</span>
                </>
              )}
            </button>
          </div>
        </div>
    </PrintableModalPortal>
  );
};

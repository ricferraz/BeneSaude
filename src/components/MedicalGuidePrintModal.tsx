import React, { useRef, useState } from 'react';
import { MedicalGuide, CompanySettings } from '../types';
import {
  formatCurrency,
  formatCPF,
  formatRelationshipBR,
  formatCategoryBR,
} from '../utils/formatters';
import { exportElementToPdf, triggerNativePrint } from '../utils/printPdf';
import { Printer, X, ShieldCheck, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { QRCodeDisplay } from './QRCodeDisplay';
import { PrintableModalPortal } from './PrintableModalPortal';
import { PrintOrientationToggle, usePrintOrientation } from './PrintOrientationToggle';

interface MedicalGuidePrintModalProps {
  guide: MedicalGuide;
  settings?: CompanySettings;
  onClose: () => void;
}

export const MedicalGuidePrintModal: React.FC<MedicalGuidePrintModalProps> = ({
  guide,
  settings,
  onClose,
}) => {
  const printAreaRef = useRef<HTMLDivElement>(null);
  const [orientation, setOrientation] = usePrintOrientation('medical_guide');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const systemName = settings?.systemName || 'BeneSaúde Card';
  const companyName = settings?.companyName || 'BeneSaúde Benefícios & Saúde Suplementar Ltda';
  const cnpj = settings?.cnpj || '48.912.345/0001-48';
  const phone = settings?.phone || '(11) 3456-7890';
  const email = settings?.email || 'atendimento@benesaudecard.com.br';
  const address = settings?.address
    ? `${settings.address.street}, ${settings.address.number} ${settings.address.complement || ''} - ${settings.address.neighborhood}, ${settings.address.city}/${settings.address.state}`
    : 'Av. Paulista, 1200 - São Paulo/SP';

  const safeGuideFileCode = guide.guideNumber.replace(/[^a-zA-Z0-9_-]/g, '_');

  const isLandscape = orientation === 'landscape';

  const getPdfCaptureOptions = (autoPrint = false) => ({
    filename: `guia_${safeGuideFileCode}`,
    orientation,
    scale: 2,
    marginMm: 8,
    autoPrint,
    stripFrameStyles: true,
    extraBottomPaddingPx: 0,
    captureWidthPx: isLandscape ? 1062 : 733,
  });

  const handlePrint = async () => {
    setIsGeneratingPdf(true);
    try {
      const printed = triggerNativePrint();
      if (!printed) {
        await exportElementToPdf('printable-guide-content', getPdfCaptureOptions(true));
      }
    } catch (err) {
      console.error('Erro ao imprimir guia médica:', err);
      triggerNativePrint();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      await exportElementToPdf('printable-guide-content', getPdfCaptureOptions(false));
    } catch (err) {
      console.error('Erro ao salvar PDF da guia médica:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // URL de validação para o QR Code da guia
  const validationPayload = `https://benesaude.com.br/validar-guia?codigo=${guide.guideNumber}&cpf=${guide.patientCpf.replace(/\D/g, '')}`;

  const hasMultipleItems = guide.items && guide.items.length > 1;

  return (
    <PrintableModalPortal
      orientation={orientation}
      overlayClassName="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      cardClassName={`bg-white rounded-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[95vh] flex flex-col transition-[max-width] duration-200 ${
        isLandscape ? 'max-w-6xl' : 'max-w-4xl'
      }`}
    >
        {/* Header Modal com Botões Salvar PDF e Imprimir */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 mb-4 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Guia de Autorização de Atendimento Médico (A4)
              </h3>
              <p className="text-xs text-slate-500">
                Guia Nº {guide.guideNumber} • Documento oficial emitido em formato A4 ({isLandscape ? 'Paisagem' : 'Retrato'})
                {hasMultipleItems && ` • ${guide.items!.length} procedimentos autorizados`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto justify-end">
            <PrintOrientationToggle value={orientation} onChange={setOrientation} />
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer whitespace-nowrap disabled:opacity-60"
              title="Gerar e baixar arquivo PDF da guia médica"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Gerando PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Salvar PDF (.pdf)</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Imprimindo...</span>
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4" />
                  <span>Imprimir Guia A4</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar pré-visualização da guia"
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Visualização de Impressão A4 */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-100/70 rounded-xl flex justify-center items-start print:p-0 print:bg-white print:rounded-none print:overflow-visible print:block">
          <div
            id="printable-guide-content"
            data-print-content="true"
            ref={printAreaRef}
            className={`w-full bg-white shadow-md border border-slate-300 text-slate-900 font-sans leading-snug print:shadow-none print:border-none print:p-0 print:max-w-none print:w-full ${
              isLandscape
                ? 'max-w-[1040px] p-5 text-[10.5px]'
                : 'max-w-[760px] p-6 text-[11px]'
            }`}
          >
            {/* Topo Oficial Timbrado */}
            <div
              className={`print-avoid-break flex items-start justify-between gap-4 border-b-2 border-slate-900 ${
                isLandscape ? 'pb-2' : 'pb-2.5'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <div
                    className={`rounded-md bg-sky-700 text-white flex items-center justify-center font-bold shrink-0 ${
                      isLandscape ? 'w-6 h-6' : 'w-7 h-7'
                    }`}
                  >
                    <ShieldCheck className={isLandscape ? 'w-4 h-4' : 'w-4 h-4'} />
                  </div>
                  <span
                    className={`font-black tracking-tight uppercase text-slate-950 leading-none ${
                      isLandscape ? 'text-sm' : 'text-base'
                    }`}
                  >
                    {systemName}
                  </span>
                </div>
                <div className="text-[10.5px] font-semibold text-slate-700 leading-tight">{companyName}</div>
                <div className="text-[9.5px] text-slate-500 leading-tight">
                  CNPJ: {cnpj} • Fone: {phone}
                </div>
                <div className="text-[9.5px] text-slate-500 leading-tight">{address}</div>
              </div>

              <div className="text-right space-y-0.5 shrink-0">
                <div className="text-[10px] uppercase font-extrabold px-2.5 py-0.5 bg-sky-100 text-sky-950 border border-sky-300 rounded inline-block leading-tight">
                  GUIA DE AUTORIZAÇÃO MÉDICA
                </div>
                <div className="text-xs font-mono font-black text-slate-900 tracking-wider tabular-nums">
                  Nº {guide.guideNumber}
                </div>
                <div className="text-[9.5px] text-slate-500 leading-tight">
                  Emitida em: <span className="font-semibold text-slate-800 font-mono tabular-nums">{guide.issuedAt}</span>
                </div>
                <div className="text-[9.5px] text-slate-500 leading-tight">
                  Válida até: <span className="font-bold text-rose-700 font-mono tabular-nums">{guide.validUntil}</span> (30 dias)
                </div>
              </div>
            </div>

            {/* Status e Identificação do Plano */}
            <div
              className={`print-avoid-break grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-md ${
                isLandscape ? 'my-2 px-3 py-1.5' : 'my-2.5 px-3 py-2'
              }`}
            >
              <div className="min-w-0">
                <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                  Tipo de Atendimento
                </span>
                <span className="text-[11px] font-bold text-sky-900 leading-tight block">
                  {guide.isMember ? `Conveniado ${systemName}` : 'Atendimento Particular / Avulso'}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                  Nº da Carteirinha
                </span>
                <span className="text-[11px] font-mono font-bold tabular-nums text-slate-900 leading-tight block">
                  {guide.cardNumber}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                  Situação da Guia
                </span>
                <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1 leading-tight">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>AUTORIZADA / LIBERADA</span>
                </span>
              </div>
            </div>

            {/* Blocos 1 e 2: Empilhados no Retrato; Lado a Lado no Paisagem */}
            <div className={isLandscape ? 'grid grid-cols-2 gap-2.5 mb-2.5 items-stretch' : 'space-y-2.5 mb-2.5'}>
              {/* 1. Dados do Paciente e Titular */}
              <div className="print-avoid-break border border-slate-200 rounded-md overflow-hidden flex flex-col">
                <div className="bg-slate-100 px-3 py-1 border-b border-slate-200 font-bold text-slate-800 text-[10px] uppercase tracking-wide">
                  1. Identificação do Paciente
                </div>
                <div className="px-3 py-2 grid grid-cols-12 gap-x-3 gap-y-1.5 flex-1">
                  <div className="col-span-7 min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                      Nome do Paciente
                    </span>
                    <span className="text-xs font-bold text-slate-950 leading-tight block">{guide.patientName}</span>
                  </div>
                  <div className="col-span-5 min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                      CPF do Paciente
                    </span>
                    <span className="text-[11px] font-mono font-bold tabular-nums text-slate-900 leading-tight block">
                      {formatCPF(guide.patientCpf)}
                    </span>
                  </div>
                  <div className="col-span-4 min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                      Condição
                    </span>
                    <span className="text-[11px] font-semibold text-slate-800 leading-tight block">
                      {formatRelationshipBR(guide.patientRole)}
                    </span>
                  </div>
                  <div className="col-span-8 min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                      Titular do Plano
                    </span>
                    <span className="text-[11px] font-semibold text-slate-800 leading-tight block">{guide.clientName}</span>
                  </div>
                </div>
              </div>

              {/* 2. Dados do Prestador Credenciado */}
              <div className="print-avoid-break border border-slate-200 rounded-md overflow-hidden flex flex-col">
                <div className="bg-slate-100 px-3 py-1 border-b border-slate-200 font-bold text-slate-800 text-[10px] uppercase tracking-wide">
                  2. Prestador Credenciado / Centro de Atendimento
                </div>
                <div className="px-3 py-2 grid grid-cols-12 gap-x-3 gap-y-1.5 flex-1">
                  <div className="col-span-7 min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                      Médico / Clínica Parceira
                    </span>
                    <span className="text-xs font-bold text-slate-950 leading-tight block">{guide.partnerName}</span>
                  </div>
                  <div className="col-span-5 min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                      Telefone para Agendamento
                    </span>
                    <span className="text-[11px] font-semibold text-slate-900 leading-tight block">
                      {guide.partnerPhone || 'Consulte a rede'}
                    </span>
                  </div>
                  <div className="col-span-12 min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                      Endereço de Atendimento
                    </span>
                    <span className="text-[10.5px] text-slate-800 leading-snug block">
                      {guide.partnerAddress || 'Endereço cadastrado na rede credenciada'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Procedimentos e Especialidades Autorizadas */}
            <div
              className={`border border-slate-200 rounded-md overflow-hidden ${
                isLandscape ? 'mb-2.5' : 'mb-3'
              } ${hasMultipleItems ? '' : 'print-avoid-break'}`}
            >
              <div className="bg-slate-100 px-3 py-1 border-b border-slate-200 font-bold text-slate-800 text-[10px] uppercase tracking-wide flex items-center justify-between gap-2">
                <span>3. Procedimentos e Exames Autorizados</span>
                {hasMultipleItems && (
                  <span className="text-[9.5px] font-semibold text-slate-600 normal-case">
                    Total de {guide.items!.length} itens nesta guia
                  </span>
                )}
              </div>

              {hasMultipleItems ? (
                /* TABELA DETALHADA COMPACTA DE MÚLTIPLOS EXAMES / PROCEDIMENTOS */
                <div className="px-3 py-2 space-y-1.5">
                  <table className="w-full text-left text-[10.5px] border border-slate-200 rounded overflow-hidden border-collapse">
                    <thead className="bg-slate-50 text-slate-600 text-[9px] uppercase font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-1 w-7">#</th>
                        <th className="px-2.5 py-1">Procedimento / Exame</th>
                        <th className="px-2.5 py-1">Categoria</th>
                        <th className="px-2.5 py-1 text-right whitespace-nowrap">Preço Balcão</th>
                        <th className="px-2.5 py-1 text-right whitespace-nowrap">Valor Autorizado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {guide.items!.map((item, idx) => (
                        <tr key={item.id || idx} className="print-avoid-break">
                          <td className="px-2.5 py-1 text-slate-400 font-mono tabular-nums text-[9.5px]">{idx + 1}</td>
                          <td className="px-2.5 py-1 font-bold text-slate-900 leading-tight">{item.name}</td>
                          <td className="px-2.5 py-1 text-slate-600 text-[10px] whitespace-nowrap">
                            {formatCategoryBR(item.category)}
                          </td>
                          <td className="px-2.5 py-1 text-right text-slate-400 font-mono tabular-nums line-through text-[10px] whitespace-nowrap">
                            {formatCurrency(item.privatePrice)}
                          </td>
                          <td className="px-2.5 py-1 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                            {formatCurrency(guide.isMember ? item.memberPrice : item.privatePrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 font-bold border-t border-slate-300">
                      <tr className="print-avoid-break">
                        <td colSpan={4} className="px-2.5 py-1.5 text-right text-slate-800 uppercase text-[10px]">
                          Valor Total Autorizado:
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-xs text-slate-950 font-black whitespace-nowrap">
                          {formatCurrency(guide.chargedAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>

                  {guide.notes && (
                    <div className="text-[10px] text-slate-600 italic leading-snug pt-0.5">
                      <strong>Observações do encaminhamento:</strong> {guide.notes}
                    </div>
                  )}
                </div>
              ) : (
                /* EXIBIÇÃO COMPACTA DE PROCEDIMENTO ÚNICO */
                <div className="px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                        Serviço / Especialidade ({formatCategoryBR(guide.category)})
                      </span>
                      <span className="text-sm font-black text-sky-950 leading-tight block">{guide.specialtyName}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[9px] uppercase font-bold text-slate-500 block leading-none mb-0.5">
                        Valor Autorizado
                      </span>
                      <span className="text-sm font-mono font-bold tabular-nums text-slate-900 leading-tight block">
                        {formatCurrency(guide.chargedAmount)}
                      </span>
                    </div>
                  </div>

                  {guide.notes && (
                    <div className="text-[10px] text-slate-600 italic leading-snug pt-0.5 border-t border-slate-100">
                      <strong>Observações do encaminhamento:</strong> {guide.notes}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Validação Digital e Protocolo */}
            <div
              className={`print-avoid-break bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between gap-3 ${
                isLandscape ? 'mb-2.5 px-3 py-1.5' : 'mb-3 px-3 py-2'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-[11px] font-bold text-slate-900 leading-tight">Autenticação e Validação Digital</div>
                <div className="text-[9.5px] text-slate-600 font-mono tabular-nums break-all leading-tight">
                  CHAVE: {guide.id.toUpperCase()}-{guide.guideNumber.replace(/\D/g, '')}-OK
                </div>
                <div className="text-[9.5px] text-slate-500 leading-snug">
                  Apresente este documento impresso ou digital juntamente com documento oficial com foto e a carteirinha na recepção do prestador credenciado.
                </div>
              </div>
              <div className="shrink-0 flex flex-col items-center">
                <QRCodeDisplay value={validationPayload} size={isLandscape ? 58 : 66} />
                <span className="text-[8.5px] font-mono text-slate-500 mt-0.5 leading-none">Validação Online</span>
              </div>
            </div>

            {/* Campos de Assinatura e Carimbo para Impressão */}
            <div
              className={`print-avoid-break border-t border-slate-300 grid grid-cols-2 gap-6 text-center ${
                isLandscape ? 'pt-2.5 text-[10.5px]' : 'pt-3 text-[11px]'
              }`}
            >
              <div>
                <div className={`border-b border-slate-400 mb-1 ${isLandscape ? 'h-7' : 'h-8'}`}></div>
                <span className="font-bold text-slate-900 block leading-tight">{guide.patientName}</span>
                <span className="text-[9.5px] text-slate-500 leading-tight block">
                  Assinatura do Paciente / Responsável
                </span>
              </div>
              <div>
                <div className={`border-b border-slate-400 mb-1 ${isLandscape ? 'h-7' : 'h-8'}`}></div>
                <span className="font-bold text-slate-900 block leading-tight">{guide.partnerName}</span>
                <span className="text-[9.5px] text-slate-500 leading-tight block">
                  Carimbo e Assinatura do Prestador (Data Atendimento: ___/___/_____)
                </span>
              </div>
            </div>

            {/* Rodapé institucional */}
            <div className="print-avoid-break mt-2.5 pt-2 border-t border-slate-200 text-center text-[9px] text-slate-500 leading-tight">
              {systemName} • Central de Atendimento ao Credenciado e Associado: {phone} • {email}
            </div>
          </div>
        </div>

        {/* Rodapé do Modal */}
        <div className="pt-4 flex justify-end gap-2.5 print:hidden shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-60"
          >
            {isGeneratingPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Gerando PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Salvar PDF (.pdf)</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={isGeneratingPdf}
            className="inline-flex items-center gap-1.5 px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-60"
          >
            {isGeneratingPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Imprimindo...</span>
              </>
            ) : (
              <>
                <Printer className="w-4 h-4" />
                <span>Imprimir A4</span>
              </>
            )}
          </button>
        </div>
    </PrintableModalPortal>
  );
};

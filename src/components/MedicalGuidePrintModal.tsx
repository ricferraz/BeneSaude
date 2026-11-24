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

  const handlePrint = async () => {
    setIsGeneratingPdf(true);
    try {
      const printed = triggerNativePrint();
      if (!printed) {
        await exportElementToPdf('printable-guide-content', {
          filename: `guia_${safeGuideFileCode}`,
          orientation,
          scale: 2,
          marginMm: 8,
          autoPrint: true,
        });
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
      await exportElementToPdf('printable-guide-content', {
        filename: `guia_${safeGuideFileCode}`,
        orientation,
        scale: 2,
        marginMm: 8,
      });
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
      cardClassName={`bg-white rounded-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[95vh] flex flex-col transition-[max-width] duration-200 ${
        orientation === 'landscape' ? 'max-w-5xl' : 'max-w-4xl'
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
                Guia Nº {guide.guideNumber} • Documento oficial emitido em formato A4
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
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Visualização de Impressão A4 */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-100/70 rounded-xl flex justify-center print:p-0 print:bg-white print:rounded-none print:overflow-visible print:block">
          <div
            id="printable-guide-content"
            data-print-content="true"
            ref={printAreaRef}
            className={`w-full bg-white p-8 sm:p-12 shadow-md border border-slate-300 text-slate-900 font-sans text-xs leading-relaxed print:shadow-none print:border-none print:p-0 print:max-w-none print:w-full ${
              orientation === 'landscape' ? 'max-w-4xl' : 'max-w-3xl'
            }`}
          >
            {/* Topo Oficial Timbrado */}
            <div className="flex items-start justify-between pb-6 border-b-2 border-slate-900">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-sky-700 text-white flex items-center justify-center font-bold">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <span className="text-lg font-black tracking-tight uppercase text-slate-950">
                    {systemName}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-700">{companyName}</div>
                <div className="text-[10px] text-slate-500">CNPJ: {cnpj} • Fone: {phone}</div>
                <div className="text-[10px] text-slate-500">{address}</div>
              </div>

              <div className="text-right space-y-1">
                <div className="text-xs uppercase font-extrabold px-3 py-1 bg-sky-100 text-sky-950 border border-sky-300 rounded-md inline-block">
                  GUIA DE AUTORIZAÇÃO MÉDICA
                </div>
                <div className="text-sm font-mono font-black text-slate-900 tracking-wider">
                  Nº {guide.guideNumber}
                </div>
                <div className="text-[10px] text-slate-500">
                  Emitida em: <span className="font-semibold text-slate-800">{guide.issuedAt}</span>
                </div>
                <div className="text-[10px] text-slate-500">
                  Válida até: <span className="font-bold text-rose-700">{guide.validUntil}</span> (30 dias)
                </div>
              </div>
            </div>

            {/* Status e Identificação do Plano */}
            <div className="my-5 grid grid-cols-3 gap-3 bg-slate-50 p-3.5 border border-slate-200 rounded-lg">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Tipo de Atendimento</span>
                <span className="text-xs font-bold text-sky-900">
                  {guide.isMember ? `Conveniado ${systemName}` : 'Atendimento Particular / Avulso'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Nº da Carteirinha</span>
                <span className="text-xs font-mono font-bold text-slate-900">{guide.cardNumber}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Situação da Guia</span>
                <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>AUTORIZADA / LIBERADA</span>
                </span>
              </div>
            </div>

            {/* Dados do Paciente e Titular */}
            <div className="mb-5 border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 font-bold text-slate-800 text-xs uppercase tracking-wide">
                1. Identificação do Paciente
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Nome do Paciente</span>
                  <span className="text-sm font-bold text-slate-950">{guide.patientName}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">CPF do Paciente</span>
                  <span className="text-xs font-mono font-bold text-slate-900">{formatCPF(guide.patientCpf)}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Condição</span>
                  <span className="text-xs font-semibold text-slate-800">
                    {formatRelationshipBR(guide.patientRole)}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Titular do Plano</span>
                  <span className="text-xs font-semibold text-slate-800">{guide.clientName}</span>
                </div>
              </div>
            </div>

            {/* Dados do Prestador Credenciado */}
            <div className="mb-5 border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 font-bold text-slate-800 text-xs uppercase tracking-wide">
                2. Prestador Credenciado / Centro de Atendimento
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Médico / Clínica Parceira</span>
                  <span className="text-sm font-bold text-slate-950">{guide.partnerName}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Telefone para Agendamento</span>
                  <span className="text-xs font-semibold text-slate-900">{guide.partnerPhone || 'Consulte a rede'}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Endereço de Atendimento</span>
                  <span className="text-xs text-slate-800">{guide.partnerAddress || 'Endereço cadastrado na rede credenciada'}</span>
                </div>
              </div>
            </div>

            {/* Procedimentos e Especialidades Autorizadas */}
            <div className="mb-6 border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 font-bold text-slate-800 text-xs uppercase tracking-wide flex items-center justify-between">
                <span>3. Procedimentos e Exames Autorizados</span>
                {hasMultipleItems && (
                  <span className="text-[10px] font-normal text-slate-600">
                    Total de {guide.items!.length} itens nesta mesma guia
                  </span>
                )}
              </div>

              {hasMultipleItems ? (
                /* TABELA DETALHADA DE MÚLTIPLOS EXAMES / PROCEDIMENTOS */
                <div className="p-4 space-y-3">
                  <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-50 text-slate-600 text-[10px] uppercase font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 w-8">#</th>
                        <th className="px-3 py-2">Procedimento / Exame</th>
                        <th className="px-3 py-2">Categoria</th>
                        <th className="px-3 py-2 text-right">Preço Balcão</th>
                        <th className="px-3 py-2 text-right">Valor Autorizado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {guide.items!.map((item, idx) => (
                        <tr key={item.id || idx}>
                          <td className="px-3 py-2 text-slate-400 font-mono text-[10px]">{idx + 1}</td>
                          <td className="px-3 py-2 font-bold text-slate-900">{item.name}</td>
                          <td className="px-3 py-2 text-slate-600 text-[11px]">
                            {formatCategoryBR(item.category)}
                          </td>
                          <td className="px-3 py-2 text-right text-slate-400 font-mono line-through text-[11px]">
                            {formatCurrency(item.privatePrice)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(guide.isMember ? item.memberPrice : item.privatePrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                      <tr>
                        <td colSpan={4} className="px-3 py-2.5 text-right text-slate-800 uppercase text-[11px]">
                          Valor Total Autorizado:
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-sm text-slate-950 font-black">
                          {formatCurrency(guide.chargedAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>

                  {guide.notes && (
                    <div className="text-[11px] text-slate-600 italic pt-1">
                      <strong>Observações do encaminhamento:</strong> {guide.notes}
                    </div>
                  )}
                </div>
              ) : (
                /* EXIBIÇÃO DE PROCEDIMENTO ÚNICO */
                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Serviço / Especialidade ({formatCategoryBR(guide.category)})
                      </span>
                      <span className="text-base font-black text-sky-950">{guide.specialtyName}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Valor Autorizado</span>
                      <span className="text-base font-mono font-bold text-slate-900">
                        {formatCurrency(guide.chargedAmount)}
                      </span>
                    </div>
                  </div>

                  {guide.notes && (
                    <div className="text-[11px] text-slate-600 italic pt-1">
                      <strong>Observações do encaminhamento:</strong> {guide.notes}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Validação Digital e Protocolo */}
            <div className="mb-8 p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-900">Autenticação e Validação Digital</div>
                <div className="text-[10px] text-slate-500 font-mono">
                  CHAVE: {guide.id.toUpperCase()}-{guide.guideNumber.replace(/\D/g, '')}-OK
                </div>
                <div className="text-[10px] text-slate-500">
                  Apresente este documento impresso ou digital juntamente com documento oficial com foto e a carteirinha na recepção do prestador credenciado.
                </div>
              </div>
              <div className="shrink-0 flex flex-col items-center">
                <QRCodeDisplay value={validationPayload} size={84} />
                <span className="text-[9px] font-mono text-slate-400 mt-1">Validação Online</span>
              </div>
            </div>

            {/* Campos de Assinatura e Carimbo para Impressão */}
            <div className="pt-10 border-t border-slate-300 grid grid-cols-2 gap-8 text-center text-xs">
              <div>
                <div className="border-b border-slate-400 mb-2 h-10"></div>
                <span className="font-bold text-slate-900 block">{guide.patientName}</span>
                <span className="text-[10px] text-slate-500">Assinatura do Paciente / Responsável</span>
              </div>
              <div>
                <div className="border-b border-slate-400 mb-2 h-10"></div>
                <span className="font-bold text-slate-900 block">{guide.partnerName}</span>
                <span className="text-[10px] text-slate-500">Carimbo e Assinatura do Prestador (Data Atendimento: ___/___/_____)</span>
              </div>
            </div>

            {/* Rodapé institucional */}
            <div className="mt-8 pt-4 border-t border-slate-200 text-center text-[9px] text-slate-400">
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

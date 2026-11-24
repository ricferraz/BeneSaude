import React, { useState } from 'react';
import { Invoice, Client, Plan, CompanySettings } from '../types';
import { QRCodeDisplay } from './QRCodeDisplay';
import { formatCurrency, formatDateBR, generatePixCode, generateBoletoCode } from '../utils/formatters';
import { exportElementToPdf, triggerNativePrint } from '../utils/printPdf';
import { PrintableModalPortal } from './PrintableModalPortal';
import { PrintOrientationToggle, usePrintOrientation } from './PrintOrientationToggle';
import {
  X, Printer, ShieldCheck, Smartphone, Copy, Calendar,
  User, Users, Scissors, Layers, CheckCircle2, FileText,
  Download, Loader2
} from 'lucide-react';

interface BoletoPrintModalProps {
  invoices: Invoice[];
  clients: Client[];
  plans: Plan[];
  settings?: CompanySettings;
  onClose: () => void;
}

export const BoletoPrintModal: React.FC<BoletoPrintModalProps> = ({
  invoices,
  clients,
  plans,
  settings,
  onClose,
}) => {
  // Formato de exibição: 'carnet' (Carnê compacto, múltiplos por folha) ou 'guide' (Guia completa individual)
  const [printFormat, setPrintFormat] = useState<'carnet' | 'guide'>('carnet');
  const [orientation, setOrientation] = usePrintOrientation('boletos');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const systemName = settings?.systemName || 'BeneSaúde Card';
  const companyName = settings?.companyName || 'BeneSaúde Benefícios & Saúde Suplementar Ltda';
  const companyCnpj = settings?.cnpj || '48.912.345/0001-89';
  const companyPhone = settings?.whatsapp || settings?.phone || '(11) 98765-4321';
  const logoUrl = settings?.logoUrl;

  // Disparo de impressão física ou diálogo do navegador com geração prévia garantida
  const handlePrint = async () => {
    setIsGeneratingPdf(true);
    try {
      // 1. Tenta acionar a impressão nativa do navegador
      const printed = triggerNativePrint();
      // 2. Se a impressão nativa foi bloqueada (ex: restrição do sandbox do iframe), gera o PDF com autoPrint
      if (!printed) {
        const filename = `imprimir_boletos_${printFormat}_${invoices.length}faturas_${Date.now()}`;
        await exportElementToPdf('printable-boletos-content', {
          filename,
          orientation,
          scale: 2,
          marginMm: 6,
          autoPrint: true,
        });
      }
    } catch (err) {
      console.error('Erro ao acionar impressão:', err);
      triggerNativePrint();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Geração e download direto do arquivo PDF
  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const filename = `boletos_${printFormat}_${invoices.length}faturas_${Date.now()}`;
      await exportElementToPdf('printable-boletos-content', {
        filename,
        orientation,
        scale: 2,
        marginMm: 6,
      });
    } catch (err) {
      console.error('Erro ao baixar PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleCopyPix = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  return (
    <PrintableModalPortal
      orientation={orientation}
      overlayClassName="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto"
      cardClassName={`bg-white rounded-2xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 my-4 max-h-[95vh] flex flex-col transition-[max-width] duration-200 ${
        orientation === 'landscape' ? 'max-w-5xl' : 'max-w-4xl'
      }`}
    >
        {/* Header de Ações (oculto na impressão) */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-4 border-b border-slate-200 shrink-0 print:hidden gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={systemName}
                className="h-10 max-w-[100px] object-contain rounded-lg p-0.5 bg-slate-50 border border-slate-200"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                <Printer className="w-5 h-5" />
              </div>
            )}
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Impressão de Boletos Pix ({invoices.length} documento{invoices.length > 1 ? 's' : ''})
              </h3>
              <p className="text-xs text-slate-500">
                {printFormat === 'carnet'
                  ? 'Formato Carnê: múltiplos boletos por folha A4 com corte pontilhado e QR Code Pix individual.'
                  : 'Formato Guia: layout individual amplo para cada mensalidade com dados completos.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            {/* Alternador de Layout */}
            <div className="flex items-center p-1 bg-slate-100 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPrintFormat('carnet')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  printFormat === 'carnet'
                    ? 'bg-white text-sky-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Carnê Compacto</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('guide')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  printFormat === 'guide'
                    ? 'bg-white text-sky-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Guia Completa</span>
              </button>
            </div>

            {/* Alternador de Orientação (Retrato / Paisagem) */}
            <PrintOrientationToggle value={orientation} onChange={setOrientation} />

            {/* Botão de Salvar em PDF Real (.pdf) */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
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

            {/* Botão de Imprimir (Impressora) */}
            <button
              type="button"
              onClick={handlePrint}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              title="Preparar e enviar para a impressora do computador"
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
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ÁREA DE IMPRESSÃO / VISUALIZAÇÃO COM ID PARA CAPTURA HTML2CANVAS */}
        <div
          id="printable-boletos-content"
          data-print-content="true"
          className="flex-1 overflow-y-auto pr-1 pb-8 print:overflow-visible print:p-0 bg-white"
        >
          {/* FORMATO 1: CARNÊ COMPACTO (MÚLTIPLOS POR FOLHA A4) */}
          {printFormat === 'carnet' ? (
            <div className="space-y-4 print:space-y-4">
              {invoices.map((inv, idx) => {
                const client = clients.find((c) => c.id === inv.clientId);
                const plan = client ? plans.find((p) => p.id === client.planId) : null;
                const boletoCode = inv.boletoCode || generateBoletoCode(client || inv.clientId, inv.id, idx + 1);
                const pixCode = generatePixCode(
                  inv.id,
                  inv.totalAmount,
                  client || inv.clientId,
                  settings,
                  boletoCode
                );

                return (
                  <div
                    key={inv.id}
                    className="border-2 border-slate-300 rounded-2xl bg-white p-4 font-sans text-xs text-slate-900 shadow-2xs relative print:border print:border-black print:rounded-none print:shadow-none print:break-inside-avoid print:p-3"
                  >
                    {/* CABEÇALHO DO CARNÊ */}
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 mb-3 print:pb-2 print:mb-2">
                      <div className="flex items-center gap-2">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt={systemName}
                            className="h-7 max-w-[80px] object-contain rounded"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-lg bg-sky-700 text-white flex items-center justify-center font-bold text-xs">
                            <ShieldCheck className="w-4 h-4" />
                          </div>
                        )}
                        <div>
                          <span className="font-extrabold text-sm tracking-tight text-slate-900 uppercase">
                            {systemName}
                          </span>
                          <span className="ml-2 text-[10px] uppercase font-semibold text-sky-800 bg-sky-50 px-2 py-0.5 rounded border border-sky-200 print:border-black">
                            PARCELA {String(idx + 1).padStart(2, '0')}/{String(invoices.length).padStart(2, '0')}
                          </span>
                          <span className="ml-1.5 font-mono text-[10px] font-bold text-sky-900 bg-sky-50 px-2 py-0.5 rounded border border-sky-300 print:border-black" title="Identificador Único do Boleto">
                            ID: {boletoCode}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 font-medium">Competência: </span>
                        <strong className="text-xs text-slate-900 font-bold">{inv.referenceMonth}</strong>
                      </div>
                    </div>

                    {/* CORPO DO CARNÊ: 2 COLUNAS */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 print:grid-cols-12 print:gap-2">
                      {/* Coluna Esquerda: Dados do Titular, Vencimento e Valores */}
                      <div className="md:col-span-8 print:col-span-8 space-y-2">
                        {/* Linha 1: Dados do Titular */}
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 print:bg-white print:border-slate-300">
                          <div className="flex justify-between items-start">
                            <div>
                              <div className="text-[9px] uppercase font-bold text-slate-400">Titular Pagador</div>
                              <div className="font-bold text-slate-900 text-xs">{inv.clientName}</div>
                              <div className="text-[10px] text-slate-600 font-mono">
                                CPF: {inv.clientCpf} {client?.cardNumber ? `· Cartão: ${client.cardNumber}` : ''}
                              </div>
                            </div>
                            <div className="text-right text-[10px] text-slate-500">
                              Plano: <strong className="text-slate-800">{plan?.name || systemName}</strong>
                            </div>
                          </div>

                          {client?.dependents && client.dependents.length > 0 && (
                            <div className="mt-1 pt-1 border-t border-slate-200 text-[10px] text-slate-500 truncate">
                              Dependentes: <span className="text-slate-700">{client.dependents.map((d) => d.name).join(', ')}</span>
                            </div>
                          )}
                        </div>

                        {/* Linha 2: Vencimento e Valor em destaque */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50/40 print:bg-white print:border-slate-300">
                            <div className="text-[9px] uppercase font-bold text-rose-700">Vencimento da Mensalidade</div>
                            <div className="font-mono text-sm font-extrabold text-rose-700 tabular-nums">
                              {formatDateBR(inv.dueDate)}
                            </div>
                          </div>

                          <div className="p-2.5 rounded-lg border border-sky-200 bg-sky-50/40 print:bg-white print:border-slate-300">
                            <div className="text-[9px] uppercase font-bold text-sky-800">Valor Total a Pagar</div>
                            <div className="font-mono text-base font-extrabold text-sky-900 tabular-nums">
                              {formatCurrency(inv.totalAmount)}
                            </div>
                          </div>
                        </div>

                        {/* Discriminação rápida */}
                        <div className="text-[10px] text-slate-500 flex justify-between px-1">
                          <span>
                            Plano: {plan?.name || systemName} {inv.dependentsCount > 0 ? `· ${inv.dependentsCount} dependente(s) isento(s)` : ''}
                          </span>
                          <span className="text-emerald-700 font-medium">Liberação imediata na rede após Pix</span>
                        </div>
                      </div>

                      {/* Coluna Direita: QR Code Pix e Chave Copia e Cola */}
                      <div className="md:col-span-4 print:col-span-4 flex flex-col items-center justify-center p-2 rounded-xl bg-slate-50 border border-slate-200 print:bg-white print:border-slate-300 text-center">
                        <div className="text-[10px] font-bold text-sky-900 uppercase flex items-center gap-1 mb-1">
                          <Smartphone className="w-3 h-3 text-sky-600" />
                          <span>Pagar com QR Code Pix</span>
                        </div>

                        <div className="p-1 bg-white rounded-lg border border-slate-200 shadow-2xs">
                          <QRCodeDisplay value={pixCode} size={110} fgColor="#0c4a6e" />
                        </div>

                        <div className="text-[9px] font-mono text-slate-500 mt-1 select-all break-all line-clamp-1 max-w-[200px]" title={pixCode}>
                          Chave: {pixCode.slice(0, 32)}...
                        </div>
                      </div>
                    </div>

                    {/* LINHA DE CORTE PONTILHADA PARA O PRÓXIMO BOLETO DO CARNÊ */}
                    <div className="mt-3.5 pt-2 border-t border-dashed border-slate-300 text-center text-[9px] text-slate-400 flex items-center justify-center gap-2 print:mt-2 print:pt-1">
                      <Scissors className="w-3 h-3" />
                      <span>Destacar para pagamento · {companyName} · CNPJ: {companyCnpj}</span>
                      <Scissors className="w-3 h-3 rotate-180" />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* FORMATO 2: GUIA COMPLETA INDIVIDUAL */
            <div className="space-y-8 print:space-y-12">
              {invoices.map((inv, idx) => {
                const client = clients.find((c) => c.id === inv.clientId);
                const plan = client ? plans.find((p) => p.id === client.planId) : null;
                const boletoCode = inv.boletoCode || generateBoletoCode(client || inv.clientId, inv.id, idx + 1);
                const pixCode = generatePixCode(
                  inv.id,
                  inv.totalAmount,
                  client || inv.clientId,
                  settings,
                  boletoCode
                );

                return (
                  <div
                    key={inv.id}
                    className="p-6 bg-white border-2 border-slate-300 rounded-2xl font-sans text-xs text-slate-900 space-y-5 shadow-xs print:border print:border-black print:rounded-none print:shadow-none print:break-after-page"
                  >
                    {/* TOPO: Cabeçalho da Guia */}
                    <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                      <div className="flex items-center gap-3">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt={systemName}
                            className="h-10 max-w-[120px] object-contain rounded"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center font-bold">
                            <ShieldCheck className="w-6 h-6" />
                          </div>
                        )}
                        <div>
                          <div className="font-extrabold text-base tracking-tight text-slate-900 uppercase">
                            {systemName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium">
                            Guia Oficial de Pagamento e Manutenção de Benefícios
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">Identificador do Boleto</div>
                        <div className="font-mono font-bold text-xs text-sky-900 bg-sky-50 px-2 py-0.5 rounded border border-sky-200 inline-block">{boletoCode}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">Competência: <strong>{inv.referenceMonth}</strong></div>
                      </div>
                    </div>

                    {/* BLOCO CENTRAL 1: Resumo do Pagamento & QR Code Pix */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 p-4 rounded-xl bg-slate-50 border border-slate-200">
                      {/* Valores e Vencimento */}
                      <div className="md:col-span-2 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3 bg-white rounded-lg border border-slate-200">
                            <div className="text-[10px] uppercase font-bold text-slate-500">Data de Vencimento</div>
                            <div className="font-mono text-base font-extrabold text-rose-700 tabular-nums mt-0.5">
                              {formatDateBR(inv.dueDate)}
                            </div>
                          </div>

                          <div className="p-3 bg-white rounded-lg border border-slate-200">
                            <div className="text-[10px] uppercase font-bold text-slate-500">Valor Total a Pagar</div>
                            <div className="font-mono text-base font-extrabold text-sky-800 tabular-nums mt-0.5">
                              {formatCurrency(inv.totalAmount)}
                            </div>
                          </div>
                        </div>

                        {/* Detalhamento do Plano */}
                        <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1 text-[11px]">
                          <div className="font-semibold text-slate-800 flex items-center justify-between">
                            <span>Mensalidade ({plan?.name || systemName}):</span>
                            <span className="font-mono font-bold text-slate-900">{formatCurrency(inv.totalAmount)}</span>
                          </div>

                          {inv.dependentsCount > 0 ? (
                            <div className="text-[10px] text-emerald-700 font-medium">
                              ✓ {inv.dependentsCount} dependente(s) vinculado(s) com isenção integral de mensalidade.
                            </div>
                          ) : null}
                        </div>

                        {/* Instruções */}
                        <div className="text-[11px] text-slate-600 space-y-1 leading-relaxed">
                          <div className="font-bold text-slate-800">Como pagar com PIX:</div>
                          <div>1. Abra o aplicativo do seu banco (qualquer instituição financeira).</div>
                          <div>2. Escolha a opção <strong>PIX</strong> e aponte a câmera para o QR Code ao lado.</div>
                          <div>3. Confira o favorecido <strong>{companyName}</strong> e confirme o pagamento.</div>
                          <div className="text-slate-500 text-[10px] italic">
                            * A liberação para uso de consultas e exames na rede credenciada ocorre imediatamente após o pagamento.
                          </div>
                        </div>
                      </div>

                      {/* QR Code Pix */}
                      <div className="flex flex-col items-center justify-center p-3.5 bg-white rounded-xl border border-slate-200 shadow-2xs text-center">
                        <div className="text-[11px] font-bold text-sky-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-sky-600" />
                          <span>Pague com Pix</span>
                        </div>

                        <div className="p-2 bg-white rounded-xl border border-slate-200 shadow-2xs">
                          <QRCodeDisplay value={pixCode} size={135} fgColor="#0c4a6e" />
                        </div>

                        <div className="text-[9px] text-slate-500 mt-2 font-medium">
                          Aponte a câmera do celular no app bancário
                        </div>
                      </div>
                    </div>

                    {/* Chave Pix Copia e Cola */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                      <div className="flex items-center justify-between">
                        <div className="text-[10px] font-bold text-slate-600 uppercase flex items-center gap-1">
                          <Copy className="w-3 h-3 text-slate-400" />
                          <span>Código Pix Copia e Cola:</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyPix(pixCode)}
                          className="text-[10px] font-bold text-sky-700 hover:text-sky-800 cursor-pointer"
                        >
                          {copiedCode === pixCode ? '✓ Copiado!' : 'Copiar Chave'}
                        </button>
                      </div>
                      <div className="p-1.5 bg-white border border-slate-200 rounded font-mono text-[9px] break-all select-all text-slate-700">
                        {pixCode}
                      </div>
                    </div>

                    {/* BLOCO 3: Dados Cadastrais do Titular e Dependentes */}
                    <div className="border border-slate-200 rounded-xl p-3.5 space-y-2 bg-white">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="text-[9px] uppercase font-bold text-slate-400">Dados do Pagador (Titular)</div>
                          <div className="font-bold text-slate-900 text-sm mt-0.5">{inv.clientName}</div>
                          <div className="text-slate-600 font-mono text-[11px] mt-0.5">
                            CPF: {inv.clientCpf} {client?.phone ? `· Tel/Zap: ${client.phone}` : ''}
                          </div>
                        </div>

                        {client?.address && (
                          <div className="text-right text-[11px] text-slate-500 max-w-[280px]">
                            <div>{client.address.street}, {client.address.number}</div>
                            <div>{client.address.neighborhood} - {client.address.city}/{client.address.state}</div>
                            <div>CEP: {client.address.cep}</div>
                          </div>
                        )}
                      </div>

                      {client?.dependents && client.dependents.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-500 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            Dependentes Vinculados:{' '}
                            <strong className="text-slate-700">
                              {client.dependents.map((d) => d.name).join(', ')}
                            </strong>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Rodapé da Guia */}
                    <div className="flex flex-col sm:flex-row items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100 gap-1">
                      <div>{companyName} · CNPJ: {companyCnpj}</div>
                      <div>Atendimento: {companyPhone}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Rodapé do Modal (oculto na impressão) */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between shrink-0 print:hidden mt-4 gap-3">
          <div className="text-xs text-slate-500">
            Total selecionado: <strong className="text-slate-900">{invoices.length} documento(s)</strong> no formato{' '}
            <span className="font-bold text-sky-700">{printFormat === 'carnet' ? 'Carnê Compacto' : 'Guia Individual'}</span>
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
                  <Loader2 className="w-4 h-4 animate-spin" />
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

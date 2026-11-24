import React, { useState, useRef } from 'react';
import { CompanySettings } from '../types';
import { formatCurrency, formatCPF, formatDateTimeBR } from '../utils/formatters';
import { triggerNativePrint } from '../utils/printPdf';
import { PrintableModalPortal } from './PrintableModalPortal';
import { PrintOrientationToggle, usePrintOrientation } from './PrintOrientationToggle';
import { Receipt, Printer, X, ShieldCheck, CheckCircle2, FileText } from 'lucide-react';

export interface PaymentReceiptData {
  receiptNumber: string;
  clientName: string;
  clientCpf: string;
  description: string; // Ex: "Mensalidade 10/2026" ou "Guia de Atendimento GC-2026-000001"
  partnerName?: string;
  specialtyName?: string;
  amount: number;
  paymentMethod: string;
  paidAt: string; // BR GMT-3
  receivedByUserName: string;
}

interface PaymentReceiptModalProps {
  receipt: PaymentReceiptData;
  settings?: CompanySettings;
  onClose: () => void;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  receipt,
  settings,
  onClose,
}) => {
  const [printFormat, setPrintFormat] = useState<'a4' | 'thermal'>('thermal');
  const [a4Orientation, setA4Orientation] = usePrintOrientation('receipt');
  const printAreaRef = useRef<HTMLDivElement>(null);

  const effectiveOrientation = printFormat === 'a4' ? a4Orientation : 'portrait';

  const systemName = settings?.systemName || 'BeneSaúde Card';
  const companyName = settings?.companyName || 'BeneSaúde Benefícios & Saúde Suplementar';
  const cnpj = settings?.cnpj || '48.912.345/0001-48';
  const phone = settings?.phone || '(11) 3456-7890';
  const address = settings?.address
    ? `${settings.address.street}, ${settings.address.number} - ${settings.address.neighborhood}, ${settings.address.city}/${settings.address.state}`
    : 'Av. Paulista, 1200 - São Paulo/SP';

  const handlePrint = () => {
    triggerNativePrint();
  };

  return (
    <PrintableModalPortal
      orientation={effectiveOrientation}
      overlayClassName="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      cardClassName={`bg-white rounded-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 transition-[max-width] duration-200 ${
        printFormat === 'a4' && a4Orientation === 'landscape' ? 'max-w-4xl' : 'max-w-2xl'
      }`}
    >
        {/* Header do Modal */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Comprovante de Pagamento / Recibo
              </h3>
              <p className="text-xs text-slate-500">
                Baixa confirmada no sistema • Registro oficial com identificação do operador
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Seletor de Formato de Impressão */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700">Formato de Saída:</span>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setPrintFormat('thermal')}
                className={`px-3 py-1 rounded-md font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  printFormat === 'thermal'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Impressora Térmica (80mm)</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('a4')}
                className={`px-3 py-1 rounded-md font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  printFormat === 'a4'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Página Padrão A4</span>
              </button>
            </div>
            {printFormat === 'a4' && (
              <PrintOrientationToggle
                value={a4Orientation}
                onChange={setA4Orientation}
                compact
              />
            )}
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-sm transition-all cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir Recibo</span>
          </button>
        </div>

        {/* Visualização do Recibo */}
        <div className="max-h-[65vh] overflow-y-auto p-4 bg-slate-100/70 rounded-xl flex justify-center print:max-h-none print:overflow-visible print:p-0 print:bg-white print:rounded-none print:block">
          {printFormat === 'thermal' ? (
            /* Layout Recibo Térmico 80mm */
            <div
              id="printable-receipt-content"
              data-print-content="true"
              data-print-format="thermal"
              ref={printAreaRef}
              className="w-[300px] bg-white p-5 shadow-md border border-slate-300 font-mono text-[11px] text-slate-800 leading-tight print:w-[76mm] print:shadow-none print:border-none print:p-0"
            >
              <div className="text-center pb-2 border-b border-dashed border-slate-400">
                <div className="font-bold text-xs uppercase tracking-wider">{systemName}</div>
                <div className="text-[10px] text-slate-600">{companyName}</div>
                <div className="text-[10px] text-slate-600">CNPJ: {cnpj}</div>
                <div className="text-[9px] text-slate-500">{phone}</div>
              </div>

              <div className="py-2.5 text-center border-b border-dashed border-slate-400">
                <div className="font-bold text-xs uppercase">RECIBO DE PAGAMENTO</div>
                <div className="text-[10px] text-slate-600">Nº {receipt.receiptNumber}</div>
              </div>

              <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                <div>
                  <span className="font-bold">CLIENTE:</span> {receipt.clientName}
                </div>
                <div>
                  <span className="font-bold">CPF:</span> {formatCPF(receipt.clientCpf)}
                </div>
                <div>
                  <span className="font-bold">SERVIÇO:</span> {receipt.description}
                </div>
                {receipt.partnerName && (
                  <div>
                    <span className="font-bold">PRESTADOR:</span> {receipt.partnerName}
                  </div>
                )}
                {receipt.specialtyName && (
                  <div>
                    <span className="font-bold">ESPECIALIDADE:</span> {receipt.specialtyName}
                  </div>
                )}
              </div>

              <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                <div className="flex justify-between items-center text-xs font-bold">
                  <span>VALOR PAGO:</span>
                  <span className="text-sm">{formatCurrency(receipt.amount)}</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>FORMA:</span>
                  <span className="uppercase font-semibold">{receipt.paymentMethod}</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>DATA/HORA:</span>
                  <span>{formatDateTimeBR(receipt.paidAt)}</span>
                </div>
              </div>

              <div className="pt-2.5 space-y-1 text-[10px]">
                <div>
                  <span className="font-bold">ATENDENTE / RECEBIDO POR:</span>
                  <div className="font-semibold text-slate-900">{receipt.receivedByUserName}</div>
                </div>
                <div className="text-center pt-3 text-[9px] text-slate-500">
                  {systemName} • Agradecemos a preferência!
                </div>
              </div>
            </div>
          ) : (
            /* Layout Recibo A4 */
            <div
              id="printable-receipt-content"
              data-print-content="true"
              data-print-format="a4"
              ref={printAreaRef}
              className={`w-full bg-white p-8 shadow-md border border-slate-200 text-xs text-slate-800 space-y-5 print:max-w-none print:w-full print:shadow-none print:border-none print:p-0 ${
                a4Orientation === 'landscape' ? 'max-w-3xl' : 'max-w-xl'
              }`}
            >
              <div className="flex justify-between items-start pb-4 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <ShieldCheck className="w-5 h-5 text-sky-600" />
                    <span className="text-base font-bold text-slate-900">{systemName}</span>
                  </div>
                  <div className="text-[11px] text-slate-600">{companyName}</div>
                  <div className="text-[11px] text-slate-600">CNPJ: {cnpj} • Telefone: {phone}</div>
                  <div className="text-[10px] text-slate-500">{address}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 inline-block uppercase">
                    Comprovante de Quitação
                  </div>
                  <div className="text-[11px] font-mono font-bold text-slate-600 mt-1">
                    Nº {receipt.receiptNumber}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Cliente / Pagador</span>
                    <span className="text-xs font-bold text-slate-900">{receipt.clientName}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">CPF</span>
                    <span className="text-xs font-mono text-slate-900">{formatCPF(receipt.clientCpf)}</span>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Referência / Discriminação</span>
                  <span className="text-xs font-semibold text-slate-800">
                    {receipt.description}
                    {receipt.partnerName && ` • Prestador: ${receipt.partnerName}`}
                    {receipt.specialtyName && ` (${receipt.specialtyName})`}
                  </span>
                </div>
              </div>

              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-emerald-800 font-semibold block">Total Recebido</span>
                  <span className="text-xl font-bold font-mono text-emerald-950">{formatCurrency(receipt.amount)}</span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-emerald-800 block">Forma de Pagamento: <strong className="uppercase">{receipt.paymentMethod}</strong></span>
                  <span className="text-[11px] text-emerald-800">Data e Hora (GMT-3): <strong>{formatDateTimeBR(receipt.paidAt)}</strong></span>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-between items-end text-[11px]">
                <div>
                  <span className="text-slate-500 block">Operador Responsável pelo Recebimento:</span>
                  <span className="font-bold text-slate-900">{receipt.receivedByUserName}</span>
                </div>
                <div className="text-right text-slate-400 text-[10px]">
                  Autenticação Digital: {receipt.receiptNumber}-{receipt.paidAt.replace(/\D/g, '').slice(-8)}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 flex justify-end print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>
    </PrintableModalPortal>
  );
};

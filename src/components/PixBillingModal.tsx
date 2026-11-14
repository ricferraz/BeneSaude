import React, { useState } from 'react';
import { Invoice, PaymentMethod, CompanySettings } from '../types';
import { QRCodeDisplay } from './QRCodeDisplay';
import { formatCurrency, formatDateBR, createWhatsAppBillingUrl, generatePixCode, generateBoletoCode, getEffectiveInvoiceStatus } from '../utils/formatters';
import { X, Copy, Check, MessageSquare, CheckCircle, Smartphone } from 'lucide-react';

interface PixBillingModalProps {
  invoice: Invoice;
  settings?: CompanySettings;
  planName?: string;
  onClose: () => void;
  onSettleInvoice: (invoiceId: string, method: PaymentMethod) => void;
}

export const PixBillingModal: React.FC<PixBillingModalProps> = ({
  invoice,
  settings,
  planName,
  onClose,
  onSettleInvoice,
}) => {
  const [copied, setCopied] = useState<boolean>(false);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('pix');
  const [isSettling, setIsSettling] = useState<boolean>(false);

  const boletoCode = invoice.boletoCode || generateBoletoCode(invoice.clientId || '1001', invoice.id);

  // Gera sempre o payload Pix oficial atualizado com as configurações da empresa e o identificador do boleto
  const pixCode = generatePixCode(
    invoice.id,
    invoice.totalAmount,
    invoice.clientId,
    settings,
    boletoCode
  );

  const handleCopyPix = () => {
    navigator.clipboard.writeText(pixCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const whatsAppUrl = createWhatsAppBillingUrl(
    invoice.clientPhone,
    invoice.clientName,
    invoice.totalAmount,
    invoice.dueDate,
    pixCode,
    settings?.whatsappBillingTemplate,
    settings?.systemName,
    planName,
    boletoCode
  );

  const handleConfirmPayment = () => {
    onSettleInvoice(invoice.id, selectedMethod);
    setIsSettling(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Cobrança & Regularização Pix
              </h3>
              <span className="font-mono text-xs font-bold text-sky-800 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                {boletoCode}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Fatura Ref. {invoice.referenceMonth} · Vencimento: {formatDateBR(invoice.dueDate)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Informações do Cliente & Valor */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-5 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] text-slate-500 uppercase font-semibold">Cliente Titular</div>
              <div className="font-bold text-slate-900 text-sm">{invoice.clientName}</div>
              <div className="text-slate-500 mt-0.5">
                CPF: {invoice.clientCpf} · {invoice.dependentsCount} dependente(s)
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500 uppercase font-semibold">Valor Total</div>
              <div className="font-mono text-base font-bold text-sky-700 tabular-nums">
                {formatCurrency(invoice.totalAmount)}
              </div>
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                getEffectiveInvoiceStatus(invoice) === 'overdue' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
              }`}>
                {getEffectiveInvoiceStatus(invoice) === 'overdue' ? 'Em Atraso' : 'Pendente'}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-semibold">Identificador do Boleto:</span>
            <span className="font-mono font-bold text-sky-900 bg-white px-2 py-0.5 rounded border border-slate-200 shadow-2xs">
              {boletoCode}
            </span>
          </div>
        </div>

        {/* QR Code Pix */}
        <div className="flex flex-col items-center justify-center p-4 bg-slate-50/70 rounded-xl border border-slate-200 mb-4">
          <QRCodeDisplay value={pixCode} size={150} fgColor="#0c4a6e" />
          
          <div className="mt-3 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-slate-500" />
            <span className="text-xs font-medium text-slate-600">
              Abra o app do seu banco e aponte a câmera
            </span>
          </div>
        </div>

        {/* Código Pix Copia e Cola */}
        <div className="mb-4">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Código Pix Copia e Cola:
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={pixCode}
              className="flex-1 px-3 py-2 text-xs bg-slate-100 border border-slate-300 rounded-lg text-slate-700 font-mono truncate select-all"
            />
            <button
              onClick={handleCopyPix}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0 ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copiar Pix</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Ação WhatsApp */}
        <div className="mb-5">
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Enviar Cobrança Pronta no WhatsApp</span>
          </a>
        </div>

        {/* Seção de Baixa Manual */}
        <div className="pt-4 border-t border-slate-100">
          {!isSettling ? (
            <button
              onClick={() => setIsSettling(true)}
              className="w-full py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer"
            >
              Registrar Pagamento / Dar Baixa nesta Fatura
            </button>
          ) : (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Confirmar recebimento de {formatCurrency(invoice.totalAmount)}
              </div>
              <div className="flex gap-2">
                {(['pix', 'credit_card', 'boleto', 'cash'] as PaymentMethod[]).map((method) => {
                  const labels: Record<PaymentMethod, string> = {
                    pix: 'Pix',
                    credit_card: 'Cartão',
                    boleto: 'Boleto',
                    cash: 'Dinheiro',
                  };
                  return (
                    <button
                      key={method}
                      onClick={() => setSelectedMethod(method)}
                      className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        selectedMethod === method
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {labels[method]}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setIsSettling(false)}
                  className="flex-1 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmPayment}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Confirmar Baixa</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

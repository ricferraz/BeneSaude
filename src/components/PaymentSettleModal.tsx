import React, { useState, useEffect, useMemo } from 'react';
import { Invoice, MedicalGuide, PaymentMethod, User } from '../types';
import {
  formatCurrency,
  formatCPF,
  getLocalDateTimeInputValue,
  formatInputDateTimeToBR,
  canDelegatePaymentOperator,
  formatUserRoleLabelBR,
} from '../utils/formatters';
import { CheckCircle2, Check, Calendar, UserCheck, AlertCircle, X, Loader2 } from 'lucide-react';

export interface PaymentSettleTarget {
  invoice?: Invoice | null;
  guide?: MedicalGuide | null;
}

export interface PaymentSettleConfirmPayload {
  paymentMethod: PaymentMethod;
  paidAt: string;
  receivedByUserId: string;
  receivedByUserName: string;
}

interface PaymentSettleModalProps {
  target: PaymentSettleTarget;
  currentUser: User;
  users?: User[];
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (payload: PaymentSettleConfirmPayload) => void | Promise<void>;
}

export const PaymentSettleModal: React.FC<PaymentSettleModalProps> = ({
  target,
  currentUser,
  users = [],
  isSubmitting = false,
  errorMessage = null,
  onClose,
  onConfirm,
}) => {
  const { invoice, guide } = target;
  const allowOperatorDelegation = canDelegatePaymentOperator(currentUser);

  const [settleMethod, setSettleMethod] = useState<PaymentMethod>(
    guide?.paymentMethod || invoice?.paymentMethod || 'pix'
  );
  const [settleDateTime, setSettleDateTime] = useState<string>(() => getLocalDateTimeInputValue());
  const [settleOperatorId, setSettleOperatorId] = useState<string>(currentUser?.id || '');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setSettleMethod(guide?.paymentMethod || invoice?.paymentMethod || 'pix');
    setSettleDateTime(getLocalDateTimeInputValue());
    setSettleOperatorId(currentUser?.id || '');
    setLocalError(null);
  }, [invoice?.id, guide?.id, currentUser?.id]);

  const activeUsers = useMemo(() => {
    const list = (users || []).filter((u) => u.active !== false);
    if (currentUser && !list.some((u) => u.id === currentUser.id)) {
      return [currentUser, ...list];
    }
    return list;
  }, [users, currentUser]);

  const displayInfo = useMemo(() => {
    const clientName = guide?.clientName || invoice?.clientName || 'Cliente';
    const patientName = guide?.patientName;
    const cpf = guide?.patientCpf || invoice?.clientCpf || '';
    const amount = guide ? Number(guide.chargedAmount || 0) : Number(invoice?.totalAmount || 0);
    const title = guide ? 'Confirmar Baixa de Guia e Cobrança' : 'Confirmar Baixa de Cobrança';
    const referenceText = guide
      ? `${guide.partnerName} · ${guide.specialtyName}`
      : `Mensalidade Ref. ${invoice?.referenceMonth || '-'}`;

    return {
      title,
      clientName,
      patientName,
      cpf,
      amount,
      referenceText,
      guideNumber: guide?.guideNumber,
      boletoCode: invoice?.boletoCode,
    };
  }, [guide, invoice]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!settleDateTime) {
      setLocalError('Informe a data e hora do recebimento antes de confirmar.');
      return;
    }

    setLocalError(null);
    const paidAt = formatInputDateTimeToBR(settleDateTime);
    const selectedUser = activeUsers.find((u) => u.id === settleOperatorId);

    const finalOperatorId =
      allowOperatorDelegation && selectedUser
        ? selectedUser.id
        : currentUser?.id || 'usr_operador';
    const finalOperatorName =
      allowOperatorDelegation && selectedUser
        ? selectedUser.name
        : currentUser?.name || 'Operador BeneSaúde';

    onConfirm({
      paymentMethod: settleMethod,
      paidAt,
      receivedByUserId: finalOperatorId,
      receivedByUserName: finalOperatorName,
    });
  };

  const visibleError = errorMessage || localError;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">{displayInfo.title}</h3>
              <p className="text-[11px] text-slate-500">
                Liquidação unificada com recibo e auditoria
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer p-1 rounded-lg hover:bg-slate-100 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5 text-xs">
          {/* Resumo Único do Documento */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">Cliente Titular:</span>
              <span className="font-bold text-slate-900 text-right">{displayInfo.clientName}</span>
            </div>

            {displayInfo.patientName && displayInfo.patientName !== displayInfo.clientName && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">Paciente:</span>
                <span className="font-semibold text-slate-800 text-right">{displayInfo.patientName}</span>
              </div>
            )}

            {displayInfo.cpf && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">CPF:</span>
                <span className="font-mono tabular-nums text-slate-800">
                  {formatCPF(displayInfo.cpf)}
                </span>
              </div>
            )}

            {displayInfo.guideNumber && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">Guia de Atendimento:</span>
                <span className="font-mono font-bold text-sky-800">{displayInfo.guideNumber}</span>
              </div>
            )}

            {displayInfo.boletoCode && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">Identificador Boleto:</span>
                <span className="font-mono font-bold text-sky-800">{displayInfo.boletoCode}</span>
              </div>
            )}

            <div className="flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">Referência:</span>
              <span
                className="font-semibold text-slate-800 text-right truncate max-w-[230px]"
                title={displayInfo.referenceText}
              >
                {displayInfo.referenceText}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
              <span className="font-bold text-slate-700">Valor a Receber:</span>
              <span className="text-lg font-black font-mono tabular-nums text-emerald-700">
                {formatCurrency(displayInfo.amount)}
              </span>
            </div>
          </div>

          {/* Forma de Pagamento */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Forma de Pagamento Recebida *
            </label>
            <select
              value={settleMethod}
              disabled={isSubmitting}
              onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer disabled:opacity-60"
            >
              <option value="pix">Pix (Transferência / QR Code)</option>
              <option value="cash">Dinheiro em Espécie</option>
              <option value="credit_card">Cartão de Débito / Crédito</option>
              <option value="boleto">Boleto Bancário</option>
            </select>
          </div>

          {/* Data e Hora da Baixa */}
          <div>
            <label className="font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>Data e Hora da Baixa *</span>
              </span>
              <span className="text-[10px] text-slate-400 font-normal">Horário de Brasília (GMT-3)</span>
            </label>
            <input
              type="datetime-local"
              value={settleDateTime}
              disabled={isSubmitting}
              onChange={(e) => setSettleDateTime(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono text-xs text-slate-800 cursor-pointer disabled:opacity-60"
              required
            />
          </div>

          {/* Funcionário Responsável pelo Recebimento (Exclusivo Admin/DEV para selecionar outro) */}
          <div>
            <label className="font-semibold text-slate-700 mb-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                <span>Funcionário Responsável *</span>
              </span>
              {allowOperatorDelegation ? (
                <span className="text-[10px] text-amber-800 font-semibold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                  Admin / DEV (Pode lançar por outros)
                </span>
              ) : (
                <span className="text-[10px] text-slate-500 font-normal">
                  Exclusivo no próprio nome
                </span>
              )}
            </label>

            {allowOperatorDelegation && activeUsers.length > 0 ? (
              <select
                value={settleOperatorId || currentUser?.id}
                disabled={isSubmitting}
                onChange={(e) => setSettleOperatorId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs font-medium text-slate-800 cursor-pointer disabled:opacity-60"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({formatUserRoleLabelBR(u.role)})
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>{currentUser?.name || 'Operador BeneSaúde'}</span>
                <span className="text-[10px] uppercase font-bold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                  {formatUserRoleLabelBR(currentUser?.role)}
                </span>
              </div>
            )}
          </div>

          {visibleError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{visibleError}</span>
            </div>
          )}

          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900">
            {displayInfo.guideNumber
              ? 'A baixa atualizará simultaneamente a Guia Médica, a Cobrança vinculada e o Fechamento de Caixa com trilha de auditoria.'
              : 'A baixa registrará a data/hora exata e o operador para fins de caixa, auditoria e emissão de recibo.'}
          </div>
        </div>

        <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Registrando...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Confirmar Baixa e Emitir Recibo</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

import React, { useState, useMemo, useEffect } from 'react';
import { Invoice, Client, Plan, PaymentMethod, CompanySettings, User, MedicalGuide } from '../types';
import {
  formatCurrency,
  formatDateBR,
  formatDateTimeBR,
  createWhatsAppBillingUrl,
  getLocalDateTimeInputValue,
  formatInputDateTimeToBR,
  getCurrentDateTimeBR,
  calculateOverdueSummary,
  isInvoiceOverdue,
  isInvoicePendingOnTime,
  getEffectiveInvoiceStatus,
  canAccessCashClosing,
} from '../utils/formatters';
import { BoletoGeneratorView } from './BoletoGeneratorView';
import { CashClosingView } from './CashClosingView';
import { PaymentReceiptModal, PaymentReceiptData } from './PaymentReceiptModal';
import {
  Search, Filter, Smartphone, CheckCircle, AlertCircle,
  Clock, Check, Printer, FileText, Receipt, ArrowRight, UserCheck, Calendar, Wallet
} from 'lucide-react';

interface BillingViewProps {
  invoices: Invoice[];
  guides?: MedicalGuide[];
  clients: Client[];
  plans: Plan[];
  settings?: CompanySettings;
  currentUser?: User;
  users?: User[];
  onOpenPixModal: (invoice: Invoice) => void;
  onSettleInvoice: (
    invoiceId: string,
    method: PaymentMethod,
    customPaidAt?: string,
    customOperatorId?: string,
    customOperatorName?: string
  ) => void;
  onOpenBoletoPrint: (invoices: Invoice[]) => void;
  onBatchGenerateInvoices?: (invoices: Invoice[], andPrint?: boolean) => void;
  showToast?: (msg: string) => void;
}

export const BillingView: React.FC<BillingViewProps> = ({
  invoices,
  guides = [],
  clients,
  plans,
  settings,
  currentUser,
  users,
  onOpenPixModal,
  onSettleInvoice,
  onOpenBoletoPrint,
  onBatchGenerateInvoices,
  showToast,
}) => {
  const hasCashClosingAccess = canAccessCashClosing(currentUser);
  const hasBillingViewAccess = Boolean(
    currentUser?.role === 'developer' || currentUser?.permissions?.billingView !== false
  );
  const [activeSubTab, setActiveSubTab] = useState<'invoices' | 'boletos' | 'cash_closing'>(
    hasBillingViewAccess ? 'invoices' : hasCashClosingAccess ? 'cash_closing' : 'invoices'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'overdue' | 'pending' | 'paid'>('all');
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentReceiptData | null>(null);
  const [invoiceToSettle, setInvoiceToSettle] = useState<Invoice | null>(null);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('pix');
  const [settleDateTime, setSettleDateTime] = useState<string>('');
  const [settleOperatorId, setSettleOperatorId] = useState<string>('');

  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    if (activeSubTab === 'cash_closing' && !hasCashClosingAccess) {
      setActiveSubTab('invoices');
    } else if (!hasBillingViewAccess && hasCashClosingAccess && activeSubTab !== 'cash_closing') {
      setActiveSubTab('cash_closing');
    }
  }, [activeSubTab, hasCashClosingAccess, hasBillingViewAccess]);

  const excludedClientIds = useMemo(
    () =>
      new Set(
        clients
          .filter((c) => c.status === 'cancelled' || c.clientType === 'particular')
          .map((c) => c.id)
      ),
    [clients]
  );

  const paidInvoices = invoices.filter((inv) => inv.status === 'paid');
  const totalPaid = paidInvoices.reduce((acc, curr) => acc + curr.totalAmount, 0);
  const paidCount = paidInvoices.length;

  const {
    overdueCount,
    totalOverdueAmount: totalOverdue,
    distinctClientsCount: distinctOverdueClients,
  } = useMemo(() => calculateOverdueSummary(clients, invoices), [clients, invoices]);

  const pendingOnTimeInvoices = invoices.filter(
    (inv) => !excludedClientIds.has(inv.clientId) && isInvoicePendingOnTime(inv)
  );
  const totalPending = pendingOnTimeInvoices.reduce((acc, curr) => acc + curr.totalAmount, 0);
  const pendingCount = pendingOnTimeInvoices.length;

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const matchSearch =
        inv.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        inv.clientCpf.includes(searchTerm) ||
        inv.referenceMonth.includes(searchTerm) ||
        (inv.boletoCode && inv.boletoCode.toLowerCase().includes(searchTerm.toLowerCase())) ||
        inv.id.toLowerCase().includes(searchTerm.toLowerCase());

      const isClientExcluded = excludedClientIds.has(inv.clientId);
      const effectiveStatus = getEffectiveInvoiceStatus(inv);

      const matchStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'overdue'
          ? !isClientExcluded && effectiveStatus === 'overdue'
          : statusFilter === 'pending'
          ? !isClientExcluded && effectiveStatus === 'pending'
          : effectiveStatus === 'paid';

      return matchSearch && matchStatus;
    });
  }, [invoices, excludedClientIds, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header com Navegação Interna Agrupada */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Cobranças & Mensalidades
          </h2>
          <p className="text-xs text-slate-500">
            Gestão financeira unificada, controle de faturas, alerta de atraso e emissão de boletos com QR Code Pix.
          </p>
        </div>

        {/* Sub-abas de navegação agrupada */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
          {hasBillingViewAccess && (
            <>
              <button
                onClick={() => setActiveSubTab('invoices')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  activeSubTab === 'invoices'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Faturas & Cobranças</span>
                {overdueCount > 0 && (
                  <span className="text-[10px] bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded font-bold">
                    {overdueCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveSubTab('boletos')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  activeSubTab === 'boletos'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Emissão de Boletos Pix</span>
              </button>
            </>
          )}

          {hasCashClosingAccess && (
            <button
              onClick={() => setActiveSubTab('cash_closing')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                activeSubTab === 'cash_closing'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Fechamento de Caixa</span>
            </button>
          )}
        </div>
      </div>

      {/* RENDERIZAÇÃO DAS SUB-ABAS */}
      {activeSubTab === 'cash_closing' && hasCashClosingAccess ? (
        <CashClosingView
          invoices={invoices}
          guides={guides}
          users={users}
          currentUser={currentUser}
          settings={settings}
          showToast={showToast}
        />
      ) : activeSubTab === 'boletos' ? (
        <BoletoGeneratorView
          invoices={invoices}
          clients={clients}
          plans={plans}
          settings={settings}
          onOpenBoletoPrint={onOpenBoletoPrint}
          onOpenPixModal={onOpenPixModal}
          onBatchGenerateInvoices={onBatchGenerateInvoices}
        />
      ) : (
        /* RENDERIZAÇÃO DA SUB-ABA 1: FATURAS & COBRANÇAS */
        <div className="space-y-6">
          {/* Cards de Resumo Financeiro */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Total Recebido */}
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold">Total Recebido (Quitações)</span>
                <CheckCircle className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold font-mono text-emerald-700 tabular-nums">
                {formatCurrency(totalPaid)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Faturas liquidadas com sucesso
              </div>
            </div>

            {/* Em Atraso / Inadimplência */}
            <div className="p-4 rounded-xl bg-white border border-rose-200 shadow-2xs bg-rose-50/20">
              <div className="flex items-center justify-between text-rose-700 mb-2">
                <span className="text-xs font-semibold">Inadimplência (Em Atraso)</span>
                <AlertCircle className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-bold font-mono text-rose-600 tabular-nums">
                {formatCurrency(totalOverdue)}
              </div>
              <div className="text-[11px] text-rose-700 mt-1 font-medium">
                {overdueCount} fatura(s) vencida(s) · {distinctOverdueClients} {distinctOverdueClients === 1 ? 'cliente com cartão suspenso' : 'clientes com cartões suspensos'}
              </div>
            </div>

            {/* A Vencer / Pendente */}
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold">A Vencer no Mês</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                {formatCurrency(totalPending)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Faturas em aberto dentro do prazo
              </div>
            </div>
          </div>

          {/* Barra de Filtros e Busca */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar fatura por nome do titular, CPF ou mês de referência (ex: 10/2026)..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg shrink-0">
                <button
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    statusFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todas ({invoices.length})
                </button>
                <button
                  onClick={() => setStatusFilter('overdue')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    statusFilter === 'overdue'
                      ? 'bg-white text-rose-700 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Em Atraso ({overdueCount})
                </button>
                <button
                  onClick={() => setStatusFilter('pending')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    statusFilter === 'pending'
                      ? 'bg-white text-amber-800 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pendentes ({pendingCount})
                </button>
                <button
                  onClick={() => setStatusFilter('paid')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    statusFilter === 'paid'
                      ? 'bg-white text-emerald-800 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pagas ({paidCount})
                </button>
              </div>
            </div>
          </div>

          {/* Tabela de Faturas */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
            {filteredInvoices.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                Nenhuma fatura encontrada com os filtros selecionados.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Cliente Titular</th>
                      <th className="px-4 py-3 font-semibold">Referência</th>
                      <th className="px-4 py-3 font-semibold">Vencimento</th>
                      <th className="px-4 py-3 font-semibold">Total</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Ações de Cobrança</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInvoices.map((inv: Invoice) => {
                      const effectiveStatus = getEffectiveInvoiceStatus(inv);
                      const isCancelled = effectiveStatus === 'cancelled' || excludedClientIds.has(inv.clientId);
                      const isOverdue = !isCancelled && effectiveStatus === 'overdue';
                      const isPaid = effectiveStatus === 'paid';

                      return (
                        <tr
                          key={inv.id}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            isOverdue ? 'bg-rose-50/20' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900">{inv.clientName}</span>
                              {inv.boletoCode && (
                                <span className="font-mono text-[10px] font-bold text-sky-800 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200" title="Identificador Único do Boleto">
                                  {inv.boletoCode}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              CPF: {inv.clientCpf}
                            </div>
                          </td>

                          <td className="px-4 py-3 font-medium text-slate-700">
                            {inv.referenceMonth}
                          </td>

                          <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                            {formatDateBR(inv.dueDate)}
                          </td>

                          <td className="px-4 py-3 font-mono font-bold text-slate-900 tabular-nums">
                            {formatCurrency(inv.totalAmount)}
                          </td>

                          <td className="px-4 py-3">
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                              isPaid
                                ? 'bg-emerald-100 text-emerald-700'
                                : effectiveStatus === 'cancelled'
                                ? 'bg-slate-200 text-slate-700'
                                : isOverdue
                                ? 'bg-rose-100 text-rose-700 font-bold'
                                : 'bg-amber-100 text-amber-700'
                            }`}>
                              {isPaid ? 'Pago' : effectiveStatus === 'cancelled' ? 'Cancelada' : isOverdue ? 'Em Atraso' : 'Pendente'}
                            </span>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!isPaid ? (
                                <>
                                  {/* Botão de Boleto Pix Individual apenas para faturas não pagas */}
                                  <button
                                    onClick={() => onOpenBoletoPrint([inv])}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors cursor-pointer"
                                    title="Visualizar Boleto Pix para impressão"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Boleto Pix</span>
                                  </button>
                                  <button
                                    onClick={() => onOpenPixModal(inv)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors cursor-pointer shadow-2xs"
                                  >
                                    <Smartphone className="w-3.5 h-3.5" />
                                    <span>Pix / Zap</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      setInvoiceToSettle(inv);
                                      setSettleMethod('pix');
                                      setSettleDateTime(getLocalDateTimeInputValue());
                                      setSettleOperatorId(currentUser?.id || '');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 p-1 text-emerald-700 hover:bg-emerald-50 rounded-md border border-emerald-200 transition-colors cursor-pointer"
                                    title="Dar Baixa e Emitir Recibo"
                                  >
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Baixa</span>
                                  </button>
                                </>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded-md" title={inv.receivedByUserName ? `Recebido por: ${inv.receivedByUserName} em ${formatDateTimeBR(inv.paidAt)}` : undefined}>
                                    Liquidado ({inv.paymentMethod?.toUpperCase() || 'PIX'})
                                  </span>
                                  <button
                                    onClick={() => {
                                      setSelectedReceipt({
                                        receiptNumber: `REC-${inv.boletoCode || inv.id}`,
                                        clientName: inv.clientName,
                                        clientCpf: inv.clientCpf,
                                        description: `Mensalidade Ref. ${inv.referenceMonth}`,
                                        amount: inv.totalAmount,
                                        paymentMethod: inv.paymentMethod || 'Pix',
                                        paidAt: formatDateTimeBR(inv.paidAt) || '10/10/2026 14:00:00',
                                        receivedByUserName: inv.receivedByUserName || currentUser?.name || 'Operador BeneSaúde',
                                      });
                                    }}
                                    className="p-1 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md border border-slate-200 transition-colors cursor-pointer"
                                    title="Ver/Imprimir Recibo (Térmica ou A4)"
                                  >
                                    <Receipt className="w-3.5 h-3.5 text-slate-500" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Confirmação Antes de Dar Baixa em Cobrança */}
      {invoiceToSettle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Confirmar Baixa de Cobrança
                </h3>
              </div>
              <button
                onClick={() => setInvoiceToSettle(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Cliente Titular:</span>
                  <span className="font-bold text-slate-900">{invoiceToSettle.clientName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">CPF:</span>
                  <span className="font-mono text-slate-800">{invoiceToSettle.clientCpf}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Referência:</span>
                  <span className="font-semibold text-slate-800">{invoiceToSettle.referenceMonth}</span>
                </div>
                {invoiceToSettle.boletoCode && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Identificador Boleto:</span>
                    <span className="font-mono font-bold text-sky-800">{invoiceToSettle.boletoCode}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                  <span className="font-bold text-slate-700">Valor a Receber:</span>
                  <span className="text-lg font-black font-mono text-emerald-700">
                    {formatCurrency(invoiceToSettle.totalAmount)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Forma de Pagamento Recebida *
                </label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer"
                >
                  <option value="pix">Pix (Transferência / QR Code)</option>
                  <option value="cash">Dinheiro em Espécie</option>
                  <option value="credit_card">Cartão de Débito / Crédito</option>
                  <option value="boleto">Boleto Bancário</option>
                </select>
              </div>

              {/* Data e Hora da Baixa (com ajuste manual) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    <span>Data e Hora da Baixa *</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">Ajuste manual permitido</span>
                </label>
                <input
                  type="datetime-local"
                  value={settleDateTime}
                  onChange={(e) => setSettleDateTime(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono text-xs text-slate-800 cursor-pointer"
                  required
                />
              </div>

              {/* Funcionário Responsável pelo Recebimento */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                    <span>Funcionário Responsável *</span>
                  </span>
                  {isAdmin ? (
                    <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                      Administrador (Pode lançar por outros)
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-normal">
                      Exclusivo no próprio nome
                    </span>
                  )}
                </label>

                {isAdmin && users && users.length > 0 ? (
                  <select
                    value={settleOperatorId || currentUser?.id}
                    onChange={(e) => setSettleOperatorId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs font-medium text-slate-800 cursor-pointer"
                  >
                    {users
                      .filter((u) => u.active !== false)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role === 'admin' ? 'Administrador' : u.role === 'supervisor' ? 'Supervisor' : 'Atendente'})
                        </option>
                      ))}
                  </select>
                ) : (
                  <div className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-between">
                    <span>{currentUser?.name || 'Operador BeneSaúde'}</span>
                    <span className="text-[10px] uppercase font-bold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {currentUser?.role === 'supervisor' ? 'Supervisor' : 'Atendente'}
                    </span>
                  </div>
                )}
              </div>

              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900">
                A baixa registrará a data/hora exata e o operador para fins de conferência, caixa e emissão de relatórios gerenciais.
              </div>
            </div>

            <div className="pt-4 mt-2 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setInvoiceToSettle(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const inv = invoiceToSettle;
                  const method = settleMethod;
                  const paidAtFormatted = formatInputDateTimeToBR(settleDateTime);

                  // Resolução do operador conforme regra de permissão
                  const selectedUser = users?.find((u) => u.id === settleOperatorId);
                  const finalOperatorId = isAdmin && selectedUser ? selectedUser.id : (currentUser?.id || 'usr_operador');
                  const finalOperatorName = isAdmin && selectedUser ? selectedUser.name : (currentUser?.name || 'Operador BeneSaúde');

                  onSettleInvoice(inv.id, method, paidAtFormatted, finalOperatorId, finalOperatorName);

                  setSelectedReceipt({
                    receiptNumber: `REC-${inv.boletoCode || inv.id}`,
                    clientName: inv.clientName,
                    clientCpf: inv.clientCpf,
                    description: `Mensalidade Ref. ${inv.referenceMonth}`,
                    amount: inv.totalAmount,
                    paymentMethod:
                      method === 'pix'
                        ? 'Pix'
                        : method === 'cash'
                        ? 'Dinheiro'
                        : method === 'credit_card'
                        ? 'Cartão'
                        : 'Boleto',
                    paidAt: paidAtFormatted,
                    receivedByUserName: finalOperatorName,
                  });
                  setInvoiceToSettle(null);
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Confirmar Baixa e Emitir Recibo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Impressão do Recibo (Térmico ou A4) */}
      {selectedReceipt && (
        <PaymentReceiptModal
          receipt={selectedReceipt}
          settings={settings}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </div>
  );
};

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Invoice,
  MedicalGuide,
  User,
  CompanySettings,
  PaymentMethod,
  CashClosing,
  CashReceiptItem,
  CashClosingBreakdown,
} from '../types';
import {
  formatCurrency,
  formatDateBR,
  getCurrentDateIsoBR,
  getCurrentDateTimeBR,
  canViewCashClosingGeneral,
  extractDeduplicatedCashReceipts,
  computeCashClosingBreakdown,
  computeMonthlyEmployeeSummary,
  formatPaymentMethodBR,
} from '../utils/formatters';
import { fetchCashClosingsApi, createCashClosingApi } from '../services/api';
import { triggerNativePrint } from '../utils/printPdf';
import { PrintableModalPortal } from './PrintableModalPortal';
import { PrintOrientationToggle, usePrintOrientation } from './PrintOrientationToggle';
import {
  Wallet,
  Calendar,
  Download,
  Printer,
  Lock,
  CheckCircle2,
  Search,
  Users,
  FileSpreadsheet,
  Eye,
  X,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Clock,
} from 'lucide-react';

interface CashClosingViewProps {
  invoices: Invoice[];
  guides?: MedicalGuide[];
  users?: User[];
  currentUser?: User;
  settings?: CompanySettings;
  showToast?: (msg: string) => void;
}

interface ReportModalData {
  mode: 'daily' | 'monthly';
  title: string;
  periodLabel: string;
  operatorLabel: string;
  closedAtLabel?: string;
  closedByLabel?: string;
  notes?: string;
  closingId?: string;
  breakdown: CashClosingBreakdown;
  items: CashReceiptItem[];
  employeeSummaries?: ReturnType<typeof computeMonthlyEmployeeSummary>;
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    if (str.includes(';') || str.includes('"')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

export const CashClosingView: React.FC<CashClosingViewProps> = ({
  invoices,
  guides = [],
  users = [],
  currentUser,
  settings,
  showToast,
}) => {
  const canGeneral = canViewCashClosingGeneral(currentUser);
  const todayIso = getCurrentDateIsoBR();
  const currentMonthIso = todayIso.slice(0, 7);

  const [viewMode, setViewMode] = useState<'daily' | 'monthly'>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthIso);
  const [selectedOperatorId, setSelectedOperatorId] = useState<string>(
    canGeneral ? 'all' : currentUser?.id || ''
  );
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'invoice' | 'guide'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [closings, setClosings] = useState<CashClosing[]>([]);
  const [loadingClosings, setLoadingClosings] = useState<boolean>(false);
  const [closingsError, setClosingsError] = useState<string | null>(null);

  // Modal de confirmação de fechamento
  const [closingTargetOpId, setClosingTargetOpId] = useState<string | null>(null);
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [isSubmittingClose, setIsSubmittingClose] = useState<boolean>(false);

  // Modal de relatório detalhado / impressão A4
  const [reportOrientation, setReportOrientation] = usePrintOrientation('cash_closing');
  const [reportModal, setReportModal] = useState<ReportModalData | null>(null);

  // Garante isolamento quando trocar de usuário sem permissão geral
  useEffect(() => {
    if (!canGeneral) {
      setViewMode('daily');
      setSelectedOperatorId(currentUser?.id || '');
    } else if (!selectedOperatorId) {
      setSelectedOperatorId('all');
    }
  }, [canGeneral, currentUser?.id]);

  const loadClosings = useCallback(async () => {
    setLoadingClosings(true);
    setClosingsError(null);
    const res = await fetchCashClosingsApi(
      canGeneral
        ? undefined
        : { operatorUserId: currentUser?.id || '' }
    );
    if (res.success) {
      setClosings(res.closings);
    } else {
      setClosingsError(res.error || 'Não foi possível carregar o histórico de fechamentos.');
    }
    setLoadingClosings(false);
  }, [canGeneral, currentUser?.id]);

  useEffect(() => {
    loadClosings();
  }, [loadClosings]);

  // Recebimentos unificados e deduplicados (Faturas + Guias Médicas)
  const allReceipts = useMemo(
    () => extractDeduplicatedCashReceipts(invoices, guides),
    [invoices, guides]
  );

  // Base respeitando RBAC: sem permissão geral, só enxerga os próprios recebimentos
  const scopedReceipts = useMemo(() => {
    if (canGeneral) return allReceipts;
    if (!currentUser?.id) return [];
    return allReceipts.filter((r) => r.operatorUserId === currentUser.id);
  }, [allReceipts, canGeneral, currentUser?.id]);

  const activeOperatorFilter = canGeneral ? selectedOperatorId : (currentUser?.id || '');

  // Lista de funcionários disponíveis no filtro
  const operatorOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; username: string }>();
    for (const u of users) {
      if (u.active !== false || scopedReceipts.some((r) => r.operatorUserId === u.id)) {
        map.set(u.id, { id: u.id, name: u.name, username: u.username });
      }
    }
    for (const r of scopedReceipts) {
      if (r.operatorUserId && !map.has(r.operatorUserId)) {
        map.set(r.operatorUserId, {
          id: r.operatorUserId,
          name: r.operatorName,
          username: r.operatorUserId,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [users, scopedReceipts]);

  const applyCommonFilters = useCallback(
    (items: CashReceiptItem[]) => {
      const q = searchTerm.trim().toLowerCase();
      return items.filter((item) => {
        if (activeOperatorFilter && activeOperatorFilter !== 'all' && item.operatorUserId !== activeOperatorFilter) {
          return false;
        }
        if (paymentFilter !== 'all' && item.paymentMethod !== paymentFilter) return false;
        if (originFilter !== 'all' && item.origin !== originFilter) return false;
        if (q) {
          const hay = `${item.clientName} ${item.patientName || ''} ${item.documentCode} ${item.description} ${item.operatorName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },
    [activeOperatorFilter, paymentFilter, originFilter, searchTerm]
  );

  // Recebimentos do dia selecionado (filtrados)
  const dailyAllItemsForDate = useMemo(
    () => scopedReceipts.filter((r) => r.paidDateIso === selectedDate),
    [scopedReceipts, selectedDate]
  );

  const dailyFilteredItems = useMemo(
    () => applyCommonFilters(dailyAllItemsForDate),
    [dailyAllItemsForDate, applyCommonFilters]
  );

  const dailyBreakdown = useMemo(
    () => computeCashClosingBreakdown(dailyFilteredItems),
    [dailyFilteredItems]
  );

  // Fechamentos persistidos para o dia selecionado
  const dailyClosingsForDate = useMemo(() => {
    return closings.filter((c) => {
      if (c.closingDate !== selectedDate) return false;
      if (!canGeneral && c.operatorUserId !== currentUser?.id) return false;
      if (activeOperatorFilter && activeOperatorFilter !== 'all' && c.operatorUserId !== activeOperatorFilter) {
        return false;
      }
      return true;
    });
  }, [closings, selectedDate, canGeneral, currentUser?.id, activeOperatorFilter]);

  // Consolidado diário por funcionário (visão Geral no modo Caixa Diário)
  const dailyPerEmployeeRows = useMemo(() => {
    if (!canGeneral) return [];
    const opIds = new Set<string>();
    for (const r of dailyAllItemsForDate) opIds.add(r.operatorUserId);
    for (const c of closings) {
      if (c.closingDate === selectedDate) opIds.add(c.operatorUserId);
    }

    return Array.from(opIds)
      .map((opId) => {
        const userObj = users.find((u) => u.id === opId);
        const opReceipts = dailyAllItemsForDate.filter((r) => r.operatorUserId === opId);
        const breakdown = computeCashClosingBreakdown(opReceipts);
        const latestClosing = closings.find(
          (c) => c.closingDate === selectedDate && c.operatorUserId === opId
        );
        return {
          operatorUserId: opId,
          operatorName:
            userObj?.name ||
            opReceipts[0]?.operatorName ||
            latestClosing?.operatorName ||
            'Operador',
          operatorUsername:
            userObj?.username || latestClosing?.operatorUsername || opId,
          breakdown,
          opReceipts,
          latestClosing,
        };
      })
      .sort((a, b) => b.breakdown.totalAmount - a.breakdown.totalAmount);
  }, [canGeneral, dailyAllItemsForDate, closings, selectedDate, users]);

  // Recebimentos do mês selecionado (visão Fechamento Mensal)
  const monthlyAllItemsForMonth = useMemo(
    () => scopedReceipts.filter((r) => r.paidDateIso.startsWith(selectedMonth)),
    [scopedReceipts, selectedMonth]
  );

  const monthlyFilteredItems = useMemo(
    () => applyCommonFilters(monthlyAllItemsForMonth),
    [monthlyAllItemsForMonth, applyCommonFilters]
  );

  const monthlyBreakdown = useMemo(
    () => computeCashClosingBreakdown(monthlyFilteredItems),
    [monthlyFilteredItems]
  );

  const monthlyClosingsForMonth = useMemo(() => {
    return closings.filter((c) => {
      if (!c.closingDate.startsWith(selectedMonth)) return false;
      if (!canGeneral && c.operatorUserId !== currentUser?.id) return false;
      if (activeOperatorFilter && activeOperatorFilter !== 'all' && c.operatorUserId !== activeOperatorFilter) {
        return false;
      }
      return true;
    });
  }, [closings, selectedMonth, canGeneral, currentUser?.id, activeOperatorFilter]);

  const monthlyEmployeeSummaries = useMemo(() => {
    if (!canGeneral) return [];
    const baseItems = monthlyAllItemsForMonth.filter((item) => {
      if (paymentFilter !== 'all' && item.paymentMethod !== paymentFilter) return false;
      if (originFilter !== 'all' && item.origin !== originFilter) return false;
      return true;
    });
    return computeMonthlyEmployeeSummary(baseItems, monthlyClosingsForMonth, users);
  }, [canGeneral, monthlyAllItemsForMonth, monthlyClosingsForMonth, users, paymentFilter, originFilter]);

  // Alvo atual para abertura do modal "Fechar Caixa do Dia"
  const effectiveTargetOpForClose = useMemo(() => {
    if (!closingTargetOpId) return null;
    const userObj = users.find((u) => u.id === closingTargetOpId);
    const opItems = dailyAllItemsForDate.filter((r) => r.operatorUserId === closingTargetOpId);
    const existingForDay = closings.find(
      (c) => c.closingDate === selectedDate && c.operatorUserId === closingTargetOpId
    );
    return {
      operatorUserId: closingTargetOpId,
      operatorName:
        userObj?.name ||
        (closingTargetOpId === currentUser?.id ? currentUser?.name : undefined) ||
        opItems[0]?.operatorName ||
        'Operador',
      operatorUsername:
        userObj?.username ||
        (closingTargetOpId === currentUser?.id ? currentUser?.username : undefined) ||
        closingTargetOpId,
      items: opItems,
      breakdown: computeCashClosingBreakdown(opItems),
      existingClosing: existingForDay,
    };
  }, [closingTargetOpId, users, dailyAllItemsForDate, closings, selectedDate, currentUser]);

  const handleOpenCloseModal = (opId?: string) => {
    const resolvedId =
      opId ||
      (activeOperatorFilter && activeOperatorFilter !== 'all'
        ? activeOperatorFilter
        : currentUser?.id || '');
    if (!resolvedId) return;
    setClosingNotes('');
    setClosingTargetOpId(resolvedId);
  };

  const handleConfirmCloseCash = async () => {
    if (!effectiveTargetOpForClose) return;
    setIsSubmittingClose(true);
    const res = await createCashClosingApi({
      closingDate: selectedDate,
      operatorUserId: effectiveTargetOpForClose.operatorUserId,
      operatorName: effectiveTargetOpForClose.operatorName,
      operatorUsername: effectiveTargetOpForClose.operatorUsername,
      notes: closingNotes.trim(),
      itemsSnapshot: effectiveTargetOpForClose.items,
    });
    setIsSubmittingClose(false);

    if (!res.success || !res.closing) {
      showToast?.(res.error || 'Falha ao registrar fechamento de caixa.');
      return;
    }

    const savedClosing = res.closing;
    setClosings((prev) => [savedClosing, ...prev]);
    setClosingTargetOpId(null);
    showToast?.(
      `Caixa diário de ${savedClosing.operatorName} (${savedClosing.closingDateBR}) fechado com sucesso!`
    );

    // Abre imediatamente o relatório detalhado imprimível
    openClosingReportModal(savedClosing);
  };

  const openClosingReportModal = (closing: CashClosing) => {
    setReportModal({
      mode: 'daily',
      title: 'Relatório de Fechamento de Caixa Diário',
      periodLabel: closing.closingDateBR,
      operatorLabel: `${closing.operatorName} (@${closing.operatorUsername})`,
      closedAtLabel: closing.closedAt,
      closedByLabel: closing.closedByUserName,
      notes: closing.notes,
      closingId: closing.id,
      breakdown: {
        totalAmount: closing.totalAmount,
        transactionsCount: closing.transactionsCount,
        totalPix: closing.totalPix,
        totalCash: closing.totalCash,
        totalCreditCard: closing.totalCreditCard,
        totalBoleto: closing.totalBoleto,
        invoicesTotal: closing.invoicesTotal,
        guidesTotal: closing.guidesTotal,
        invoicesCount: closing.invoicesCount,
        guidesCount: closing.guidesCount,
      },
      items: closing.itemsSnapshot || [],
    });
  };

  const openLiveDailyPrintModal = () => {
    const opName =
      activeOperatorFilter === 'all'
        ? 'Todos os Funcionários'
        : operatorOptions.find((o) => o.id === activeOperatorFilter)?.name ||
          currentUser?.name ||
          'Operador';
    setReportModal({
      mode: 'daily',
      title: 'Prévia de Caixa Diário (Conferência)',
      periodLabel: formatDateBR(selectedDate),
      operatorLabel: opName,
      breakdown: dailyBreakdown,
      items: dailyFilteredItems,
    });
  };

  const openMonthlyPrintModal = () => {
    const [yr, mo] = selectedMonth.split('-');
    const opName =
      activeOperatorFilter === 'all'
        ? 'Todos os Funcionários'
        : operatorOptions.find((o) => o.id === activeOperatorFilter)?.name || 'Operador';
    setReportModal({
      mode: 'monthly',
      title: 'Relatório de Fechamento de Caixa Mensal',
      periodLabel: `${mo}/${yr}`,
      operatorLabel: opName,
      breakdown: monthlyBreakdown,
      items: monthlyFilteredItems,
      employeeSummaries:
        activeOperatorFilter === 'all' ? monthlyEmployeeSummaries : undefined,
    });
  };

  const handleExportItemsCsv = (items: CashReceiptItem[], filenamePrefix: string) => {
    const headers = [
      'Data/Hora Baixa',
      'Origem',
      'Documento',
      'Titular',
      'Paciente',
      'Descrição',
      'Forma Pagamento',
      'Operador',
      'Valor (R$)',
    ];
    const rows = items.map((i) => [
      i.paidAt,
      i.origin === 'guide' ? 'Guia Médica' : 'Mensalidade',
      i.documentCode,
      i.clientName,
      i.patientName || '-',
      i.description,
      formatPaymentMethodBR(i.paymentMethod),
      i.operatorName,
      i.amount.toFixed(2).replace('.', ','),
    ]);
    downloadCsvFile(`${filenamePrefix}.csv`, headers, rows);
    showToast?.('Arquivo CSV exportado com sucesso!');
  };

  const handleExportMonthlyEmployeesCsv = () => {
    const headers = [
      'Funcionário',
      'Login',
      'Dias Fechados',
      'Qtd. Baixas',
      'Mensalidades (R$)',
      'Guias Médicas (R$)',
      'Pix (R$)',
      'Dinheiro (R$)',
      'Cartão (R$)',
      'Boleto (R$)',
      'Total no Mês (R$)',
    ];
    const rows = monthlyEmployeeSummaries.map((s) => [
      s.operatorName,
      s.operatorUsername,
      s.closedDaysCount,
      s.transactionsCount,
      s.invoicesTotal.toFixed(2).replace('.', ','),
      s.guidesTotal.toFixed(2).replace('.', ','),
      s.totalPix.toFixed(2).replace('.', ','),
      s.totalCash.toFixed(2).replace('.', ','),
      s.totalCreditCard.toFixed(2).replace('.', ','),
      s.totalBoleto.toFixed(2).replace('.', ','),
      s.totalAmount.toFixed(2).replace('.', ','),
    ]);
    downloadCsvFile(`fechamento_mensal_funcionarios_${selectedMonth}.csv`, headers, rows);
    showToast?.('CSV do fechamento mensal por funcionário exportado!');
  };

  const activeItems = viewMode === 'monthly' && canGeneral ? monthlyFilteredItems : dailyFilteredItems;
  const activeBreakdown = viewMode === 'monthly' && canGeneral ? monthlyBreakdown : dailyBreakdown;

  // Status do caixa do operador logado/selecionado no dia
  const ownOrSelectedClosingForDay = useMemo(() => {
    const targetId =
      !canGeneral
        ? currentUser?.id
        : activeOperatorFilter !== 'all'
        ? activeOperatorFilter
        : currentUser?.id;
    if (!targetId) return undefined;
    return closings.find((c) => c.closingDate === selectedDate && c.operatorUserId === targetId);
  }, [closings, selectedDate, canGeneral, currentUser?.id, activeOperatorFilter]);

  const companyName = settings?.companyName || 'BeneSaúde Benefícios & Saúde';

  return (
    <div className="space-y-6">
      {/* Cabeçalho do Módulo Principal de Fechamento de Caixa */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 sm:p-5 bg-white border border-slate-200 rounded-xl">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900 leading-tight">
                {canGeneral
                  ? viewMode === 'monthly'
                    ? 'Fechamento de Caixa Mensal (Geral por Funcionário)'
                    : 'Fechamento de Caixa Diário & Conferência Geral'
                  : 'Fechamento de Caixa Diário'}
              </h2>
              {canGeneral ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                  Visão Geral Liberada
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  Operador: {currentUser?.name || 'Logado'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {canGeneral
                ? 'Acompanhe recebimentos de mensalidades e guias médicas por operador, encerre caixas diários e gere o fechamento mensal completo.'
                : 'Acompanhe seus recebimentos do dia (mensalidades e guias médicas) e realize o fechamento diário do seu caixa.'}
            </p>
          </div>
        </div>

        {/* Controles de Modo e Ações */}
        <div className="flex flex-wrap items-center gap-2">
          {canGeneral && (
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('daily')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'daily'
                    ? 'bg-white text-sky-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Caixa Diário
              </button>
              <button
                type="button"
                onClick={() => setViewMode('monthly')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'monthly'
                    ? 'bg-white text-sky-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fechamento Mensal
              </button>
            </div>
          )}

          {viewMode === 'daily' ? (
            <>
              <button
                type="button"
                onClick={() => handleExportItemsCsv(dailyFilteredItems, `caixa_diario_${selectedDate}`)}
                disabled={dailyFilteredItems.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={openLiveDailyPrintModal}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-500" />
                <span>Relatório</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenCloseModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Fechar Caixa do Dia</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleExportMonthlyEmployeesCsv}
                disabled={monthlyEmployeeSummaries.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                <span>CSV por Funcionário</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleExportItemsCsv(monthlyFilteredItems, `caixa_mensal_detalhado_${selectedMonth}`)
                }
                disabled={monthlyFilteredItems.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>CSV Lançamentos</span>
              </button>
              <button
                type="button"
                onClick={openMonthlyPrintModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir Fechamento Mensal</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {/* Filtro de Data ou Mês */}
          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              {viewMode === 'monthly' && canGeneral ? 'Mês de Referência' : 'Data do Caixa'}
            </label>
            {viewMode === 'monthly' && canGeneral ? (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value || currentMonthIso)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-mono text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
              />
            ) : (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || todayIso)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-mono text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
              />
            )}
          </div>

          {/* Filtro de Funcionário (visível apenas para quem tem Visualizar fechamento geral) */}
          {canGeneral && (
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Funcionário / Operador</label>
              <select
                value={selectedOperatorId}
                onChange={(e) => setSelectedOperatorId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white cursor-pointer"
              >
                <option value="all">Todos os Funcionários</option>
                {operatorOptions.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.name} (@{op.username})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Forma de Pagamento */}
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Forma de Pagamento</label>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white cursor-pointer"
            >
              <option value="all">Todas as Formas</option>
              <option value="pix">Pix</option>
              <option value="cash">Dinheiro</option>
              <option value="credit_card">Cartão</option>
              <option value="boleto">Boleto</option>
            </select>
          </div>

          {/* Origem */}
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Origem do Recebimento</label>
            <select
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white cursor-pointer"
            >
              <option value="all">Mensalidades + Guias</option>
              <option value="invoice">Somente Mensalidades</option>
              <option value="guide">Somente Guias Médicas</option>
            </select>
          </div>

          {/* Busca */}
          <div className={canGeneral ? '' : 'lg:col-span-2'}>
            <label className="block font-semibold text-slate-600 mb-1">Buscar Cliente / Documento</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Nome, código do boleto ou guia..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Cards de Resumo (Single Elevation + Font-Mono Tabular-Nums) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-semibold text-slate-500 mb-1">
            {viewMode === 'monthly' && canGeneral ? 'Total Recebido no Mês' : 'Total Recebido no Dia'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {formatCurrency(activeBreakdown.totalAmount)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {activeBreakdown.transactionsCount} recebimento(s) · {activeBreakdown.invoicesCount} mensalid. · {activeBreakdown.guidesCount} guias
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-semibold text-slate-500 mb-1">Pix &amp; Dinheiro</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(activeBreakdown.totalPix + activeBreakdown.totalCash)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Pix: {formatCurrency(activeBreakdown.totalPix)} · Dinheiro: {formatCurrency(activeBreakdown.totalCash)}
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-semibold text-slate-500 mb-1">Cartão &amp; Boleto</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(activeBreakdown.totalCreditCard + activeBreakdown.totalBoleto)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Cartão: {formatCurrency(activeBreakdown.totalCreditCard)} · Boleto: {formatCurrency(activeBreakdown.totalBoleto)}
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-semibold text-slate-500 mb-1">
            {viewMode === 'monthly' && canGeneral ? 'Mensalidades vs Guias' : 'Situação do Caixa'}
          </div>
          {viewMode === 'monthly' && canGeneral ? (
            <>
              <div className="text-lg font-bold font-mono tabular-nums text-sky-700">
                {formatCurrency(activeBreakdown.invoicesTotal)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                Guias Médicas: {formatCurrency(activeBreakdown.guidesTotal)}
              </div>
            </>
          ) : ownOrSelectedClosingForDay ? (
            <>
              <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-700">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Fechamento Registrado</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Às {ownOrSelectedClosingForDay.closedAt}
              </div>
              <button
                type="button"
                onClick={() => openClosingReportModal(ownOrSelectedClosingForDay)}
                className="text-[11px] font-semibold text-sky-700 hover:underline mt-1 cursor-pointer"
              >
                Abrir relatório oficial
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 text-sm font-bold text-amber-700">
                <Clock className="w-4 h-4 shrink-0" />
                <span>Caixa Aberto ({formatDateBR(selectedDate)})</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                Mensalidades: {formatCurrency(activeBreakdown.invoicesTotal)} · Guias: {formatCurrency(activeBreakdown.guidesTotal)}
              </div>
            </>
          )}
        </div>
      </div>

      {/* MODO CAIXA DIÁRIO + VISÃO GERAL: CONSOLIDADO DIÁRIO POR FUNCIONÁRIO */}
      {viewMode === 'daily' && canGeneral && selectedOperatorId === 'all' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600" />
              <h4 className="text-xs font-bold text-slate-800">
                Resumo Diário por Funcionário ({formatDateBR(selectedDate)})
              </h4>
            </div>
            <span className="text-[11px] text-slate-500">
              {dailyPerEmployeeRows.length} operador(es) com movimentação ou fechamento
            </span>
          </div>
          {dailyPerEmployeeRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhuma movimentação de caixa registrada para os funcionários nesta data.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Funcionário</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Qtd.</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Pix</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Dinheiro</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Cartão</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Boleto</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Total</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyPerEmployeeRows.map((row) => (
                    <tr key={row.operatorUserId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-slate-900">{row.operatorName}</div>
                        <div className="text-[10px] font-mono text-slate-400">@{row.operatorUsername}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        {row.latestClosing ? (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            Fechado ({row.latestClosing.closedAt.split(' ')[1] || row.latestClosing.closedAt})
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-700">Em Aberto</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.breakdown.transactionsCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.breakdown.totalPix)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.breakdown.totalCash)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.breakdown.totalCreditCard)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.breakdown.totalBoleto)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatCurrency(row.breakdown.totalAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOperatorId(row.operatorUserId)}
                            className="px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50 border border-slate-200 rounded cursor-pointer"
                          >
                            Filtrar
                          </button>
                          {row.latestClosing ? (
                            <button
                              type="button"
                              onClick={() => openClosingReportModal(row.latestClosing!)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                            >
                              Relatório
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenCloseModal(row.operatorUserId)}
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-200 rounded cursor-pointer"
                            >
                              Fechar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODO FECHAMENTO MENSAL (VISÃO GERAL): CONSOLIDADO MENSAL POR FUNCIONÁRIO */}
      {viewMode === 'monthly' && canGeneral && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-sky-600" />
              <h4 className="text-xs font-bold text-slate-800">
                Fechamento Mensal Consolidado por Funcionário ({selectedMonth.split('-').reverse().join('/')})
              </h4>
            </div>
            {selectedOperatorId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedOperatorId('all')}
                className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
              >
                Limpar filtro de funcionário
              </button>
            )}
          </div>
          {monthlyEmployeeSummaries.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhum recebimento ou fechamento encontrado para o mês selecionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Funcionário</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Dias Fechados</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Baixas</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Mensalidades</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Guias Médicas</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Pix</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Dinheiro</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Cartão</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Boleto</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Total Mês</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Detalhar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyEmployeeSummaries.map((emp) => {
                    const isSelected = selectedOperatorId === emp.operatorUserId;
                    return (
                      <tr
                        key={emp.operatorUserId}
                        className={`hover:bg-slate-50/80 ${isSelected ? 'bg-sky-50/40' : ''}`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-slate-900">{emp.operatorName}</div>
                          <div className="text-[10px] font-mono text-slate-400">@{emp.operatorUsername}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {emp.closedDaysCount}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {emp.transactionsCount}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(emp.invoicesTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(emp.guidesTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(emp.totalPix)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(emp.totalCash)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(emp.totalCreditCard)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(emp.totalBoleto)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                          {formatCurrency(emp.totalAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedOperatorId(isSelected ? 'all' : emp.operatorUserId)
                            }
                            className={`px-2.5 py-1 text-[11px] font-semibold border rounded cursor-pointer ${
                              isSelected
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'text-sky-700 border-slate-200 hover:bg-sky-50'
                            }`}
                          >
                            {isSelected ? 'Todos' : 'Filtrar'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Detalhamento de Recebimentos (Faturas + Guias) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
          <h4 className="text-xs font-bold text-slate-800">
            {viewMode === 'monthly' && canGeneral
              ? `Detalhamento dos Recebimentos do Mês (${activeItems.length})`
              : `Detalhamento dos Recebimentos do Dia (${activeItems.length})`}
          </h4>
          <span className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
            Total Filtrado: {formatCurrency(activeBreakdown.totalAmount)}
          </span>
        </div>

        {activeItems.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Nenhum recebimento quitado encontrado para os filtros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Data / Hora Baixa</th>
                  <th className="px-4 py-2.5 font-semibold">Documento</th>
                  <th className="px-4 py-2.5 font-semibold">Origem</th>
                  <th className="px-4 py-2.5 font-semibold">Cliente / Paciente</th>
                  <th className="px-4 py-2.5 font-semibold">Descrição</th>
                  <th className="px-4 py-2.5 font-semibold">Pagamento</th>
                  {canGeneral && <th className="px-4 py-2.5 font-semibold">Operador</th>}
                  <th className="px-4 py-2.5 font-semibold text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.paidAt}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-sky-800 whitespace-nowrap">
                      {item.documentCode}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                      {item.origin === 'guide' ? 'Guia Médica' : 'Mensalidade'}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{item.clientName}</div>
                      {item.patientName && item.patientName !== item.clientName && (
                        <div className="text-[10px] text-slate-500">Paciente: {item.patientName}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{item.description}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
                      {formatPaymentMethodBR(item.paymentMethod)}
                    </td>
                    {canGeneral && (
                      <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                        {item.operatorName}
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Histórico de Fechamentos Registrados */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h4 className="text-xs font-bold text-slate-800">
              {viewMode === 'monthly' && canGeneral
                ? `Histórico de Fechamentos Registrados no Mês (${monthlyClosingsForMonth.length})`
                : `Histórico de Fechamentos Diários Registrados (${
                    (viewMode === 'daily'
                      ? closings.filter((c) => {
                          if (!canGeneral && c.operatorUserId !== currentUser?.id) return false;
                          if (
                            canGeneral &&
                            activeOperatorFilter !== 'all' &&
                            c.operatorUserId !== activeOperatorFilter
                          ) {
                            return false;
                          }
                          return true;
                        })
                      : monthlyClosingsForMonth
                    ).length
                  })`}
            </h4>
          </div>
          {loadingClosings && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Carregando...</span>
            </span>
          )}
        </div>

        {closingsError && (
          <div className="p-3 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{closingsError}</span>
          </div>
        )}

        {(() => {
          const visibleClosings =
            viewMode === 'monthly' && canGeneral
              ? monthlyClosingsForMonth
              : closings.filter((c) => {
                  if (!canGeneral && c.operatorUserId !== currentUser?.id) return false;
                  if (
                    canGeneral &&
                    activeOperatorFilter !== 'all' &&
                    c.operatorUserId !== activeOperatorFilter
                  ) {
                    return false;
                  }
                  return true;
                });

          if (visibleClosings.length === 0) {
            return (
              <div className="p-8 text-center text-xs text-slate-500">
                Nenhum fechamento diário foi encerrado ainda para este filtro.
              </div>
            );
          }

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Data do Caixa</th>
                    <th className="px-4 py-2.5 font-semibold">Operador</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Baixas</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Pix</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Dinheiro</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Cartão / Boleto</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Total Fechado</th>
                    <th className="px-4 py-2.5 font-semibold">Fechado Em</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleClosings.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {c.closingDateBR}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-800">{c.operatorName}</div>
                        <div className="text-[10px] font-mono text-slate-400">@{c.operatorUsername}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {c.transactionsCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(c.totalPix)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(c.totalCash)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(c.totalCreditCard + c.totalBoleto)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {formatCurrency(c.totalAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                        <div className="font-mono text-[11px]">{c.closedAt}</div>
                        <div className="text-[10px] text-slate-400">Por: {c.closedByUserName}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openClosingReportModal(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50 border border-slate-200 rounded cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Relatório</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleExportItemsCsv(
                                c.itemsSnapshot || [],
                                `fechamento_caixa_${c.closingDate}_${c.operatorUsername}`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>CSV</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>

      {/* Modal de Confirmação do Fechamento de Caixa Diário */}
      {effectiveTargetOpForClose && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Confirmar Fechamento de Caixa Diário
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Data: {formatDateBR(selectedDate)} · Operador: {effectiveTargetOpForClose.operatorName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClosingTargetOpId(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {effectiveTargetOpForClose.existingClosing && (
              <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Já existe um fechamento registrado para este operador em {formatDateBR(selectedDate)} às{' '}
                  <strong>{effectiveTargetOpForClose.existingClosing.closedAt}</strong>. Confirmar agora
                  gerará um novo registro atualizado com os lançamentos atuais.
                </span>
              </div>
            )}

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs mb-4">
              <div className="flex justify-between">
                <span className="text-slate-500">Quantidade de Recebimentos:</span>
                <span className="font-mono font-bold text-slate-900">
                  {effectiveTargetOpForClose.breakdown.transactionsCount} lançamento(s)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Mensalidades ({effectiveTargetOpForClose.breakdown.invoicesCount}):
                </span>
                <span className="font-mono font-semibold text-slate-800">
                  {formatCurrency(effectiveTargetOpForClose.breakdown.invoicesTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Guias Médicas ({effectiveTargetOpForClose.breakdown.guidesCount}):
                </span>
                <span className="font-mono font-semibold text-slate-800">
                  {formatCurrency(effectiveTargetOpForClose.breakdown.guidesTotal)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Pix:</span>
                  <span className="font-mono font-semibold">{formatCurrency(effectiveTargetOpForClose.breakdown.totalPix)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Dinheiro:</span>
                  <span className="font-mono font-semibold">{formatCurrency(effectiveTargetOpForClose.breakdown.totalCash)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Cartão:</span>
                  <span className="font-mono font-semibold">{formatCurrency(effectiveTargetOpForClose.breakdown.totalCreditCard)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Boleto:</span>
                  <span className="font-mono font-semibold">{formatCurrency(effectiveTargetOpForClose.breakdown.totalBoleto)}</span>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                <span className="font-bold text-slate-800">Total Consolidado do Caixa:</span>
                <span className="text-lg font-black font-mono text-emerald-700">
                  {formatCurrency(effectiveTargetOpForClose.breakdown.totalAmount)}
                </span>
              </div>
            </div>

            <div className="mb-4 text-xs">
              <label className="block font-semibold text-slate-700 mb-1">
                Observações / Conferência de Valores (opcional)
              </label>
              <textarea
                rows={2}
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="Ex: Conferência física do dinheiro em espécie realizada sem divergências."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setClosingTargetOpId(null)}
                disabled={isSubmittingClose}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmCloseCash}
                disabled={isSubmittingClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isSubmittingClose ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Registrando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmar Fechamento e Gerar Relatório</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Relatório Detalhado e Impressão A4 */}
      {reportModal && (
        <PrintableModalPortal
          orientation={reportOrientation}
          overlayClassName="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
          cardClassName={`bg-white rounded-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col transition-[max-width] duration-200 ${
            reportOrientation === 'landscape' ? 'max-w-6xl' : 'max-w-4xl'
          }`}
        >
            {/* Barra de ações (oculta na impressão) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 mb-4 print:hidden shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{reportModal.title}</h3>
                <p className="text-[11px] text-slate-500">
                  Período: {reportModal.periodLabel} · {reportModal.operatorLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto justify-end">
                <PrintOrientationToggle
                  value={reportOrientation}
                  onChange={setReportOrientation}
                  compact
                />
                <button
                  type="button"
                  onClick={() =>
                    handleExportItemsCsv(
                      reportModal.items,
                      `relatorio_caixa_${reportModal.periodLabel.replace(/\//g, '-')}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerNativePrint()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir Relatório (A4)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportModal(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Área imprimível A4 */}
            <div
              id="printable-cash-closing-content"
              data-print-content="true"
              className="flex-1 overflow-y-auto space-y-5 text-xs text-slate-800 pr-1 print:overflow-visible"
            >
              {/* Cabeçalho Oficial da Empresa */}
              <div className="flex items-start justify-between pb-4 border-b-2 border-slate-800">
                <div className="flex items-center gap-3">
                  {settings?.logoUrl && (
                    <img
                      src={settings.logoUrl}
                      alt={companyName}
                      className="h-10 max-w-[120px] object-contain"
                    />
                  )}
                  <div>
                    <h4 className="text-base font-bold text-slate-900">{companyName}</h4>
                    <p className="text-[11px] text-slate-600">
                      CNPJ: {settings?.cnpj || '—'} · Tel: {settings?.phone || '—'}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-900 uppercase">{reportModal.title}</div>
                  <div className="text-[11px] text-slate-600 font-mono">
                    Referência: <strong>{reportModal.periodLabel}</strong>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Emitido em: {getCurrentDateTimeBR()}
                  </div>
                </div>
              </div>

              {/* Metadados do Caixa */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px]">
                <div>
                  <span className="text-slate-500 block">Operador / Escopo</span>
                  <span className="font-bold text-slate-900">{reportModal.operatorLabel}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Qtd. Lançamentos</span>
                  <span className="font-mono font-bold text-slate-900">
                    {reportModal.breakdown.transactionsCount} ({reportModal.breakdown.invoicesCount} mens. /{' '}
                    {reportModal.breakdown.guidesCount} guias)
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Situação / Registro</span>
                  <span className="font-semibold text-slate-900">
                    {reportModal.closedAtLabel ? `Fechado em ${reportModal.closedAtLabel}` : 'Conferência ao vivo'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block">Total Consolidado</span>
                  <span className="text-sm font-mono font-bold text-emerald-700">
                    {formatCurrency(reportModal.breakdown.totalAmount)}
                  </span>
                </div>
              </div>

              {/* Totais por Forma de Pagamento e Origem */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px]">
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <span className="text-slate-500 block">Pix</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(reportModal.breakdown.totalPix)}
                  </span>
                </div>
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <span className="text-slate-500 block">Dinheiro</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(reportModal.breakdown.totalCash)}
                  </span>
                </div>
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <span className="text-slate-500 block">Cartão</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(reportModal.breakdown.totalCreditCard)}
                  </span>
                </div>
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <span className="text-slate-500 block">Boleto</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(reportModal.breakdown.totalBoleto)}
                  </span>
                </div>
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <span className="text-slate-500 block">Mensalidades</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(reportModal.breakdown.invoicesTotal)}
                  </span>
                </div>
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <span className="text-slate-500 block">Guias Médicas</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(reportModal.breakdown.guidesTotal)}
                  </span>
                </div>
              </div>

              {reportModal.notes && (
                <div className="p-3 border border-slate-200 rounded-lg text-[11px] bg-slate-50">
                  <span className="font-bold text-slate-700">Observações: </span>
                  <span className="text-slate-700">{reportModal.notes}</span>
                </div>
              )}

              {/* Resumo por funcionário quando Mensal Geral */}
              {reportModal.employeeSummaries && reportModal.employeeSummaries.length > 0 && (
                <div>
                  <h5 className="text-xs font-bold text-slate-800 mb-2">
                    Consolidado por Funcionário no Período
                  </h5>
                  <table className="w-full text-[11px] text-left border border-slate-300">
                    <thead className="bg-slate-100 border-b border-slate-300">
                      <tr>
                        <th className="px-2.5 py-1.5 font-bold">Funcionário</th>
                        <th className="px-2.5 py-1.5 font-bold text-right">Baixas</th>
                        <th className="px-2.5 py-1.5 font-bold text-right">Pix</th>
                        <th className="px-2.5 py-1.5 font-bold text-right">Dinheiro</th>
                        <th className="px-2.5 py-1.5 font-bold text-right">Cartão</th>
                        <th className="px-2.5 py-1.5 font-bold text-right">Boleto</th>
                        <th className="px-2.5 py-1.5 font-bold text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {reportModal.employeeSummaries.map((emp) => (
                        <tr key={emp.operatorUserId}>
                          <td className="px-2.5 py-1.5 font-semibold">{emp.operatorName}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono">{emp.transactionsCount}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(emp.totalPix)}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(emp.totalCash)}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(emp.totalCreditCard)}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(emp.totalBoleto)}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-bold">{formatCurrency(emp.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Lista Analítica dos Lançamentos */}
              <div>
                <h5 className="text-xs font-bold text-slate-800 mb-2">
                  Detalhamento dos Recebimentos ({reportModal.items.length})
                </h5>
                {reportModal.items.length === 0 ? (
                  <p className="text-[11px] text-slate-500 p-4 border border-slate-200 rounded-lg text-center">
                    Nenhum recebimento registrado neste fechamento.
                  </p>
                ) : (
                  <table className="w-full text-[11px] text-left border border-slate-300">
                    <thead className="bg-slate-100 border-b border-slate-300">
                      <tr>
                        <th className="px-2.5 py-1.5 font-bold">Data/Hora</th>
                        <th className="px-2.5 py-1.5 font-bold">Documento</th>
                        <th className="px-2.5 py-1.5 font-bold">Origem</th>
                        <th className="px-2.5 py-1.5 font-bold">Cliente / Descrição</th>
                        <th className="px-2.5 py-1.5 font-bold">Forma</th>
                        <th className="px-2.5 py-1.5 font-bold">Operador</th>
                        <th className="px-2.5 py-1.5 font-bold text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {reportModal.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-2.5 py-1.5 font-mono whitespace-nowrap">{item.paidAt}</td>
                          <td className="px-2.5 py-1.5 font-mono whitespace-nowrap">{item.documentCode}</td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {item.origin === 'guide' ? 'Guia' : 'Mensalidade'}
                          </td>
                          <td className="px-2.5 py-1.5">
                            <span className="font-semibold">{item.clientName}</span> — {item.description}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {formatPaymentMethodBR(item.paymentMethod)}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">{item.operatorName}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-bold whitespace-nowrap">
                            {formatCurrency(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Assinaturas para Conferência Física */}
              <div className="grid grid-cols-2 gap-8 pt-10 pb-2 text-center text-[11px]">
                <div>
                  <div className="border-t border-slate-500 pt-1.5 font-semibold text-slate-800">
                    {reportModal.operatorLabel}
                  </div>
                  <div className="text-[10px] text-slate-500">Operador / Responsável pelo Caixa</div>
                </div>
                <div>
                  <div className="border-t border-slate-500 pt-1.5 font-semibold text-slate-800">
                    Conferência Financeira / Gerência
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {reportModal.closedByLabel
                      ? `Validado por ${reportModal.closedByLabel}`
                      : companyName}
                  </div>
                </div>
              </div>
            </div>
        </PrintableModalPortal>
      )}
    </div>
  );
};

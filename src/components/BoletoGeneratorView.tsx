import React, { useState, useMemo } from 'react';
import { Invoice, Client, Plan, CompanySettings } from '../types';
import {
  formatCurrency,
  formatDateBR,
  generateFutureCompetences,
  buildInvoiceForCompetence,
  CompetenceOption,
} from '../utils/formatters';
import {
  FileText, Search, Filter, Printer, CheckSquare, Square,
  Calendar, User, AlertCircle, Smartphone, Check, Users,
  ArrowRight, CheckCircle2, ChevronRight, RefreshCw, Clock,
  CalendarDays, Layers, Sparkles
} from 'lucide-react';

interface BoletoGeneratorViewProps {
  invoices: Invoice[];
  clients: Client[];
  plans: Plan[];
  settings?: CompanySettings;
  onOpenBoletoPrint: (selectedInvoices: Invoice[]) => void;
  onOpenPixModal: (invoice: Invoice) => void;
  onBatchGenerateInvoices?: (newInvoices: Invoice[], andPrint?: boolean) => void;
}

export const BoletoGeneratorView: React.FC<BoletoGeneratorViewProps> = ({
  invoices,
  clients,
  plans,
  settings,
  onOpenBoletoPrint,
  onOpenPixModal,
  onBatchGenerateInvoices,
}) => {
  // Modo de Escopo dos Clientes: 'all_clients' | 'selected_clients' | 'existing_invoices'
  const [targetScope, setTargetScope] = useState<'all_clients' | 'selected_clients' | 'existing_invoices'>('all_clients');

  // Competências futuras disponíveis (12 meses a partir de Outubro/2026)
  const futureCompetences = useMemo<CompetenceOption[]>(() => {
    return generateFutureCompetences(2026, 10, 12);
  }, []);

  // Meses selecionados para emissão dos boletos (inicialmente os próximos 3 meses: Out, Nov, Dez)
  const [selectedCompetences, setSelectedCompetences] = useState<Set<string>>(
    new Set(['10/2026', '11/2026', '12/2026'])
  );

  // Busca e seleção individual/múltipla de clientes
  const [clientSearchQuery, setClientSearchQuery] = useState<string>('');
  const [selectedClientIds, setSelectedClientIds] = useState<Set<string>>(
    new Set(clients.slice(0, 1).map((c) => c.id))
  );

  // Seleção de itens específicos na tabela de resultados
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set());

  // Clientes filtrados na busca
  const searchedClients = useMemo(() => {
    if (!clientSearchQuery.trim()) {
      return clients;
    }
    const query = clientSearchQuery.toLowerCase().replace(/[.\-\s]/g, '');
    return clients.filter((c) => {
      const cleanCpf = c.cpf.replace(/[.\-\s]/g, '');
      const matchName = c.name.toLowerCase().includes(clientSearchQuery.toLowerCase());
      const matchCpf = cleanCpf.includes(query);
      return matchName || matchCpf;
    });
  }, [clients, clientSearchQuery]);

  // Ações de seleção de clientes
  const handleToggleClient = (id: string) => {
    const next = new Set(selectedClientIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedClientIds(next);
  };

  const handleSelectAllSearchedClients = () => {
    if (selectedClientIds.size === searchedClients.length && searchedClients.length > 0) {
      setSelectedClientIds(new Set());
    } else {
      setSelectedClientIds(new Set(searchedClients.map((c) => c.id)));
    }
  };

  // Ações de seleção de meses futuros
  const handleToggleCompetence = (code: string) => {
    const next = new Set(selectedCompetences);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    setSelectedCompetences(next);
  };

  // Atalhos Rápidos de Meses
  const handlePresetNext3Months = () => {
    const next3 = futureCompetences.slice(0, 3).map((c) => c.code);
    setSelectedCompetences(new Set(next3));
  };

  const handlePresetUntilEndOfYear = () => {
    const currentYearMonths = futureCompetences.filter((c) => c.isCurrentYear).map((c) => c.code);
    setSelectedCompetences(new Set(currentYearMonths));
  };

  const handlePresetNext6Months = () => {
    const next6 = futureCompetences.slice(0, 6).map((c) => c.code);
    setSelectedCompetences(new Set(next6));
  };

  const handlePresetFullCarnet12Months = () => {
    setSelectedCompetences(new Set(futureCompetences.map((c) => c.code)));
  };

  const handleClearCompetences = () => {
    setSelectedCompetences(new Set());
  };

  // Determinar clientes participantes da emissão futura
  const targetClients = useMemo(() => {
    if (targetScope === 'all_clients') {
      return clients;
    }
    if (targetScope === 'selected_clients') {
      if (selectedClientIds.size > 0) {
        return clients.filter((c) => selectedClientIds.has(c.id));
      }
      return searchedClients;
    }
    return [];
  }, [targetScope, clients, selectedClientIds, searchedClients]);

  // Gerar boletos/faturas para os clientes e meses selecionados
  // Se já existir no histórico, usa a existente. Se for nova, constrói sob demanda.
  const generatedFutureInvoices = useMemo<Invoice[]>(() => {
    if (targetScope === 'existing_invoices') {
      return invoices;
    }

    if (targetClients.length === 0 || selectedCompetences.size === 0) {
      return [];
    }

    const result: Invoice[] = [];

    // Mapa de faturas já lançadas no sistema por cliente e mês
    const existingMap = new Map<string, Invoice>();
    invoices.forEach((inv) => {
      existingMap.set(`${inv.clientId}_${inv.referenceMonth}`, inv);
    });

    // Ordenar as competências cronologicamente
    const orderedCodes = futureCompetences
      .filter((fc) => selectedCompetences.has(fc.code))
      .map((fc) => fc.code);

    targetClients.forEach((client) => {
      const plan = plans.find((p) => p.id === client.planId) || plans[0];

      orderedCodes.forEach((monthCode) => {
        const key = `${client.id}_${monthCode}`;
        const existing = existingMap.get(key);

        if (existing) {
          result.push(existing);
        } else {
          // Criar fatura nova para esse mês futuro com identificador único e Pix oficial
          const candidate = buildInvoiceForCompetence(client, plan, monthCode, settings);
          result.push(candidate);
        }
      });
    });

    return result;
  }, [targetScope, targetClients, selectedCompetences, invoices, futureCompetences, plans, settings]);

  // Faturas selecionadas na tabela
  const selectedInvoicesList = useMemo(() => {
    return generatedFutureInvoices.filter((inv) => selectedInvoiceIds.has(inv.id));
  }, [generatedFutureInvoices, selectedInvoiceIds]);

  const selectedTotalAmount = selectedInvoicesList.reduce((acc, inv) => acc + inv.totalAmount, 0);

  // Ação principal: Gerar Faturas e Abrir Impressão do Carnê
  const handleGenerateAndPrintCarnet = () => {
    const payableInvoices = generatedFutureInvoices.filter((i) => i.status !== 'paid');
    if (payableInvoices.length === 0) return;

    if (onBatchGenerateInvoices) {
      // Grava faturas novas no sistema e abre imediatamente a impressão do carnê
      onBatchGenerateInvoices(payableInvoices, true);
    } else {
      onOpenBoletoPrint(payableInvoices);
    }
  };

  const handlePrintSelectedTableItems = () => {
    const listToPrint = selectedInvoicesList.length > 0
      ? selectedInvoicesList
      : generatedFutureInvoices.filter((i) => i.status !== 'paid');

    if (listToPrint.length === 0) return;

    if (onBatchGenerateInvoices) {
      onBatchGenerateInvoices(listToPrint, true);
    } else {
      onOpenBoletoPrint(listToPrint);
    }
  };

  const handleToggleInvoiceCheckbox = (id: string) => {
    const next = new Set(selectedInvoiceIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedInvoiceIds(next);
  };

  const handleSelectAllInTable = () => {
    const unpaids = generatedFutureInvoices.filter((i) => i.status !== 'paid');
    if (selectedInvoiceIds.size === unpaids.length && unpaids.length > 0) {
      setSelectedInvoiceIds(new Set());
    } else {
      setSelectedInvoiceIds(new Set(unpaids.map((i) => i.id)));
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner de Emissão de Carnê e Boletos Futuros */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 text-white shadow-md">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0">
              <CalendarDays className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-semibold tracking-wide uppercase mb-1">
                <Sparkles className="w-3 h-3" />
                <span>Emissão de Carnê & Boletos Futuros</span>
              </div>
              <h3 className="text-base font-bold">
                Emissão de Boletos por Mês ou Carnê Completo com QR Code Pix
              </h3>
              <p className="text-xs text-sky-100 mt-0.5 max-w-2xl">
                Escolha os clientes (todos ou específicos) e selecione múltiplos meses futuros (próximos 3 meses, até o fim do ano ou carnê anual) para gerar e imprimir carnês compactos prontos para pagamento.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
            <button
              onClick={handleGenerateAndPrintCarnet}
              disabled={generatedFutureInvoices.filter((i) => i.status !== 'paid').length === 0}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-xs font-extrabold text-sky-900 bg-white hover:bg-sky-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-lg transition-all cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4 text-sky-600" />
              <span>
                Gerar & Imprimir Carnê Pix ({generatedFutureInvoices.filter((i) => i.status !== 'paid').length} boletos)
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* PAINEL DE CONTROLE: SELEÇÃO DE CLIENTES E MESES */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden space-y-5 p-5">
        {/* PASSO 1: ESCOLHA DE PÚBLICO / CLIENTES */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600" />
              <span>1. Escolha os Clientes para a Emissão</span>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {targetClients.length} cliente(s) selecionado(s) para geração
            </span>
          </div>

          {/* Abas de Seleção de Clientes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label
              className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 ${
                targetScope === 'all_clients'
                  ? 'border-sky-600 bg-sky-50/50 shadow-2xs'
                  : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
              }`}
            >
              <input
                type="radio"
                name="targetScope"
                value="all_clients"
                checked={targetScope === 'all_clients'}
                onChange={() => setTargetScope('all_clients')}
                className="mt-0.5 w-4 h-4 text-sky-600 border-slate-300 focus:ring-sky-500 cursor-pointer"
              />
              <div>
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-600" />
                  <span>Todos os Clientes</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Gera carnês em massa para todos os <strong>{clients.length}</strong> clientes titulares.
                </div>
              </div>
            </label>

            <label
              className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 ${
                targetScope === 'selected_clients'
                  ? 'border-sky-600 bg-sky-50/50 shadow-2xs'
                  : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
              }`}
            >
              <input
                type="radio"
                name="targetScope"
                value="selected_clients"
                checked={targetScope === 'selected_clients'}
                onChange={() => setTargetScope('selected_clients')}
                className="mt-0.5 w-4 h-4 text-sky-600 border-slate-300 focus:ring-sky-500 cursor-pointer"
              />
              <div>
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <User className="w-4 h-4 text-indigo-600" />
                  <span>Clientes Selecionados</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Pesquise por nome/CPF e marque 1 ou vários clientes específicos.
                </div>
              </div>
            </label>

            <label
              className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 ${
                targetScope === 'existing_invoices'
                  ? 'border-amber-600 bg-amber-50/50 shadow-2xs'
                  : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
              }`}
            >
              <input
                type="radio"
                name="targetScope"
                value="existing_invoices"
                checked={targetScope === 'existing_invoices'}
                onChange={() => setTargetScope('existing_invoices')}
                className="mt-0.5 w-4 h-4 text-amber-600 border-slate-300 focus:ring-amber-500 cursor-pointer"
              />
              <div>
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>Boletos Já Emitidos / Em Atraso</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Consultar ou reimprimir faturas existentes de meses anteriores ou em atraso.
                </div>
              </div>
            </label>
          </div>

          {/* Seletor Dinâmico de Clientes quando 'selected_clients' estiver ativo */}
          {targetScope === 'selected_clients' && (
            <div className="mt-3 p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={clientSearchQuery}
                    onChange={(e) => setClientSearchQuery(e.target.value)}
                    placeholder="Buscar cliente por nome ou CPF..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={handleSelectAllSearchedClients}
                    className="inline-flex items-center gap-1.5 font-bold text-sky-700 hover:text-sky-800 cursor-pointer"
                  >
                    {selectedClientIds.size === searchedClients.length && searchedClients.length > 0 ? (
                      <CheckSquare className="w-4 h-4 text-sky-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                    <span>Marcar Todos os {searchedClients.length} Encontrados</span>
                  </button>

                  {selectedClientIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedClientIds(new Set())}
                      className="text-slate-500 hover:text-slate-700 underline text-[11px] cursor-pointer"
                    >
                      Desmarcar todos
                    </button>
                  )}
                </div>
              </div>

              {/* Grid de Clientes com Checkbox */}
              <div className="max-h-48 overflow-y-auto p-2 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 bg-white rounded-lg border border-slate-200">
                {searchedClients.map((client) => {
                  const isChecked = selectedClientIds.has(client.id);
                  const isClientOverdue = invoices.some((i) => i.clientId === client.id && i.status === 'overdue');

                  return (
                    <div
                      key={client.id}
                      onClick={() => handleToggleClient(client.id)}
                      className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex items-start gap-2.5 ${
                        isChecked
                          ? 'border-sky-500 bg-sky-50/50 shadow-2xs'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {}}
                        className="mt-0.5 w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer pointer-events-none"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-900 truncate flex items-center justify-between">
                          <span className="truncate">{client.name}</span>
                          {isClientOverdue && (
                            <span className="text-[9px] font-bold text-rose-700 bg-rose-100 px-1 rounded shrink-0">
                              Atraso
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          CPF: {client.cpf}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {client.dependents.length} dependente(s) · Venc. dia {client.dueDay}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* PASSO 2: SELEÇÃO DE MESES FUTUROS (GRADE DE CHECKBOXES E ATALHOS RÁPIDOS) */}
        {targetScope !== 'existing_invoices' && (
          <div className="pt-4 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
              <div>
                <div className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-sky-600" />
                  <span>2. Selecione os Meses para Gerar o Carnê</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Marque individualmente os meses desejados ou use os atalhos para gerar rapidamente 3 meses, até o fim do ano ou carnê anual.
                </p>
              </div>

              {/* Botões de Atalhos Rápidos */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePresetNext3Months}
                  className="px-2.5 py-1 text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer"
                >
                  Próximos 3 Meses
                </button>
                <button
                  type="button"
                  onClick={handlePresetUntilEndOfYear}
                  className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
                >
                  Até o Final do Ano
                </button>
                <button
                  type="button"
                  onClick={handlePresetNext6Months}
                  className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  Próximos 6 Meses
                </button>
                <button
                  type="button"
                  onClick={handlePresetFullCarnet12Months}
                  className="px-2.5 py-1 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                >
                  Carnê 12 Meses
                </button>
                <button
                  type="button"
                  onClick={handleClearCompetences}
                  className="px-2 py-1 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  Limpar
                </button>
              </div>
            </div>

            {/* Grade de Checkboxes dos 12 Meses Futuros */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
              {futureCompetences.map((comp) => {
                const isSelected = selectedCompetences.has(comp.code);

                return (
                  <div
                    key={comp.code}
                    onClick={() => handleToggleCompetence(comp.code)}
                    className={`p-3 rounded-xl border text-xs cursor-pointer transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50/60 shadow-2xs text-sky-950 font-bold'
                        : 'border-slate-200 hover:border-slate-300 bg-slate-50/50 text-slate-700 font-medium'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-[11px] text-slate-500">{comp.code}</span>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 pointer-events-none"
                      />
                    </div>
                    <div className="text-sm font-extrabold truncate">
                      {comp.label.split('/')[0]}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Ano {comp.year} {comp.isCurrentYear ? '(Ano Atual)' : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* RESUMO DA GERAÇÃO & BARRA DE AÇÃO */}
        <div className="pt-4 border-t border-slate-200 bg-slate-50 -mx-5 -mb-5 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500">
              Resumo da Emissão:
            </div>
            <div className="text-sm font-extrabold text-slate-900 flex flex-wrap items-center gap-2">
              <span className="text-sky-700">{targetClients.length} cliente(s)</span>
              <span className="text-slate-400">×</span>
              <span className="text-indigo-700">{selectedCompetences.size} mês(es) selecionado(s)</span>
              <span className="text-slate-400">=</span>
              <span className="text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md font-mono">
                {generatedFutureInvoices.length} boleto(s) no carnê
              </span>
            </div>
            <div className="text-[11px] text-slate-500">
              Valor Total do Lote:{' '}
              <strong className="font-mono text-slate-900 font-bold">
                {formatCurrency(generatedFutureInvoices.reduce((a, b) => a + b.totalAmount, 0))}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleGenerateAndPrintCarnet}
              disabled={generatedFutureInvoices.filter((i) => i.status !== 'paid').length === 0}
              className="inline-flex items-center gap-2 px-6 py-3 text-xs font-extrabold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>Gerar & Imprimir Carnê Pix ({generatedFutureInvoices.filter((i) => i.status !== 'paid').length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* TABELA DE PRÉ-VISUALIZAÇÃO DOS BOLETOS */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <button
              onClick={handleSelectAllInTable}
              className="inline-flex items-center gap-1.5 font-bold text-slate-700 hover:text-sky-600 transition-colors cursor-pointer"
            >
              {selectedInvoiceIds.size === generatedFutureInvoices.filter((i) => i.status !== 'paid').length && generatedFutureInvoices.filter((i) => i.status !== 'paid').length > 0 ? (
                <CheckSquare className="w-4 h-4 text-sky-600" />
              ) : (
                <Square className="w-4 h-4 text-slate-400" />
              )}
              <span>
                Selecionar Todos Não Pagos ({generatedFutureInvoices.filter((i) => i.status !== 'paid').length})
              </span>
            </button>

            {selectedInvoiceIds.size > 0 && (
              <span className="text-slate-500">
                · <strong className="text-slate-900">{selectedInvoiceIds.size}</strong> boleto(s) marcado(s) ({formatCurrency(selectedTotalAmount)})
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {selectedInvoiceIds.size > 0 && (
              <button
                onClick={handlePrintSelectedTableItems}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir {selectedInvoiceIds.size} Marcados</span>
              </button>
            )}
            <span className="text-slate-500">
              Total da Relação:{' '}
              <strong className="font-mono text-slate-900 font-bold">
                {formatCurrency(generatedFutureInvoices.reduce((a, b) => a + b.totalAmount, 0))}
              </strong>
            </span>
          </div>
        </div>

        {generatedFutureInvoices.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 space-y-2">
            <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="font-semibold text-slate-700">Nenhum boleto selecionado</div>
            <p className="text-slate-400 max-w-sm mx-auto">
              Selecione pelo menos um mês futuro acima ou escolha clientes para compor a lista do carnê.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-10"></th>
                  <th className="px-4 py-3 font-semibold">Cliente Titular</th>
                  <th className="px-4 py-3 font-semibold">Competência</th>
                  <th className="px-4 py-3 font-semibold">Data de Vencimento</th>
                  <th className="px-4 py-3 font-semibold">Composição do Valor</th>
                  <th className="px-4 py-3 font-semibold">Valor Total</th>
                  <th className="px-4 py-3 font-semibold">Status / Origem</th>
                  <th className="px-4 py-3 font-semibold text-right">Ação Individual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {generatedFutureInvoices.map((inv) => {
                  const isChecked = selectedInvoiceIds.has(inv.id);
                  const isOverdue = inv.status === 'overdue';
                  const isPaid = inv.status === 'paid';
                  const isAlreadySaved = invoices.some((i) => i.id === inv.id);

                  return (
                    <tr
                      key={inv.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isChecked ? 'bg-sky-50/40' : ''
                      } ${isPaid ? 'opacity-60 bg-slate-50/30' : ''}`}
                    >
                      <td className="px-4 py-3">
                        {!isPaid && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleInvoiceCheckbox(inv.id)}
                            className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
                          />
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{inv.clientName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          CPF: {inv.clientCpf} · {inv.dependentsCount} dep
                        </div>
                      </td>

                      <td className="px-4 py-3 font-bold text-sky-900">
                        {inv.referenceMonth}
                      </td>

                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {formatDateBR(inv.dueDate)}
                      </td>

                      <td className="px-4 py-3 text-slate-500 text-[11px]">
                        Titular {formatCurrency(inv.baseAmount)} + {inv.dependentsCount} dep ({formatCurrency(inv.dependentsAmount)})
                        {inv.exemptDependentsCount && inv.exemptDependentsCount > 0 ? (
                          <span className="text-emerald-600 ml-1">({inv.exemptDependentsCount} isento)</span>
                        ) : null}
                      </td>

                      <td className="px-4 py-3 font-mono font-bold text-slate-900 tabular-nums">
                        {formatCurrency(inv.totalAmount)}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                            isPaid
                              ? 'bg-emerald-100 text-emerald-700'
                              : isOverdue
                              ? 'bg-rose-100 text-rose-700 font-bold'
                              : 'bg-amber-100 text-amber-700'
                          }`}>
                            {isPaid ? 'Pago' : isOverdue ? 'Em Atraso' : 'A Vencer'}
                          </span>
                          {!isAlreadySaved && (
                            <span className="text-[9px] font-medium text-sky-700 bg-sky-100 px-1.5 py-0.2 rounded">
                              Carnê Futuro
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {!isPaid ? (
                            <>
                              <button
                                onClick={() => {
                                  if (onBatchGenerateInvoices) {
                                    onBatchGenerateInvoices([inv], true);
                                  } else {
                                    onOpenBoletoPrint([inv]);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors cursor-pointer"
                                title="Visualizar e imprimir este boleto"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Boleto Pix</span>
                              </button>

                              {isOverdue && (
                                <button
                                  onClick={() => onOpenPixModal(inv)}
                                  className="p-1 text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-md transition-colors cursor-pointer"
                                  title="Cobrar via Pix / WhatsApp"
                                >
                                  <Smartphone className="w-3.5 h-3.5 text-rose-600" />
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              Quitado
                            </span>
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
  );
};

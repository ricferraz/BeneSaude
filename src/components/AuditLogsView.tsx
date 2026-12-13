import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AuditLog,
  AuditModule,
  AuditAction,
  CompanySettings,
  User,
} from '../types';
import {
  fetchAuditLogsApi,
  pruneAuditLogsApi,
} from '../services/api';
import {
  formatAuditModuleBR,
  formatAuditActionBR,
  computeAuditDiffItems,
  getCurrentDateIsoBR,
} from '../utils/formatters';
import {
  History,
  Search,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  FileSpreadsheet,
  Printer,
  Trash2,
  ShieldAlert,
  AlertTriangle,
  Loader2,
  Filter,
  X,
  ArrowRight,
  UserCheck,
  Globe,
  Monitor,
} from 'lucide-react';

interface AuditLogsViewProps {
  currentUser: User;
  users: User[];
  settings?: CompanySettings;
  variant: 'system' | 'reports';
  showToast?: (msg: string) => void;
}

const MODULE_OPTIONS: { value: AuditModule | 'all'; label: string }[] = [
  { value: 'all', label: 'Todos os Módulos' },
  { value: 'auth', label: 'Autenticação & Acessos' },
  { value: 'clients', label: 'Clientes & Dependentes' },
  { value: 'billing', label: 'Cobranças & Faturas' },
  { value: 'guides', label: 'Guias Médicas' },
  { value: 'plans', label: 'Planos' },
  { value: 'partners', label: 'Parceiros Credenciados' },
  { value: 'settings', label: 'Configurações' },
  { value: 'users', label: 'Usuários & Acessos' },
  { value: 'database', label: 'Banco de Dados & Sistema' },
  { value: 'audit', label: 'Auditoria' },
];

const ACTION_OPTIONS: { value: AuditAction | 'all'; label: string }[] = [
  { value: 'all', label: 'Todas as Ações' },
  { value: 'login', label: 'Login Realizado' },
  { value: 'login_failed', label: 'Falha de Login' },
  { value: 'login_blocked', label: 'Acesso Bloqueado' },
  { value: 'supervisor_verify', label: 'Validação Supervisor' },
  { value: 'supervisor_bruteforce_lockout', label: 'Bloqueio Força Bruta (Guia)' },
  { value: 'create', label: 'Cadastro' },
  { value: 'update', label: 'Alteração' },
  { value: 'settle', label: 'Baixa / Pagamento' },
  { value: 'authorize_override', label: 'Autorização Exceção' },
  { value: 'auto_status', label: 'Status Automático' },
  { value: 'seed', label: 'Carga Inicial (Seed)' },
  { value: 'db_config', label: 'Configuração de Banco' },
  { value: 'cancel', label: 'Cancelamento' },
  { value: 'reactivate', label: 'Reativação' },
  { value: 'migrate', label: 'Migração de Tipo' },
  { value: 'delete', label: 'Exclusão' },
  { value: 'prune', label: 'Limpeza de Logs' },
];

function getActionBadgeStyle(action: AuditAction): string {
  switch (action) {
    case 'create':
    case 'reactivate':
    case 'settle':
    case 'login':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'update':
    case 'migrate':
    case 'auto_status':
    case 'seed':
    case 'db_config':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'authorize_override':
    case 'cancel':
    case 'login_failed':
    case 'supervisor_verify':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'delete':
    case 'prune':
    case 'login_blocked':
    case 'supervisor_bruteforce_lockout':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function getRoleLabelBR(role: string): string {
  if (role === 'developer') return 'DEV';
  if (role === 'admin') return 'Admin';
  if (role === 'supervisor') return 'Supervisor';
  if (role === 'attendant') return 'Atendente';
  if (role === 'system') return 'Sistema';
  if (role === 'anonymous' || role === 'unknown') return 'Visitante';
  return role || 'Sistema';
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({
  currentUser,
  users,
  settings,
  variant,
  showToast,
}) => {
  const isDeveloper = currentUser?.role === 'developer';

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Linhas expandidas & Paginação
  const [expandedLogIds, setExpandedLogIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  // Modal de Limpeza Exclusivo DEV
  const [showPruneModal, setShowPruneModal] = useState<boolean>(false);
  const [pruneDays, setPruneDays] = useState<number>(90);
  const [isPruning, setIsPruning] = useState<boolean>(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchAuditLogsApi({
      module: moduleFilter,
      action: actionFilter,
      actorUserId: actorFilter,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      search: searchTerm.trim() || undefined,
      limit: 1000,
    });
    if (!res.success) {
      setError(res.error || 'Não foi possível carregar os registros de auditoria.');
      setLogs([]);
    } else {
      setLogs(res.logs);
    }
    setLoading(false);
    setCurrentPage(1);
  }, [moduleFilter, actionFilter, actorFilter, startDate, endDate, searchTerm]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const availableActors = useMemo(() => {
    const map = new Map<string, string>();
    users.forEach((u) => {
      if (u.id) map.set(u.id, `${u.name} (@${u.username})`);
    });
    logs.forEach((l) => {
      if (l.actorUserId && !map.has(l.actorUserId)) {
        map.set(l.actorUserId, `${l.actorName} (@${l.actorUsername})`);
      }
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [users, logs]);

  const summaryStats = useMemo(() => {
    let createsAndPayments = 0;
    let updatesAndStatus = 0;
    let deletionsAndPrunes = 0;
    logs.forEach((l) => {
      if (l.action === 'create' || l.action === 'settle' || l.action === 'reactivate' || l.action === 'login') {
        createsAndPayments += 1;
      } else if (l.action === 'delete' || l.action === 'prune' || l.action === 'login_failed' || l.action === 'login_blocked') {
        deletionsAndPrunes += 1;
      } else {
        updatesAndStatus += 1;
      }
    });
    return {
      total: logs.length,
      createsAndPayments,
      updatesAndStatus,
      deletionsAndPrunes,
    };
  }, [logs]);

  const totalPages = Math.max(1, Math.ceil(logs.length / pageSize));
  const paginatedLogs = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, currentPage, pageSize, totalPages]);

  const toggleExpandRow = (logId: string) => {
    setExpandedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(logId)) {
        next.delete(logId);
      } else {
        next.add(logId);
      }
      return next;
    });
  };

  const handleClearFilters = () => {
    setSearchTerm('');
    setModuleFilter('all');
    setActionFilter('all');
    setActorFilter('all');
    setStartDate('');
    setEndDate('');
    setCurrentPage(1);
  };

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    moduleFilter !== 'all' ||
    actionFilter !== 'all' ||
    actorFilter !== 'all' ||
    Boolean(startDate) ||
    Boolean(endDate);

  const handleExportCSV = () => {
    const escapeCsv = (val: any) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };

    const header = [
      'ID',
      'Data/Hora (Brasília)',
      'Operador',
      'Login',
      'Perfil',
      'IP de Origem',
      'Dispositivo (User-Agent)',
      'Módulo',
      'Ação',
      'Registro Afetado',
      'ID do Registro',
      'Campos Alterados',
      'Resumo da Operação',
    ];

    const rows = logs.map((l) => [
      escapeCsv(l.id),
      escapeCsv(l.createdAt),
      escapeCsv(l.actorName),
      escapeCsv(`@${l.actorUsername}`),
      escapeCsv(getRoleLabelBR(l.actorRole)),
      escapeCsv(l.ipAddress || ''),
      escapeCsv(l.userAgent || ''),
      escapeCsv(formatAuditModuleBR(l.module)),
      escapeCsv(formatAuditActionBR(l.action)),
      escapeCsv(l.entityLabel),
      escapeCsv(l.entityId),
      escapeCsv((l.changedFields || []).join(' | ')),
      escapeCsv(l.summary),
    ]);

    const csvContent = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `auditoria_benesaude_${getCurrentDateIsoBR()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast?.(`Planilha CSV exportada com ${logs.length} registro(s) de auditoria.`);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleConfirmPrune = async () => {
    if (!isDeveloper) return;
    setIsPruning(true);
    const res = await pruneAuditLogsApi(pruneDays);
    setIsPruning(false);
    if (!res.success) {
      setError(res.error || 'Erro ao limpar logs antigos.');
      return;
    }
    setShowPruneModal(false);
    showToast?.(res.message || `${res.deletedCount} registro(s) antigo(s) removido(s).`);
    await loadLogs();
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho contextual (Sistema vs Relatórios) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-sky-600" />
            <span>
              {variant === 'reports'
                ? 'Relatório de Log de Auditoria do Sistema'
                : 'Log de Auditoria & Rastreabilidade'}
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Histórico imutável de cadastros, alterações, exclusões, cobranças, guias e configurações. Clique em qualquer linha para inspecionar os campos Antes / Depois.
          </p>
        </div>

        <div className="print:hidden flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={loadLogs}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Exportar CSV</span>
          </button>

          {variant === 'reports' && (
            <button
              type="button"
              onClick={handlePrint}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span>Imprimir</span>
            </button>
          )}

          {isDeveloper && (
            <button
              type="button"
              onClick={() => setShowPruneModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors cursor-pointer"
              title="Exclusivo Programador (DEV): remover logs anteriores a X dias"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
              <span>Limpar Logs Antigos (DEV)</span>
            </button>
          )}
        </div>
      </div>

      {/* Cabeçalho de impressão no modo Relatórios */}
      <div className="hidden print:block pb-3 border-b border-slate-300">
        <div className="text-sm font-bold text-slate-900">
          {settings?.systemName || 'BeneSaúde'} — Relatório de Auditoria
        </div>
        <div className="text-xs text-slate-600">
          Operador: {currentUser.name} · Registros exibidos: {logs.length}
        </div>
      </div>

      {/* Faixa de Métricas Resumidas (1px borders, sem aninhamento) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl">
          <div className="text-[11px] font-medium text-slate-500">Eventos Registrados</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {summaryStats.total}
          </div>
        </div>
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl">
          <div className="text-[11px] font-medium text-slate-500">Cadastros, Baixas & Logins</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
            {summaryStats.createsAndPayments}
          </div>
        </div>
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl">
          <div className="text-[11px] font-medium text-slate-500">Alterações & Automáticos</div>
          <div className="text-xl font-bold font-mono tabular-nums text-sky-700 mt-0.5">
            {summaryStats.updatesAndStatus}
          </div>
        </div>
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl">
          <div className="text-[11px] font-medium text-slate-500">Exclusões & Alertas Acesso</div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">
            {summaryStats.deletionsAndPrunes}
          </div>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="print:hidden p-4 bg-white border border-slate-200 rounded-2xl space-y-3">
        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por resumo, IP de origem, usuário, cliente, código..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              aria-label="Filtrar por módulo"
            >
              {MODULE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              aria-label="Filtrar por ação"
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              aria-label="Filtrar por operador"
            >
              <option value="all">Todos os Operadores</option>
              {availableActors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                title="Data inicial"
                className="w-full px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                title="Data final"
                className="w-full px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono"
              />
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-sky-600" />
              <span>Filtros ativos aplicados ({logs.length} resultado(s))</span>
            </span>
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Limpar Filtros</span>
            </button>
          </div>
        )}
      </div>

      {/* Erro de permissão ou comunicação */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-xs text-rose-800">
          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Não foi possível consultar os logs de auditoria</div>
            <div className="mt-0.5">{error}</div>
          </div>
        </div>
      )}

      {/* Tabela de Auditoria com Linhas Expansíveis */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 text-sky-600 animate-spin" />
            <span>Carregando histórico de auditoria...</span>
          </div>
        ) : paginatedLogs.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="font-semibold text-slate-700">Nenhum evento de auditoria encontrado</div>
            <p className="mt-1 text-slate-400">
              {hasActiveFilters
                ? 'Tente ajustar ou limpar os filtros de pesquisa.'
                : 'As próximas alterações cadastrais, baixas, guias e configurações aparecerão aqui.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  <th className="w-9 px-3 py-3 text-center print:hidden"></th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Data / Hora</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Operador</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Módulo</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Ação</th>
                  <th className="px-3.5 py-3">Registro Afetado</th>
                  <th className="px-3.5 py-3">Resumo da Movimentação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedLogs.map((log) => {
                  const isExpanded = expandedLogIds.has(log.id);
                  const diffItems = isExpanded ? computeAuditDiffItems(log.beforeData, log.afterData) : [];
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() => toggleExpandRow(log.id)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? 'bg-sky-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-3 text-center text-slate-400 print:hidden">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-sky-600 mx-auto" />
                          ) : (
                            <ChevronRight className="w-4 h-4 mx-auto" />
                          )}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-700">
                          {log.createdAt}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{log.actorName}</span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                              {getRoleLabelBR(log.actorRole)}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1.5">
                            <span>@{log.actorUsername}</span>
                            {log.ipAddress && (
                              <span className="text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                                {log.ipAddress}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            {formatAuditModuleBR(log.module)}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <span
                            className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md border ${getActionBadgeStyle(
                              log.action
                            )}`}
                          >
                            {formatAuditActionBR(log.action)}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 max-w-[210px]">
                          <div className="font-semibold text-slate-800 truncate" title={log.entityLabel}>
                            {log.entityLabel || log.entityId}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate" title={log.entityId}>
                            {log.entityId}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-slate-700">
                          <div>{log.summary}</div>
                          {log.changedFields && log.changedFields.length > 0 && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              Campos: {log.changedFields.slice(0, 4).join(', ')}
                              {log.changedFields.length > 4 ? ` (+${log.changedFields.length - 4})` : ''}
                            </div>
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={7} className="px-5 py-4 border-t border-slate-200">
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                                <div className="flex items-center gap-2 font-semibold text-slate-800">
                                  <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                                  <span>Detalhamento de Alterações (Antes × Depois)</span>
                                </div>
                                <div className="font-mono text-[10px] text-slate-400">
                                  Evento ID: {log.id}
                                </div>
                              </div>

                              {(log.ipAddress || log.userAgent) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3 bg-white border border-slate-200 rounded-xl text-[11px]">
                                  <div className="flex items-start gap-2">
                                    <Globe className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        IP de Origem
                                      </div>
                                      <div className="font-mono font-semibold text-slate-800 break-all">
                                        {log.ipAddress || 'Não identificado'}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-start gap-2">
                                    <Monitor className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        Dispositivo / Navegador (User-Agent)
                                      </div>
                                      <div className="font-mono text-slate-700 break-all">
                                        {log.userAgent || 'Não informado'}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {diffItems.length > 0 ? (
                                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                                  <table className="w-full text-left border-collapse text-[11px]">
                                    <thead>
                                      <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-600 font-bold">
                                        <th className="px-3 py-2 w-1/4">Campo</th>
                                        <th className="px-3 py-2 w-[36%]">Valor Anterior (Antes)</th>
                                        <th className="px-2 py-2 w-6 text-center"></th>
                                        <th className="px-3 py-2 w-[36%]">Novo Valor (Depois)</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {diffItems.map((diff) => (
                                        <tr key={diff.fieldKey} className="hover:bg-slate-50/60">
                                          <td className="px-3 py-2 font-semibold text-slate-800 align-top">
                                            {diff.fieldLabel}
                                          </td>
                                          <td className="px-3 py-2 font-mono text-rose-700 bg-rose-50/30 break-all align-top">
                                            {diff.beforeValue}
                                          </td>
                                          <td className="px-2 py-2 text-center text-slate-400 align-top">
                                            <ArrowRight className="w-3 h-3 mx-auto mt-0.5" />
                                          </td>
                                          <td className="px-3 py-2 font-mono text-emerald-800 bg-emerald-50/30 break-all align-top">
                                            {diff.afterValue}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="p-3 bg-white border border-slate-200 rounded-xl text-[11px] text-slate-500">
                                  Nenhum campo estruturado com diferença Antes/Depois disponível para este evento.
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Rodapé de Paginação */}
        {!loading && logs.length > 0 && (
          <div className="print:hidden flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums">
                Exibindo {Math.min(logs.length, (currentPage - 1) * pageSize + 1)}–
                {Math.min(logs.length, currentPage * pageSize)} de {logs.length} registro(s)
              </span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs cursor-pointer"
              >
                <option value={20}>20 por página</option>
                <option value={50}>50 por página</option>
                <option value={100}>100 por página</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono tabular-nums font-semibold">
                Página {currentPage} de {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Limpeza de Logs Antigos - Exclusivo DEV */}
      {showPruneModal && isDeveloper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Limpar Logs de Auditoria Antigos (DEV)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exclusivo do perfil Programador. Remove registros anteriores ao período selecionado e registra um evento próprio de limpeza na auditoria.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Remover registros com mais de:
              </label>
              <select
                value={pruneDays}
                onChange={(e) => setPruneDays(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500 cursor-pointer"
              >
                <option value={365}>365 dias (mais de 1 ano)</option>
                <option value={180}>180 dias (mais de 6 meses)</option>
                <option value={90}>90 dias (mais de 3 meses)</option>
                <option value={30}>30 dias (mais de 1 mês)</option>
                <option value={7}>7 dias (mais de 1 semana)</option>
                <option value={0}>Todos os registros anteriores a agora</option>
              </select>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
              Esta ação é irreversível no banco de dados. Um novo registro de auditoria documentando esta limpeza será mantido para rastreabilidade.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isPruning}
                onClick={() => setShowPruneModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isPruning}
                onClick={handleConfirmPrune}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                {isPruning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Limpando...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirmar Limpeza</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

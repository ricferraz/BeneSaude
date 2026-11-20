import React, { useState, useMemo } from 'react';
import {
  Client,
  Invoice,
  MedicalGuide,
  Partner,
  Plan,
  CompanySettings,
  User,
  Dependent,
} from '../types';
import {
  formatCurrency,
  formatCPF,
  formatPhone,
  formatDateBR,
  formatDateTimeBR,
  normalizeDateToIso,
  calculateDependentAgeStatus,
  formatRelationshipBR,
  getCurrentDateTimeBR,
  getCurrentDateIsoBR,
  isInvoiceOverdue,
  isInvoicePendingOnTime,
  getEffectiveInvoiceStatus,
  getEffectiveClientStatus,
  canViewAuditLogs,
} from '../utils/formatters';
import { AuditLogsView } from './AuditLogsView';
import {
  Users,
  Stethoscope,
  DollarSign,
  AlertCircle,
  Building2,
  Layers,
  Download,
  Printer,
  Search,
  Calendar,
  Filter,
  RefreshCw,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Send,
  CheckCircle2,
  Clock,
  Ban,
  FileSpreadsheet,
  UserCheck,
  Sparkles,
  ShieldCheck,
  UserPlus,
  History,
} from 'lucide-react';

export type ReportModelType =
  | 'clients'
  | 'guides'
  | 'billing'
  | 'overdue'
  | 'partners'
  | 'plans'
  | 'dependents_age_limit'
  | 'audit_logs';

interface ReportsViewProps {
  clients: Client[];
  invoices: Invoice[];
  guides: MedicalGuide[];
  partners: Partner[];
  plans: Plan[];
  settings: CompanySettings;
  currentUser: User;
  users?: User[];
  onPromoteDependent?: (dependent: Dependent, titularClient: Client) => void;
  initialModel?: ReportModelType;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  clients,
  invoices,
  guides,
  partners,
  plans,
  settings,
  currentUser,
  users,
  onPromoteDependent,
  initialModel,
}) => {
  const canAuditLogs = canViewAuditLogs(currentUser);

  // Modelo de relatório ativo
  const [activeModel, setActiveModel] = useState<ReportModelType>(
    initialModel === 'audit_logs' && !canAuditLogs ? 'clients' : initialModel || 'clients'
  );

  // Filtros Globais
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [clientTypeFilter, setClientTypeFilter] = useState<'all' | 'conveniado' | 'particular'>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [partnerFilter, setPartnerFilter] = useState<string>('all');
  const [operatorFilter, setOperatorFilter] = useState<string>('all');

  // Paginação e Ordenação
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [sortField, setSortField] = useState<string>('default');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Helper para mapa rápido de planos
  const plansMap = useMemo(() => {
    const map = new Map<string, Plan>();
    plans.forEach((p) => map.set(p.id, p));
    return map;
  }, [plans]);

  // Helper para mapa rápido de clientes
  const clientsMap = useMemo(() => {
    const map = new Map<string, Client>();
    clients.forEach((c) => map.set(c.id, c));
    return map;
  }, [clients]);

  // Lista unificada de operadores / funcionários para filtragem gerencial
  const availableOperators = useMemo(() => {
    const map = new Map<string, string>();
    if (users) {
      users.forEach((u) => {
        if (u.name) map.set(u.id, u.name);
      });
    }
    invoices.forEach((inv) => {
      if (inv.receivedByUserName) {
        map.set(inv.receivedByUserId || inv.receivedByUserName, inv.receivedByUserName);
      }
    });
    guides.forEach((g) => {
      if (g.receivedByUserName) {
        map.set(g.receivedByUserId || g.receivedByUserName, g.receivedByUserName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [users, invoices, guides]);

  // Presets de Data
  const applyDatePreset = (preset: 'today' | '7days' | 'currentMonth' | 'lastMonth' | 'currentYear' | 'all') => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');

    if (preset === 'today') {
      const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === '7days') {
      const past = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      setStartDate(`${past.getFullYear()}-${pad(past.getMonth() + 1)}-${pad(past.getDate())}`);
      setEndDate(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
    } else if (preset === 'currentMonth') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setStartDate(`${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(first.getDate())}`);
      setEndDate(`${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`);
    } else if (preset === 'lastMonth') {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      setStartDate(`${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(first.getDate())}`);
      setEndDate(`${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`);
    } else if (preset === 'currentYear') {
      setStartDate(`${now.getFullYear()}-01-01`);
      setEndDate(`${now.getFullYear()}-12-31`);
    } else if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    }
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setSearchTerm('');
    setStartDate('');
    setEndDate('');
    setClientTypeFilter('all');
    setPlanFilter('all');
    setStatusFilter('all');
    setPartnerFilter('all');
    setOperatorFilter('all');
    setCurrentPage(1);
  };

  // ---------------------------------------------------------------------------
  // PROCESSAMENTO DE DADOS: 1. Clientes & Vidas
  // ---------------------------------------------------------------------------
  const clientsData = useMemo(() => {
    let list = [...clients];

    // Busca textual
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(term) ||
          c.cpf.includes(term) ||
          (c.clientCode || '').toLowerCase().includes(term) ||
          c.email?.toLowerCase().includes(term) ||
          c.phone.includes(term) ||
          c.dependents?.some((d) => d.name.toLowerCase().includes(term) || d.cpf.includes(term))
      );
    }

    // Tipo de Cliente
    if (clientTypeFilter !== 'all') {
      list = list.filter((c) => (c.clientType || 'conveniado') === clientTypeFilter);
    }

    // Plano
    if (planFilter !== 'all') {
      list = list.filter((c) => c.planId === planFilter);
    }

    // Status (baseado no status efetivo sincronizado)
    if (statusFilter !== 'all') {
      list = list.filter((c) => getEffectiveClientStatus(c, invoices) === statusFilter);
    }

    // Data de Cadastro
    if (startDate) {
      list = list.filter((c) => {
        const iso = normalizeDateToIso(c.membershipDate || c.createdAt);
        return iso ? iso >= startDate : false;
      });
    }
    if (endDate) {
      list = list.filter((c) => {
        const iso = normalizeDateToIso(c.membershipDate || c.createdAt);
        return iso ? iso <= endDate : false;
      });
    }

    return list;
  }, [clients, invoices, searchTerm, clientTypeFilter, planFilter, statusFilter, startDate, endDate]);

  const clientsKPIs = useMemo(() => {
    const totalTitulares = clientsData.length;
    const totalDependentes = clientsData.reduce((acc, c) => acc + (c.dependents?.length || 0), 0);
    const totalVidas = totalTitulares + totalDependentes;
    const conveniados = clientsData.filter((c) => (c.clientType || 'conveniado') === 'conveniado').length;
    const particulares = clientsData.filter((c) => c.clientType === 'particular').length;
    const ativos = clientsData.filter((c) => getEffectiveClientStatus(c, invoices) === 'active').length;

    return { totalTitulares, totalDependentes, totalVidas, conveniados, particulares, ativos };
  }, [clientsData, invoices]);

  // ---------------------------------------------------------------------------
  // PROCESSAMENTO DE DADOS: 2. Guias Médicas (SEM ECONOMIA GERADA)
  // ---------------------------------------------------------------------------
  const guidesData = useMemo(() => {
    let list = [...guides];

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (g) =>
          g.guideNumber.toLowerCase().includes(term) ||
          g.patientName.toLowerCase().includes(term) ||
          g.partnerName.toLowerCase().includes(term) ||
          g.specialtyName.toLowerCase().includes(term) ||
          g.patientCpf.includes(term)
      );
    }

    if (partnerFilter !== 'all') {
      list = list.filter((g) => g.partnerId === partnerFilter);
    }

    if (statusFilter !== 'all') {
      list = list.filter((g) => g.paymentStatus === statusFilter);
    }

    if (operatorFilter !== 'all') {
      list = list.filter(
        (g) => g.receivedByUserId === operatorFilter || g.receivedByUserName === operatorFilter
      );
    }

    if (startDate) {
      list = list.filter((g) => {
        const iso = normalizeDateToIso(g.issuedAt);
        return iso ? iso >= startDate : false;
      });
    }
    if (endDate) {
      list = list.filter((g) => {
        const iso = normalizeDateToIso(g.issuedAt);
        return iso ? iso <= endDate : false;
      });
    }

    return list;
  }, [guides, searchTerm, partnerFilter, statusFilter, operatorFilter, startDate, endDate]);

  const guidesKPIs = useMemo(() => {
    const totalGuias = guidesData.length;
    const totalCobrado = guidesData.reduce((acc, g) => acc + (g.chargedAmount || 0), 0);
    const pagas = guidesData.filter((g) => g.paymentStatus === 'paid').length;
    const pendentes = guidesData.filter((g) => g.paymentStatus !== 'paid').length;
    const autorizacoesEspeciais = guidesData.filter((g) => Boolean(g.authorizedByUserName)).length;

    return { totalGuias, totalCobrado, pagas, pendentes, autorizacoesEspeciais };
  }, [guidesData]);

  // ---------------------------------------------------------------------------
  // PROCESSAMENTO DE DADOS: 3. Recebimentos & Faturamento
  // ---------------------------------------------------------------------------
  const billingData = useMemo(() => {
    let list = [...invoices];

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (inv) =>
          inv.clientName.toLowerCase().includes(term) ||
          (inv.boletoCode || '').toLowerCase().includes(term) ||
          inv.clientCpf.includes(term) ||
          inv.referenceMonth.toLowerCase().includes(term)
      );
    }

    if (statusFilter !== 'all') {
      list = list.filter((inv) => getEffectiveInvoiceStatus(inv) === statusFilter);
    }

    if (operatorFilter !== 'all') {
      list = list.filter(
        (inv) => inv.receivedByUserId === operatorFilter || inv.receivedByUserName === operatorFilter
      );
    }

    if (startDate) {
      list = list.filter((inv) => {
        const dateToCompare = inv.status === 'paid' && inv.paidAt ? inv.paidAt : inv.dueDate;
        const iso = normalizeDateToIso(dateToCompare);
        return iso ? iso >= startDate : false;
      });
    }
    if (endDate) {
      list = list.filter((inv) => {
        const dateToCompare = inv.status === 'paid' && inv.paidAt ? inv.paidAt : inv.dueDate;
        const iso = normalizeDateToIso(dateToCompare);
        return iso ? iso <= endDate : false;
      });
    }

    return list;
  }, [invoices, searchTerm, statusFilter, operatorFilter, startDate, endDate]);

  const billingKPIs = useMemo(() => {
    const todayStr = getCurrentDateIsoBR();
    const totalFaturas = billingData.length;
    const totalFaturado = billingData.reduce((acc, inv) => acc + (inv.totalAmount || 0), 0);
    const pagas = billingData.filter((inv) => inv.status === 'paid');
    const totalRecebido = pagas.reduce((acc, inv) => acc + (inv.totalAmount || 0), 0);
    const pendentes = billingData.filter((inv) => isInvoicePendingOnTime(inv, todayStr));
    const totalPendente = pendentes.reduce((acc, inv) => acc + (inv.totalAmount || 0), 0);
    const emAtraso = billingData.filter((inv) => isInvoiceOverdue(inv, todayStr));
    const totalAtraso = emAtraso.reduce((acc, inv) => acc + (inv.totalAmount || 0), 0);

    const pixCount = pagas.filter((inv) => inv.paymentMethod === 'pix').length;
    const dinheiroCount = pagas.filter((inv) => inv.paymentMethod === 'cash').length;
    const cartaoCount = pagas.filter((inv) => inv.paymentMethod === 'credit_card').length;
    const boletoCount = pagas.filter((inv) => inv.paymentMethod === 'boleto').length;

    return {
      totalFaturas,
      totalFaturado,
      totalRecebido,
      totalPendente,
      totalAtraso,
      pixCount,
      dinheiroCount,
      cartaoCount,
      boletoCount,
    };
  }, [billingData]);

  // ---------------------------------------------------------------------------
  // PROCESSAMENTO DE DADOS: 4. Inadimplência & Cobrança
  // ---------------------------------------------------------------------------
  const overdueData = useMemo(() => {
    const todayStr = getCurrentDateIsoBR();
    // Identifica todas as faturas não pagas com vencimento anterior ao dia atual (Horário de Brasília)
    const unpaidInvoices = invoices.filter((inv) => {
      const clientObj = clientsMap.get(inv.clientId);
      if (clientObj && (clientObj.status === 'cancelled' || clientObj.clientType === 'particular')) {
        return false;
      }
      return isInvoiceOverdue(inv, todayStr);
    });

    // Agrupa por cliente
    const map = new Map<string, { client: Client; invoices: Invoice[]; totalDue: number; maxDaysOverdue: number }>();

    const todayUtc = new Date(`${todayStr}T00:00:00Z`);

    unpaidInvoices.forEach((inv) => {
      const client = clientsMap.get(inv.clientId) || {
        id: inv.clientId,
        name: inv.clientName,
        cpf: inv.clientCpf,
        phone: inv.clientPhone,
        clientCode: inv.clientId,
        status: 'overdue',
        planId: '',
        clientType: 'conveniado',
        birthDate: '',
        address: { street: '', number: '', neighborhood: '', city: '', state: '', cep: '' },
        dueDay: 10,
        cardNumber: '',
        createdAt: '',
      } as Client;

      const dueIso = normalizeDateToIso(inv.dueDate);
      const dueDateUtc = dueIso ? new Date(`${dueIso}T00:00:00Z`) : todayUtc;
      const diffDays = Math.max(0, Math.floor((todayUtc.getTime() - dueDateUtc.getTime()) / (1000 * 3600 * 24)));

      if (!map.has(inv.clientId)) {
        map.set(inv.clientId, {
          client,
          invoices: [inv],
          totalDue: inv.totalAmount,
          maxDaysOverdue: diffDays,
        });
      } else {
        const item = map.get(inv.clientId)!;
        item.invoices.push(inv);
        item.totalDue += inv.totalAmount;
        if (diffDays > item.maxDaysOverdue) item.maxDaysOverdue = diffDays;
      }
    });

    let list = Array.from(map.values());

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (item) =>
          item.client.name.toLowerCase().includes(term) ||
          item.client.cpf.includes(term) ||
          item.client.phone.includes(term) ||
          (item.client.clientCode || '').toLowerCase().includes(term)
      );
    }

    if (planFilter !== 'all') {
      list = list.filter((item) => item.client.planId === planFilter);
    }

    if (clientTypeFilter !== 'all') {
      list = list.filter((item) => (item.client.clientType || 'conveniado') === clientTypeFilter);
    }

    return list.sort((a, b) => b.totalDue - a.totalDue);
  }, [invoices, clientsMap, searchTerm, planFilter, clientTypeFilter]);

  const overdueKPIs = useMemo(() => {
    const totalClientes = overdueData.length;
    const totalFaturas = overdueData.reduce((acc, item) => acc + item.invoices.length, 0);
    const montanteTotal = overdueData.reduce((acc, item) => acc + item.totalDue, 0);
    const mediaDias =
      totalClientes > 0
        ? Math.round(overdueData.reduce((acc, item) => acc + item.maxDaysOverdue, 0) / totalClientes)
        : 0;

    return { totalClientes, totalFaturas, montanteTotal, mediaDias };
  }, [overdueData]);

  // ---------------------------------------------------------------------------
  // PROCESSAMENTO DE DADOS: 5. Desempenho por Parceiro Credenciado
  // ---------------------------------------------------------------------------
  const partnersData = useMemo(() => {
    return partners
      .map((p) => {
        const partnerGuides = guides.filter((g) => g.partnerId === p.id);
        const totalAtendimentos = partnerGuides.length;
        const totalCobrado = partnerGuides.reduce((acc, g) => acc + (g.chargedAmount || 0), 0);

        return {
          partner: p,
          totalAtendimentos,
          totalCobrado,
          specialtiesCount: p.specialties?.length || 0,
        };
      })
      .filter((item) => {
        if (!searchTerm.trim()) return true;
        const term = searchTerm.toLowerCase();
        return item.partner.name.toLowerCase().includes(term) || item.partner.city.toLowerCase().includes(term);
      })
      .sort((a, b) => b.totalAtendimentos - a.totalAtendimentos);
  }, [partners, guides, searchTerm]);

  // ---------------------------------------------------------------------------
  // PROCESSAMENTO DE DADOS: 6. Desempenho por Plano de Saúde
  // ---------------------------------------------------------------------------
  const plansData = useMemo(() => {
    return plans.map((pl) => {
      const planClients = clients.filter((c) => c.planId === pl.id);
      const titulares = planClients.length;
      const dependentes = planClients.reduce((acc, c) => acc + (c.dependents?.length || 0), 0);
      const totalVidas = titulares + dependentes;
      const faturamentoRecorrenteMensal = planClients.reduce((acc, c) => {
        return acc + pl.basePrice;
      }, 0);

      return {
        plan: pl,
        titulares,
        dependentes,
        totalVidas,
        mrr: faturamentoRecorrenteMensal,
      };
    });
  }, [plans, clients]);

  // ---------------------------------------------------------------------------
  // PROCESSAMENTO DE DADOS: 7. Dependentes & Limite de Idade (21 Anos)
  // ---------------------------------------------------------------------------
  const dependentsAgeData = useMemo(() => {
    const list: Array<{
      dep: Dependent;
      titular: Client;
      depId: string;
      depName: string;
      depCpf: string;
      relationship: string;
      birthDate: string;
      isPcd: boolean;
      titularName: string;
      titularCpf: string;
      titularPhone: string;
      titularCode: string;
      age: number | null;
      birthDateFormatted: string;
      limitDate: string;
      daysRemaining: number;
      hasAgeLimit: boolean;
      status: 'unrestricted_exempt' | 'pcd_unlimited' | 'expired' | 'warning_90' | 'active';
      statusLabel: string;
      badgeClass: string;
    }> = [];

    clients.forEach((c) => {
      if (c.status === 'cancelled') return;
      (c.dependents || []).forEach((d) => {
        const ageStatus = calculateDependentAgeStatus(d.birthDate, d.isPcd, d.relationship);
        list.push({
          dep: d,
          titular: c,
          depId: d.id,
          depName: d.name,
          depCpf: d.cpf || 'Não informado',
          relationship: formatRelationshipBR(d.relationship),
          birthDate: d.birthDate,
          isPcd: Boolean(d.isPcd),
          titularName: c.name,
          titularCpf: c.cpf,
          titularPhone: c.phone,
          titularCode: c.clientCode || '',
          age: ageStatus.age,
          birthDateFormatted: ageStatus.birthDateFormatted,
          limitDate: ageStatus.limitDate,
          daysRemaining: ageStatus.daysRemaining,
          hasAgeLimit: ageStatus.hasAgeLimit,
          status: ageStatus.status,
          statusLabel: ageStatus.label,
          badgeClass: ageStatus.badgeClass,
        });
      });
    });

    let filtered = list;

    // Busca textual
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.depName.toLowerCase().includes(term) ||
          item.depCpf.includes(term) ||
          item.titularName.toLowerCase().includes(term) ||
          item.titularPhone.includes(term) ||
          item.titularCode.toLowerCase().includes(term)
      );
    }

    // Filtro por Status
    if (statusFilter !== 'all') {
      filtered = filtered.filter((item) => item.status === statusFilter);
    }

    // Ordenação (padrão: dias restantes ascendente = menores dias / mais urgentes primeiro)
    return filtered.sort((a, b) => {
      if (sortField === 'name') {
        return sortDirection === 'asc'
          ? a.depName.localeCompare(b.depName)
          : b.depName.localeCompare(a.depName);
      }
      if (sortField === 'age') {
        const ageA = a.age ?? 0;
        const ageB = b.age ?? 0;
        return sortDirection === 'asc' ? ageA - ageB : ageB - ageA;
      }
      return sortDirection === 'asc'
        ? a.daysRemaining - b.daysRemaining
        : b.daysRemaining - a.daysRemaining;
    });
  }, [clients, searchTerm, statusFilter, sortField, sortDirection]);

  const dependentsAgeKPIs = useMemo(() => {
    const total = dependentsAgeData.length;
    const expirados = dependentsAgeData.filter((d) => d.status === 'expired').length;
    const alerta90 = dependentsAgeData.filter((d) => d.status === 'warning_90').length;
    const irrestritos = dependentsAgeData.filter((d) => d.status === 'unrestricted_exempt').length;
    const pcd = dependentsAgeData.filter((d) => d.status === 'pcd_unlimited').length;
    const regulares = dependentsAgeData.filter((d) => d.status === 'active').length;

    return { total, expirados, alerta90, irrestritos, pcd, semLimite: irrestritos + pcd, regulares };
  }, [dependentsAgeData]);

  // ---------------------------------------------------------------------------
  // EXPORTAÇÃO CSV
  // ---------------------------------------------------------------------------
  const handleExportCSV = () => {
    let rows: string[][] = [];
    let filename = `relatorio_${activeModel}_${new Date().toISOString().slice(0, 10)}.csv`;

    const escapeCsv = (str: any) => {
      const val = str === null || str === undefined ? '' : String(str);
      if (val.includes(';') || val.includes('"') || val.includes('\n')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };

    if (activeModel === 'clients') {
      rows.push(['Codigo', 'Nome', 'Tipo', 'CPF', 'Plano', 'Dependentes', 'Vencimento', 'Status', 'Data Adesao', 'Telefone', 'Cidade']);
      clientsData.forEach((c) => {
        const plan = plansMap.get(c.planId);
        rows.push([
          escapeCsv(c.clientCode),
          escapeCsv(c.name),
          escapeCsv(c.clientType === 'particular' ? 'Particular' : 'Conveniado'),
          escapeCsv(formatCPF(c.cpf)),
          escapeCsv(plan?.name || 'Padrao'),
          escapeCsv(c.dependents?.length || 0),
          escapeCsv(`Dia ${c.dueDay}`),
          escapeCsv(getEffectiveClientStatus(c, invoices)),
          escapeCsv(formatDateBR(c.membershipDate || c.createdAt)),
          escapeCsv(formatPhone(c.phone)),
          escapeCsv(c.address.city || ''),
        ]);
      });
    } else if (activeModel === 'guides') {
      rows.push(['Numero Guia', 'Data Emissao', 'Paciente', 'Papel', 'CPF Paciente', 'Parceiro / Clinica', 'Especialidade', 'Valor Cobrado', 'Status Pagamento', 'Data e Hora da Baixa', 'Operador Responsavel Baixa', 'Autorizacao Especial']);
      guidesData.forEach((g) => {
        rows.push([
          escapeCsv(g.guideNumber),
          escapeCsv(formatDateBR(g.issuedAt)),
          escapeCsv(g.patientName),
          escapeCsv(g.patientRole),
          escapeCsv(formatCPF(g.patientCpf)),
          escapeCsv(g.partnerName),
          escapeCsv(g.specialtyName),
          escapeCsv(g.chargedAmount.toFixed(2).replace('.', ',')),
          escapeCsv(g.paymentStatus === 'paid' ? 'Pago' : 'Pendente'),
          escapeCsv(g.paidAt ? formatDateTimeBR(g.paidAt) : '-'),
          escapeCsv(g.receivedByUserName || '-'),
          escapeCsv(g.authorizedByUserName || '-'),
        ]);
      });
    } else if (activeModel === 'billing') {
      rows.push(['Identificador', 'Cliente', 'CPF', 'Mes Referencia', 'Vencimento', 'Valor Base', 'Valor Dependentes', 'Total', 'Status', 'Forma Pagamento', 'Data e Hora da Baixa', 'Operador Responsavel Baixa']);
      billingData.forEach((inv) => {
        rows.push([
          escapeCsv(inv.boletoCode),
          escapeCsv(inv.clientName),
          escapeCsv(formatCPF(inv.clientCpf)),
          escapeCsv(inv.referenceMonth),
          escapeCsv(formatDateBR(inv.dueDate)),
          escapeCsv(inv.baseAmount.toFixed(2).replace('.', ',')),
          escapeCsv((inv.dependentsAmount || 0).toFixed(2).replace('.', ',')),
          escapeCsv(inv.totalAmount.toFixed(2).replace('.', ',')),
          escapeCsv(getEffectiveInvoiceStatus(inv)),
          escapeCsv(inv.paymentMethod || '-'),
          escapeCsv(inv.paidAt ? formatDateTimeBR(inv.paidAt) : '-'),
          escapeCsv(inv.receivedByUserName || '-'),
        ]);
      });
    } else if (activeModel === 'overdue') {
      rows.push(['Codigo Cliente', 'Nome Cliente', 'CPF', 'Telefone', 'Plano', 'Faturas Atrasadas', 'Maior Atraso (Dias)', 'Total Devedor']);
      overdueData.forEach((item) => {
        const plan = plansMap.get(item.client.planId);
        rows.push([
          escapeCsv(item.client.clientCode),
          escapeCsv(item.client.name),
          escapeCsv(formatCPF(item.client.cpf)),
          escapeCsv(formatPhone(item.client.phone)),
          escapeCsv(plan?.name || '-'),
          escapeCsv(item.invoices.length),
          escapeCsv(item.maxDaysOverdue),
          escapeCsv(item.totalDue.toFixed(2).replace('.', ',')),
        ]);
      });
    } else if (activeModel === 'partners') {
      rows.push(['Nome do Parceiro', 'Categoria', 'Cidade', 'Desconto Padrao', 'Total Atendimentos', 'Total Faturamento']);
      partnersData.forEach((item) => {
        rows.push([
          escapeCsv(item.partner.name),
          escapeCsv(item.partner.category),
          escapeCsv(item.partner.city),
          escapeCsv(`${item.partner.discountPercentage}%`),
          escapeCsv(item.totalAtendimentos),
          escapeCsv(item.totalCobrado.toFixed(2).replace('.', ',')),
        ]);
      });
    } else if (activeModel === 'plans') {
      rows.push(['Nome do Plano', 'Valor Base', 'Valor Dependente', 'Titulares', 'Dependentes', 'Total Vidas', 'Receita Mensal Recorrente (MRR)']);
      plansData.forEach((item) => {
        rows.push([
          escapeCsv(item.plan.name),
          escapeCsv(item.plan.basePrice.toFixed(2).replace('.', ',')),
          escapeCsv(item.plan.pricePerDependent.toFixed(2).replace('.', ',')),
          escapeCsv(item.titulares),
          escapeCsv(item.dependentes),
          escapeCsv(item.totalVidas),
          escapeCsv(item.mrr.toFixed(2).replace('.', ',')),
        ]);
      });
    } else if (activeModel === 'dependents_age_limit') {
      rows.push([
        'Nome Dependente',
        'CPF Dependente',
        'Data Nascimento',
        'Idade Atual',
        'Condicao PCD',
        'Parentesco',
        'Titular Responsavel',
        'CPF Titular',
        'Telefone Titular (WhatsApp)',
        'Codigo Titular',
        'Data Limite (21 Anos)',
        'Dias Restantes',
        'Situacao Cadastral',
      ]);
      dependentsAgeData.forEach((item) => {
        rows.push([
          escapeCsv(item.depName),
          escapeCsv(formatCPF(item.depCpf)),
          escapeCsv(item.birthDateFormatted),
          escapeCsv(item.age !== null ? `${item.age} anos` : '-'),
          escapeCsv(
            item.status === 'unrestricted_exempt'
              ? item.isPcd
                ? 'Sim (PCD - Cadastral / Isenção Irrestrita)'
                : 'Não (Isenção Irrestrita)'
              : item.isPcd
              ? 'Sim (PCD - Isenção Vitalícia)'
              : 'Não (Filho(a) - Limite 21 Anos)'
          ),
          escapeCsv(item.relationship),
          escapeCsv(item.titularName),
          escapeCsv(formatCPF(item.titularCpf)),
          escapeCsv(formatPhone(item.titularPhone)),
          escapeCsv(item.titularCode),
          escapeCsv(item.limitDate),
          escapeCsv(!item.hasAgeLimit ? 'Sem Limite' : item.daysRemaining),
          escapeCsv(item.statusLabel),
        ]);
      });
    }

    const csvContent = '\uFEFF' + rows.map((r) => r.join(';')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* SELETOR DE MODELOS DE RELATÓRIO EM DOIS BLOCOS - OCULTO NA IMPRESSÃO */}
      <div className="print:hidden p-3 bg-slate-100 rounded-2xl border border-slate-200 space-y-2.5">
        {/* Bloco 1: Operacional & Financeiro */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500 px-1.5 lg:w-44 shrink-0 whitespace-nowrap">
            Operacional & Financeiro
          </span>
          <div className="flex flex-wrap items-center gap-1.5 flex-1">
            {[
              { id: 'clients', label: 'Clientes & Vidas', icon: Users, badge: clientsData.length },
              { id: 'guides', label: 'Guias Médicas', icon: Stethoscope, badge: guidesData.length },
              { id: 'billing', label: 'Recebimentos & Faturamento', icon: DollarSign },
              { id: 'overdue', label: 'Inadimplência & Cobrança', icon: AlertCircle, badge: overdueData.length },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeModel === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveModel(tab.id as ReportModelType);
                    setCurrentPage(1);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white text-sky-700 shadow-2xs font-bold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-sky-600' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${isActive ? 'bg-sky-100 text-sky-800' : 'bg-slate-200 text-slate-600'}`}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-200/80" />

        {/* Bloco 2: Gestão, Rede & Auditoria */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500 px-1.5 lg:w-44 shrink-0 whitespace-nowrap">
            Gestão, Rede & Auditoria
          </span>
          <div className="flex flex-wrap items-center gap-1.5 flex-1">
            {[
              {
                id: 'dependents_age_limit',
                label: 'Dependentes',
                icon: UserCheck,
                badge: dependentsAgeKPIs.expirados + dependentsAgeKPIs.alerta90,
              },
              { id: 'partners', label: 'Desempenho Parceiros', icon: Building2 },
              { id: 'plans', label: 'Desempenho Planos', icon: Layers },
              ...(canAuditLogs
                ? [{ id: 'audit_logs', label: 'Log de Auditoria', icon: History }]
                : []),
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeModel === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveModel(tab.id as ReportModelType);
                    setCurrentPage(1);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white text-sky-700 shadow-2xs font-bold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-sky-600' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${isActive ? 'bg-sky-100 text-sky-800' : 'bg-slate-200 text-slate-600'}`}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {activeModel === 'audit_logs' && canAuditLogs ? (
        <AuditLogsView
          currentUser={currentUser}
          users={users || []}
          settings={settings}
          variant="reports"
        />
      ) : (
        <>
          {/* BARRA DE FILTROS & AÇÕES DE EXPORTAÇÃO - OCULTO NA IMPRESSÃO */}
          <div className="print:hidden p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Campo de Busca Livre */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nome, CPF, código, telefone..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Botões de Ação: Exportar CSV & Imprimir PDF */}
          <div className="flex items-center gap-2 self-end lg:self-auto shrink-0">
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer shadow-2xs"
              title="Baixar dados em planilha compatível com Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Exportar Planilha (CSV)</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors cursor-pointer shadow-2xs"
              title="Visualizar para impressão ou salvar em PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir / Gerar PDF</span>
            </button>
          </div>
        </div>

        {/* Linha Secundária: Filtros por Período e Seletores */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5 text-xs">
          {/* Seletor de Período */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[11px] text-slate-500 font-medium">De:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className="bg-transparent text-xs text-slate-800 font-mono focus:outline-none"
            />
            <span className="text-[11px] text-slate-500 font-medium">Até:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className="bg-transparent text-xs text-slate-800 font-mono focus:outline-none"
            />
          </div>

          {/* Atalhos de Datas Rápidas */}
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => applyDatePreset('today')}
              className="px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('7days')}
              className="px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('currentMonth')}
              className="px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Mês Atual
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('lastMonth')}
              className="px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Mês Anterior
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('currentYear')}
              className="px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Ano Atual
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('all')}
              className="px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Todos
            </button>
          </div>

          {/* Filtro por Tipo de Cliente (Geral / Conveniado / Particular) */}
          {(activeModel === 'clients' || activeModel === 'overdue') && (
            <select
              value={clientTypeFilter}
              onChange={(e) => {
                setClientTypeFilter(e.target.value as any);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Tipo: Todos os Clientes</option>
              <option value="conveniado">Apenas Conveniados</option>
              <option value="particular">Apenas Particulares</option>
            </select>
          )}

          {/* Filtro por Plano */}
          {(activeModel === 'clients' || activeModel === 'overdue') && (
            <select
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Plano: Todos os Planos</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          {/* Filtro por Parceiro (em Guias) */}
          {activeModel === 'guides' && (
            <select
              value={partnerFilter}
              onChange={(e) => {
                setPartnerFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Parceiro: Todos os Credenciados</option>
              {partners.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.name}
                </option>
              ))}
            </select>
          )}

          {/* Filtro por Status */}
          {activeModel === 'clients' && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Status: Todos</option>
              <option value="active">Ativos</option>
              <option value="overdue">Em Atraso</option>
              <option value="blocked">Bloqueados</option>
              <option value="cancelled">Cancelados</option>
            </select>
          )}

          {activeModel === 'guides' && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Pagamento: Todos</option>
              <option value="paid">Pagas</option>
              <option value="pending">Pendentes</option>
            </select>
          )}

          {activeModel === 'billing' && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Status: Todos</option>
              <option value="paid">Recebidos / Pagos</option>
              <option value="pending">Pendentes</option>
              <option value="overdue">Em Atraso</option>
            </select>
          )}

          {/* Filtro por Situação de Limite de Idade de Dependentes */}
          {activeModel === 'dependents_age_limit' && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Situação: Todos os Dependentes</option>
              <option value="expired">Filhos que Atingiram 21 Anos (Expirados)</option>
              <option value="warning_90">Filhos em Alerta (&lt; 90 dias)</option>
              <option value="active">Filhos Regulares (&lt; 21 anos)</option>
              <option value="unrestricted_exempt">Isenção Irrestrita (Outros Parentescos)</option>
              <option value="pcd_unlimited">Filhos PCD (Sem Limite de Idade)</option>
            </select>
          )}

          {/* Ordenação para Dependentes */}
          {activeModel === 'dependents_age_limit' && (
            <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-xl border border-slate-200">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={sortField}
                onChange={(e) => setSortField(e.target.value)}
                className="bg-transparent text-xs text-slate-700 cursor-pointer focus:outline-none font-medium"
              >
                <option value="default">Dias Restantes (Mais urgentes primeiro)</option>
                <option value="name">Nome do Dependente</option>
                <option value="age">Idade</option>
              </select>
            </div>
          )}

          {/* Filtro por Funcionário / Operador Responsável pela Baixa */}
          {(activeModel === 'billing' || activeModel === 'guides') && (
            <select
              value={operatorFilter}
              onChange={(e) => {
                setOperatorFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer focus:outline-none"
            >
              <option value="all">Operador: Todos os Funcionários</option>
              {availableOperators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.name}
                </option>
              ))}
            </select>
          )}

          {(searchTerm || startDate || endDate || clientTypeFilter !== 'all' || planFilter !== 'all' || statusFilter !== 'all' || partnerFilter !== 'all' || operatorFilter !== 'all') && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer ml-auto"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Limpar Filtros</span>
            </button>
          )}
        </div>
      </div>

      {/* CABEÇALHO OFICIAL DO RELATÓRIO TIMBRADO (EXIBIDO NA IMPRESSÃO OU NO TOPO) */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {settings.logoUrl && (
              <img src={settings.logoUrl} alt={settings.systemName} className="h-10 max-w-[120px] object-contain" />
            )}
            <div>
              <h1 className="text-base font-bold text-slate-900 uppercase tracking-tight">{settings.companyName || settings.systemName}</h1>
              <p className="text-[10px] text-slate-600">
                CNPJ: {settings.cnpj} · Telefone: {settings.phone || settings.whatsapp}
              </p>
              <p className="text-[9px] text-slate-500">
                {settings.address?.street}, {settings.address?.number} - {settings.address?.neighborhood}, {settings.address?.city}/{settings.address?.state}
              </p>
            </div>
          </div>
          <div className="text-right text-[10px] text-slate-600">
            <span className="font-bold block uppercase text-slate-900">
              {activeModel === 'clients' && 'Relatório de Clientes & Vidas'}
              {activeModel === 'guides' && 'Relatório de Emissão de Guias Médicas'}
              {activeModel === 'billing' && 'Relatório Financeiro de Recebimentos & Faturamento'}
              {activeModel === 'overdue' && 'Relatório de Inadimplência & Cobrança'}
              {activeModel === 'partners' && 'Relatório de Desempenho por Parceiro Credenciado'}
              {activeModel === 'plans' && 'Relatório de Desempenho por Plano de Saúde'}
              {activeModel === 'dependents_age_limit' && 'Relatório de Dependentes x Limite de Idade (21 Anos)'}
            </span>
            <span>Emitido em: {getCurrentDateTimeBR()}</span>
            <span className="block font-medium">Operador: {currentUser.name}</span>
          </div>
        </div>
      </div>

      {/* CARDS DE INDICADORES (KPIS) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {activeModel === 'clients' && (
          <>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Total de Vidas</span>
              <span className="text-xl font-bold text-slate-900 tabular-nums">{clientsKPIs.totalVidas}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                {clientsKPIs.totalTitulares} titulares · {clientsKPIs.totalDependentes} dependentes
              </span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Clientes Ativos</span>
              <span className="text-xl font-bold text-emerald-700 tabular-nums">{clientsKPIs.ativos}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                {clientsKPIs.totalTitulares > 0 ? Math.round((clientsKPIs.ativos / clientsKPIs.totalTitulares) * 100) : 0}% da carteira
              </span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Conveniados</span>
              <span className="text-xl font-bold text-sky-700 tabular-nums">{clientsKPIs.conveniados}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Com desconto em rede credenciada</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Particulares</span>
              <span className="text-xl font-bold text-slate-800 tabular-nums">{clientsKPIs.particulares}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Atendimentos diretos avulsos</span>
            </div>
          </>
        )}

        {activeModel === 'guides' && (
          <>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Guias Emitidas</span>
              <span className="text-xl font-bold text-slate-900 tabular-nums">{guidesKPIs.totalGuias}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Total no período filtrado</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Valor Total Cobrado</span>
              <span className="text-xl font-bold text-sky-700 tabular-nums">{formatCurrency(guidesKPIs.totalCobrado)}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Receita de coparticipações/guias</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Guias Quitadas</span>
              <span className="text-xl font-bold text-emerald-700 tabular-nums">{guidesKPIs.pagas}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                {guidesKPIs.totalGuias > 0 ? Math.round((guidesKPIs.pagas / guidesKPIs.totalGuias) * 100) : 0}% de adimplência
              </span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Liberações Especiais</span>
              <span className="text-xl font-bold text-amber-700 tabular-nums">{guidesKPIs.autorizacoesEspeciais}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Autorizadas com senha de supervisor</span>
            </div>
          </>
        )}

        {activeModel === 'billing' && (
          <>
            {operatorFilter !== 'all' && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 shadow-2xs col-span-full">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-emerald-950 block">
                        Fechamento de Caixa do Operador: {availableOperators.find((o) => o.id === operatorFilter)?.name || operatorFilter}
                      </span>
                      <span className="text-[11px] text-emerald-800">
                        {billingData.filter((i) => i.status === 'paid').length} fatura(s) recebida(s) no período filtrado.
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">Total Baixado pelo Operador</span>
                    <span className="text-xl font-black font-mono text-emerald-900 tabular-nums">
                      {formatCurrency(billingKPIs.totalRecebido)}
                    </span>
                  </div>
                </div>
              </div>
            )}
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Total Faturado</span>
              <span className="text-xl font-bold text-slate-900 tabular-nums">{formatCurrency(billingKPIs.totalFaturado)}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">{billingKPIs.totalFaturas} cobranças no período</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Total Recebido</span>
              <span className="text-xl font-bold text-emerald-700 tabular-nums">{formatCurrency(billingKPIs.totalRecebido)}</span>
              <span className="text-[10px] text-emerald-600 font-medium block mt-0.5">Baixas confirmadas</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Total a Receber</span>
              <span className="text-xl font-bold text-sky-700 tabular-nums">{formatCurrency(billingKPIs.totalPendente)}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Vencendo nos próximos dias</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Total em Atraso</span>
              <span className="text-xl font-bold text-rose-700 tabular-nums">{formatCurrency(billingKPIs.totalAtraso)}</span>
              <span className="text-[10px] text-rose-600 block mt-0.5">Inadimplência vencida</span>
            </div>
          </>
        )}

        {activeModel === 'overdue' && (
          <>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Clientes Inadimplentes</span>
              <span className="text-xl font-bold text-rose-700 tabular-nums">{overdueKPIs.totalClientes}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Com 1 ou mais mensalidades vencidas</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Faturas Vencidas</span>
              <span className="text-xl font-bold text-slate-900 tabular-nums">{overdueKPIs.totalFaturas}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Títulos pendentes de pagamento</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Saldo Devedor Total</span>
              <span className="text-xl font-bold text-rose-700 tabular-nums">{formatCurrency(overdueKPIs.montanteTotal)}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Montante a ser recuperado</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Atraso Médio</span>
              <span className="text-xl font-bold text-amber-700 tabular-nums">{overdueKPIs.mediaDias} dias</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Média ponderada por cliente</span>
            </div>
          </>
        )}

        {activeModel === 'partners' && (
          <>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Rede Credenciada</span>
              <span className="text-xl font-bold text-slate-900 tabular-nums">{partners.length}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Clínicas, médicos e laboratórios</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Parceiros com Demanda</span>
              <span className="text-xl font-bold text-sky-700 tabular-nums">
                {partnersData.filter((p) => p.totalAtendimentos > 0).length}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Acionados pelos conveniados</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Atendimentos Encaminhados</span>
              <span className="text-xl font-bold text-emerald-700 tabular-nums">
                {partnersData.reduce((acc, p) => acc + p.totalAtendimentos, 0)}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Volume total de guias</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Movimentação Total</span>
              <span className="text-xl font-bold text-slate-800 tabular-nums">
                {formatCurrency(partnersData.reduce((acc, p) => acc + p.totalCobrado, 0))}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Faturamento das consultas</span>
            </div>
          </>
        )}

        {activeModel === 'plans' && (
          <>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Planos Cadastrados</span>
              <span className="text-xl font-bold text-slate-900 tabular-nums">{plans.length}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Modalidades ativas</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Total de Vidas Cobertas</span>
              <span className="text-xl font-bold text-sky-700 tabular-nums">
                {plansData.reduce((acc, pl) => acc + pl.totalVidas, 0)}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Titulares e dependentes</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Receita Mensal Recorrente</span>
              <span className="text-xl font-bold text-emerald-700 tabular-nums">
                {formatCurrency(plansData.reduce((acc, pl) => acc + pl.mrr, 0))}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">MRR mensal estimado</span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Ticket Médio por Vida</span>
              <span className="text-xl font-bold text-slate-800 tabular-nums">
                {plansData.reduce((acc, pl) => acc + pl.totalVidas, 0) > 0
                  ? formatCurrency(
                      plansData.reduce((acc, pl) => acc + pl.mrr, 0) /
                        plansData.reduce((acc, pl) => acc + pl.totalVidas, 0)
                    )
                  : 'R$ 0,00'}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Receita média mensal</span>
            </div>
          </>
        )}

        {activeModel === 'dependents_age_limit' && (
          <>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 block">Total de Dependentes</span>
              <span className="text-xl font-bold text-slate-900 tabular-nums">{dependentsAgeKPIs.total}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Vidas vinculadas aos titulares</span>
            </div>
            <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-rose-700 block">Limite Atingido (≥ 21 Anos)</span>
              <span className="text-xl font-bold text-rose-700 tabular-nums">{dependentsAgeKPIs.expirados}</span>
              <span className="text-[10px] text-rose-600 block mt-0.5 font-medium">Requer contratação de plano individual</span>
            </div>
            <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-amber-700 block">Alerta Próximo (&lt; 90 Dias)</span>
              <span className="text-xl font-bold text-amber-700 tabular-nums">{dependentsAgeKPIs.alerta90}</span>
              <span className="text-[10px] text-amber-600 block mt-0.5 font-medium">Prestes a completar 21 anos</span>
            </div>
            <div className="p-4 rounded-xl bg-teal-50/50 border border-teal-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-teal-800 block">Sem Limite de Idade</span>
              <span className="text-xl font-bold text-teal-800 tabular-nums">{dependentsAgeKPIs.semLimite}</span>
              <span className="text-[10px] text-teal-700 block mt-0.5 font-medium">
                {dependentsAgeKPIs.irrestritos} irrestrito(s) · {dependentsAgeKPIs.pcd} Filho(a) PCD
              </span>
            </div>
          </>
        )}
      </div>

      {/* TABELA DE DADOS DO RELATÓRIO */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          {/* 1. TABELA DE CLIENTES */}
          {activeModel === 'clients' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Código</th>
                  <th className="py-2.5 px-3">Nome do Cliente</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3 font-mono">CPF</th>
                  <th className="py-2.5 px-3">Plano</th>
                  <th className="py-2.5 px-3 text-right">Dependentes</th>
                  <th className="py-2.5 px-3">Vencimento</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 font-mono">Adesão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clientsData.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      Nenhum cliente encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  clientsData
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((c) => {
                      const plan = plansMap.get(c.planId);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">{c.clientCode}</td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-900 block">{c.name}</span>
                            <span className="text-[10px] text-slate-400">{formatPhone(c.phone)}</span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="text-slate-600 font-medium capitalize">{c.clientType || 'conveniado'}</span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">{formatCPF(c.cpf)}</td>
                          <td className="py-2.5 px-3 text-slate-700 font-medium">{plan?.name || 'Padrão'}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                            {c.dependents?.length || 0}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">Dia {c.dueDay}</td>
                          <td className="py-2.5 px-3">
                            {(() => {
                              const effectiveStatus = getEffectiveClientStatus(c, invoices);
                              return (
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      effectiveStatus === 'active'
                                        ? 'bg-emerald-500'
                                        : effectiveStatus === 'overdue'
                                        ? 'bg-amber-500'
                                        : 'bg-rose-500'
                                    }`}
                                  />
                                  <span className="text-[11px] font-semibold text-slate-700 capitalize">
                                    {effectiveStatus === 'active'
                                      ? 'Ativo'
                                      : effectiveStatus === 'overdue'
                                      ? 'Em Atraso'
                                      : effectiveStatus === 'blocked'
                                      ? 'Bloqueado'
                                      : 'Cancelado'}
                                  </span>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500">
                            {formatDateBR(c.membershipDate || c.createdAt)}
                          </td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          )}

          {/* 2. TABELA DE GUIAS MÉDICAS (SEM ECONOMIA GERADA) */}
          {activeModel === 'guides' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Nº Guia</th>
                  <th className="py-2.5 px-3 font-mono">Emissão</th>
                  <th className="py-2.5 px-3">Paciente</th>
                  <th className="py-2.5 px-3">Parceiro / Clínica</th>
                  <th className="py-2.5 px-3">Especialidade</th>
                  <th className="py-2.5 px-3 text-right font-mono">Valor Cobrado</th>
                  <th className="py-2.5 px-3">Pagamento</th>
                  <th className="py-2.5 px-3 font-mono">Data/Hora Baixa</th>
                  <th className="py-2.5 px-3">Operador Responsável</th>
                  <th className="py-2.5 px-3">Autorização</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {guidesData.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      Nenhuma guia de atendimento encontrada com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  guidesData
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-bold text-sky-700">{g.guideNumber}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">{formatDateBR(g.issuedAt)}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">{g.patientName}</span>
                          <span className="text-[10px] text-slate-400">
                            {g.patientRole} · {formatCPF(g.patientCpf)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 font-medium">{g.partnerName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{g.specialtyName}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {formatCurrency(g.chargedAmount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                g.paymentStatus === 'paid' ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                            />
                            <span className="text-[11px] font-semibold text-slate-700 capitalize">
                              {g.paymentStatus === 'paid' ? 'Pago' : 'Pendente'}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {g.paymentStatus === 'paid' && g.paidAt ? (
                            formatDateTimeBR(g.paidAt)
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {g.paymentStatus === 'paid' ? (
                            <span className="font-semibold text-slate-900 block truncate max-w-[140px]" title={g.receivedByUserName || 'Operador'}>
                              {g.receivedByUserName || 'Operador BeneSaúde'}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                          {g.authorizedByUserName ? (
                            <span className="text-amber-800 font-medium" title={g.overrideJustification || ''}>
                              {g.authorizedByUserName}
                            </span>
                          ) : (
                            <span className="text-slate-400">Regular</span>
                          )}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          )}

          {/* 3. TABELA DE RECEBIMENTOS & FATURAMENTO */}
          {activeModel === 'billing' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Identificador</th>
                  <th className="py-2.5 px-3">Cliente</th>
                  <th className="py-2.5 px-3">Mês Ref.</th>
                  <th className="py-2.5 px-3 font-mono">Vencimento</th>
                  <th className="py-2.5 px-3 text-right font-mono">Valor Base</th>
                  <th className="py-2.5 px-3 text-right font-mono">Dependentes</th>
                  <th className="py-2.5 px-3 text-right font-mono">Total</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Forma Pagamento</th>
                  <th className="py-2.5 px-3 font-mono">Data/Hora Baixa</th>
                  <th className="py-2.5 px-3">Operador Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {billingData.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-400">
                      Nenhuma cobrança localizada com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  billingData
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-700">{inv.boletoCode}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">{inv.clientName}</span>
                          <span className="text-[10px] text-slate-400">{formatCPF(inv.clientCpf)}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 font-medium">{inv.referenceMonth}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">{formatDateBR(inv.dueDate)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                          {formatCurrency(inv.baseAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                          {formatCurrency(inv.dependentsAmount || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {formatCurrency(inv.totalAmount)}
                        </td>
                        <td className="py-2.5 px-3">
                          {(() => {
                            const effectiveStatus = getEffectiveInvoiceStatus(inv);
                            return (
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    effectiveStatus === 'paid'
                                      ? 'bg-emerald-500'
                                      : effectiveStatus === 'overdue'
                                      ? 'bg-rose-500'
                                      : 'bg-amber-500'
                                  }`}
                                />
                                <span className="text-[11px] font-semibold text-slate-700 capitalize">
                                  {effectiveStatus === 'paid'
                                    ? 'Recebido'
                                    : effectiveStatus === 'overdue'
                                    ? 'Em Atraso'
                                    : 'Pendente'}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-3">
                          {inv.status === 'paid' ? (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {inv.paymentMethod || 'PIX'}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {inv.status === 'paid' && inv.paidAt ? (
                            formatDateTimeBR(inv.paidAt)
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {inv.status === 'paid' ? (
                            <span className="font-semibold text-slate-900 block truncate max-w-[140px]" title={inv.receivedByUserName || 'Operador'}>
                              {inv.receivedByUserName || 'Operador BeneSaúde'}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          )}

          {/* 4. TABELA DE INADIMPLÊNCIA & COBRANÇA */}
          {activeModel === 'overdue' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Código</th>
                  <th className="py-2.5 px-3">Cliente Inadimplente</th>
                  <th className="py-2.5 px-3">Plano</th>
                  <th className="py-2.5 px-3 text-right font-mono">Faturas Vencidas</th>
                  <th className="py-2.5 px-3 text-right font-mono">Maior Atraso</th>
                  <th className="py-2.5 px-3 text-right font-mono">Total Devedor</th>
                  <th className="py-2.5 px-3 text-center print:hidden">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overdueData.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Excelente! Nenhum cliente inadimplente encontrado com os filtros atuais.
                    </td>
                  </tr>
                ) : (
                  overdueData
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((item) => {
                      const plan = plansMap.get(item.client.planId);
                      return (
                        <tr key={item.client.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">
                            {item.client.clientCode}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-900 block">{item.client.name}</span>
                            <span className="text-[10px] text-slate-400">
                              {formatCPF(item.client.cpf)} · {formatPhone(item.client.phone)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{plan?.name || '-'}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                            {item.invoices.length} {item.invoices.length === 1 ? 'fatura' : 'faturas'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-amber-700">
                            {item.maxDaysOverdue} dias
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700 text-sm tabular-nums">
                            {formatCurrency(item.totalDue)}
                          </td>
                          <td className="py-2.5 px-3 text-center print:hidden">
                            {item.client.phone && (
                              <a
                                href={`https://wa.me/55${item.client.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                                  `Olá ${item.client.name}, tudo bem? Identificamos pendência financeira referente ao seu ${settings.systemName}. Podemos enviar o Pix atualizado para regularização?`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors"
                                title="Enviar mensagem via WhatsApp"
                              >
                                <Send className="w-3 h-3 text-emerald-600" />
                                <span>Cobrar</span>
                              </a>
                            )}
                          </td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          )}

          {/* 5. TABELA DE DESEMPENHO POR PARCEIRO CREDENCIADO */}
          {activeModel === 'partners' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Parceiro Credenciado</th>
                  <th className="py-2.5 px-3">Categoria</th>
                  <th className="py-2.5 px-3">Cidade</th>
                  <th className="py-2.5 px-3 text-right font-mono">Especialidades</th>
                  <th className="py-2.5 px-3 text-right font-mono">Desconto Padrão</th>
                  <th className="py-2.5 px-3 text-right font-mono">Atendimentos</th>
                  <th className="py-2.5 px-3 text-right font-mono">Total Movimentado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {partnersData.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Nenhum parceiro encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  partnersData
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((item) => (
                      <tr key={item.partner.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{item.partner.name}</td>
                        <td className="py-2.5 px-3 text-slate-600 capitalize">{item.partner.category}</td>
                        <td className="py-2.5 px-3 text-slate-600">{item.partner.city}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600">{item.specialtiesCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                          {item.partner.discountPercentage}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-sky-700">
                          {item.totalAtendimentos}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {formatCurrency(item.totalCobrado)}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          )}

          {/* 6. TABELA DE DESEMPENHO POR PLANO */}
          {activeModel === 'plans' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Plano de Saúde</th>
                  <th className="py-2.5 px-3 text-right font-mono">Valor Base Titular</th>
                  <th className="py-2.5 px-3 text-right font-mono">Regra Dependentes</th>
                  <th className="py-2.5 px-3 text-right font-mono">Titulares</th>
                  <th className="py-2.5 px-3 text-right font-mono">Dependentes</th>
                  <th className="py-2.5 px-3 text-right font-mono">Total de Vidas</th>
                  <th className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">MRR Mensal Estimado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plansData.map((item) => (
                  <tr key={item.plan.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-3 font-bold text-slate-900">{item.plan.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums">
                      {formatCurrency(item.plan.basePrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                        100% Isentos
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                      {item.titulares}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                      {item.dependentes}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-sky-700">
                      {item.totalVidas}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 text-sm tabular-nums">
                      {formatCurrency(item.mrr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* 7. TABELA DE DEPENDENTES X DATA LIMITE (21 ANOS) */}
          {activeModel === 'dependents_age_limit' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Dependente</th>
                  <th className="py-2.5 px-3">Parentesco</th>
                  <th className="py-2.5 px-3">Titular Responsável</th>
                  <th className="py-2.5 px-3">Contato Titular</th>
                  <th className="py-2.5 px-3 text-center">Idade / Nasc.</th>
                  <th className="py-2.5 px-3 text-center">Data Limite (21 Anos)</th>
                  <th className="py-2.5 px-3 text-center">Situação / Prazo</th>
                  <th className="py-2.5 px-3 text-right print:hidden">Ação Operador</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dependentsAgeData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhum dependente encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  dependentsAgeData
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((item) => (
                      <tr
                        key={item.dep.id}
                        className={`transition-colors ${
                          item.status === 'expired'
                            ? 'bg-rose-50/25 hover:bg-rose-50/50'
                            : item.status === 'warning_90'
                            ? 'bg-amber-50/25 hover:bg-amber-50/50'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900">{item.depName}</span>
                            {item.isPcd && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                <Sparkles className="w-2.5 h-2.5" /> {item.status === 'pcd_unlimited' ? 'PCD Vitalício' : 'PCD'}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 font-mono block">
                            CPF: {formatCPF(item.depCpf)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {item.relationship}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{item.titularName}</div>
                          <span className="text-[10px] text-slate-500 font-mono">
                            Cód: {item.titularCode || item.titular.id.slice(0, 6)} · CPF: {formatCPF(item.titularCpf)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          {item.titularPhone ? (
                            <a
                              href={`https://wa.me/55${item.titularPhone.replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-sky-700 hover:text-sky-800 hover:underline"
                              title="Conversar no WhatsApp"
                            >
                              <span>{formatPhone(item.titularPhone)}</span>
                            </a>
                          ) : (
                            <span className="text-slate-400">Não informado</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="font-bold text-slate-800 tabular-nums">
                            {item.age !== null ? `${item.age} anos` : 'Não informada'}
                          </span>
                          <span className="block text-[10px] text-slate-400 font-mono">
                            {item.birthDateFormatted}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          {item.status === 'unrestricted_exempt' ? (
                            <span className="text-teal-700 font-medium">Isenção Irrestrita</span>
                          ) : item.status === 'pcd_unlimited' ? (
                            <span className="text-indigo-700 font-medium">Sem limite (PCD)</span>
                          ) : (
                            <span className="text-slate-700 font-medium">{item.limitDate}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${item.badgeClass}`}
                          >
                            {item.statusLabel}
                          </span>
                          {item.hasAgeLimit && item.daysRemaining > 0 && item.daysRemaining <= 90 && (
                            <span className="block text-[10px] text-amber-700 font-mono mt-0.5">
                              Faltam {item.daysRemaining} dias
                            </span>
                          )}
                          {item.hasAgeLimit && item.daysRemaining <= 0 && (
                            <span className="block text-[10px] text-rose-700 font-mono mt-0.5">
                              Expirou há {Math.abs(item.daysRemaining)} dias
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right print:hidden">
                          {item.status === 'expired' || item.status === 'warning_90' ? (
                            <button
                              type="button"
                              onClick={() => onPromoteDependent?.(item.dep, item.titular)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors cursor-pointer"
                              title="Abrir cadastro de cliente com dados pré-preenchidos deste dependente"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Plano Individual</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onPromoteDependent?.(item.dep, item.titular)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Promover antecipadamente para plano individual"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Tornar Titular</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* PAGINAÇÃO COMPACTA - OCULTA NA IMPRESSÃO */}
        <div className="print:hidden pt-4 mt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span>Linhas por página:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-700 cursor-pointer"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="text-slate-400">·</span>
            <span>
              Total:{' '}
              <strong className="text-slate-800">
                {activeModel === 'clients' && clientsData.length}
                {activeModel === 'guides' && guidesData.length}
                {activeModel === 'billing' && billingData.length}
                {activeModel === 'overdue' && overdueData.length}
                {activeModel === 'partners' && partnersData.length}
                {activeModel === 'plans' && plansData.length}
                {activeModel === 'dependents_age_limit' && dependentsAgeData.length}
              </strong>{' '}
              registros
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-slate-600" />
            </button>
            <span className="font-mono text-[11px] text-slate-700">Página {currentPage}</span>
            <button
              type="button"
              disabled={
                currentPage * pageSize >=
                (activeModel === 'clients'
                  ? clientsData.length
                  : activeModel === 'guides'
                  ? guidesData.length
                  : activeModel === 'billing'
                  ? billingData.length
                  : activeModel === 'overdue'
                  ? overdueData.length
                  : activeModel === 'partners'
                  ? partnersData.length
                  : activeModel === 'plans'
                  ? plansData.length
                  : dependentsAgeData.length)
              }
              onClick={() => setCurrentPage((prev) => prev + 1)}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 text-slate-600" />
            </button>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};

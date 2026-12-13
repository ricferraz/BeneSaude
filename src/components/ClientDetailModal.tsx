import React, { useState, useMemo, useEffect } from 'react';
import { Client, Plan, Invoice, Dependent, Relationship, PaymentMethod, CompanySettings, User as UserType } from '../types';
import {
  formatCurrency,
  formatCPF,
  formatPhone,
  formatDateBR,
  formatDateTimeBR,
  generateCardNumber,
  calculateDependentsBilling,
  calculateDependentAgeStatus,
  generateCurrentAndNextYearCompetences,
  buildInvoiceForCompetence,
  formatRelationshipBR,
  generatePixCode,
  generateBoletoCode,
  getCurrentDateBR,
  getEffectiveClientStatus,
  getEffectiveInvoiceStatus,
  canCreateEditClients,
  canDeleteClients,
  canViewCards,
  canViewBilling,
  canGenerateBilling,
} from '../utils/formatters';
import { DigitalCardItem } from './DigitalCardItem';
import { QRCodeDisplay } from './QRCodeDisplay';
import { CardPrintModal, PrintableCardData } from './CardPrintModal';
import {
  X, User, Users, CreditCard, Receipt, Activity, Plus, Trash2,
  Calendar, Phone, Mail, MapPin, AlertCircle, CheckCircle, Smartphone,
  Gift, Check, Edit3, Printer, CheckSquare, Square, FileText, Sparkles,
  CalendarDays, Save, CheckCheck, UserX, UserCheck, ShieldAlert, ShieldCheck,
  ArrowRight, Calculator, Clock
} from 'lucide-react';

interface ClientDetailModalProps {
  client: Client;
  plan: Plan;
  allPlans?: Plan[];
  invoices: Invoice[];
  settings?: CompanySettings;
  currentUser?: UserType | null;
  onClose: () => void;
  onUpdateClient: (updatedClient: Client) => Promise<boolean> | boolean | void;
  onDeleteClient?: (clientId: string) => Promise<boolean> | boolean | void;
  onOpenPixModal: (invoice: Invoice) => void;
  onOpenBoletoPrint?: (invoices: Invoice[]) => void;
  onBatchGenerateInvoices?: (invoices: Invoice[], andPrint?: boolean) => Promise<boolean> | boolean | void;
  onPromoteDependent?: (dependent: Dependent, titularClient: Client) => void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

export const ClientDetailModal: React.FC<ClientDetailModalProps> = ({
  client,
  plan,
  allPlans = [],
  invoices,
  settings,
  currentUser,
  onClose,
  onUpdateClient,
  onDeleteClient,
  onOpenPixModal,
  onOpenBoletoPrint,
  onBatchGenerateInvoices,
  onPromoteDependent,
  onShowToast,
}) => {
  const canEditClient = canCreateEditClients(currentUser);
  const canDeleteClient = canDeleteClients(currentUser) && Boolean(onDeleteClient);
  const canAccessCardTab = canViewCards(currentUser);
  const canViewInvoicesTab = canViewBilling(currentUser);
  const canGenerateBoletosTab = canGenerateBilling(currentUser);

  const [activeTab, setActiveTab] = useState<'overview' | 'card' | 'invoices' | 'boletos'>('overview');

  useEffect(() => {
    if (activeTab === 'card' && !canAccessCardTab) {
      setActiveTab('overview');
    } else if (activeTab === 'invoices' && !canViewInvoicesTab) {
      setActiveTab('overview');
    } else if (activeTab === 'boletos' && !canGenerateBoletosTab) {
      setActiveTab('overview');
    }
  }, [activeTab, canAccessCardTab, canViewInvoicesTab, canGenerateBoletosTab]);

  useEffect(() => {
    if (!canEditClient && isEditingTitular) {
      setIsEditingTitular(false);
    }
  }, [canEditClient]);

  // Competências futuras dinâmicas para carnê (restante do ano atual + 12 meses do próximo ano)
  const carnetCompetenceGroups = useMemo(() => generateCurrentAndNextYearCompetences(), []);
  const {
    currentYear: carnetCurrentYear,
    nextYear: carnetNextYear,
    currentMonth: carnetCurrentMonth,
    currentYearCompetences: carnetCurrentYearMonths,
    nextYearCompetences: carnetNextYearMonths,
    allCompetences: availableFutureMonths,
  } = carnetCompetenceGroups;
  const [selectedCarnetMonths, setSelectedCarnetMonths] = useState<Set<string>>(
    () => new Set(carnetCompetenceGroups.allCompetences.slice(0, 3).map((m) => m.code))
  );

  // Filtros para aba de Emissão de Boletos
  const [boletoStartDate, setBoletoStartDate] = useState<string>(
    `${carnetCurrentYear}-${String(carnetCurrentMonth).padStart(2, '0')}-01`
  );
  const [boletoEndDate, setBoletoEndDate] = useState<string>(`${carnetCurrentYear}-12-31`);
  const [boletoStatusFilter, setBoletoStatusFilter] = useState<'unpaid' | 'all'>('unpaid');
  const [selectedBoletoIds, setSelectedBoletoIds] = useState<Set<string>>(new Set());

  // Adicionar novo dependente inline
  const [showAddDep, setShowAddDep] = useState(false);
  const [newDepName, setNewDepName] = useState('');
  const [newDepCpf, setNewDepCpf] = useState('');
  const [newDepRel, setNewDepRel] = useState<Relationship>('child');
  const [newDepBirth, setNewDepBirth] = useState('');
  const [newDepIsPcd, setNewDepIsPcd] = useState(false);
  const [newDepErrors, setNewDepErrors] = useState<{ name?: string; birthDate?: string }>({});

  // Identificação do tipo de cliente
  const isParticular = client.clientType === 'particular';

  // Migração de Particular para Conveniado
  const [showMigrateModal, setShowMigrateModal] = useState(false);
  const activePlansForMigration = useMemo(() => allPlans.filter((p) => p.active !== false), [allPlans]);
  const [migratePlanId, setMigratePlanId] = useState<string>(activePlansForMigration[0]?.id || allPlans[0]?.id || '');
  const [migrateDueDay, setMigrateDueDay] = useState<number>(10);
  const [isMigrating, setIsMigrating] = useState(false);

  // Troca de plano inline
  const [isChangingPlan, setIsChangingPlan] = useState(false);
  const [newPlanId, setNewPlanId] = useState(client.planId);
  const [planChangeError, setPlanChangeError] = useState<string | null>(null);

  // Modais de confirmação inline (seguros para iframe)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showDeleteBlockedNotice, setShowDeleteBlockedNotice] = useState(false);

  // Edição dos dados do Titular
  const [isEditingTitular, setIsEditingTitular] = useState(false);
  const [editName, setEditName] = useState(client.name);
  const [editCpf, setEditCpf] = useState(client.cpf);
  const [editRg, setEditRg] = useState(client.rg);
  const [editBirthDate, setEditBirthDate] = useState(client.birthDate);
  const [editPhone, setEditPhone] = useState(client.phone);
  const [editEmail, setEditEmail] = useState(client.email);
  const [editDueDay, setEditDueDay] = useState(client.dueDay);
  const [editStreet, setEditStreet] = useState(client.address?.street || '');
  const [editNumber, setEditNumber] = useState(client.address?.number || '');
  const [editComplement, setEditComplement] = useState(client.address?.complement || '');
  const [editNeighborhood, setEditNeighborhood] = useState(client.address?.neighborhood || '');
  const [editCity, setEditCity] = useState(client.address?.city || '');
  const [editState, setEditState] = useState(client.address?.state || 'SP');
  const [editCep, setEditCep] = useState(client.address?.cep || '');

  // Edição de dependente existente
  const [editingDependentId, setEditingDependentId] = useState<string | null>(null);
  const [editDepName, setEditDepName] = useState('');
  const [editDepCpf, setEditDepCpf] = useState('');
  const [editDepRel, setEditDepRel] = useState<Relationship>('child');
  const [editDepBirth, setEditDepBirth] = useState('');
  const [editDepIsPcd, setEditDepIsPcd] = useState(false);

  // Notificação de alteração de vencimento
  const [dueDayNotice, setDueDayNotice] = useState<string | null>(null);

  // Sincronizar campos de edição se client prop mudar
  useEffect(() => {
    setEditName(client.name);
    setEditCpf(client.cpf);
    setEditRg(client.rg);
    setEditBirthDate(client.birthDate);
    setEditPhone(client.phone);
    setEditEmail(client.email);
    setEditDueDay(client.dueDay);
    setEditStreet(client.address?.street || '');
    setEditNumber(client.address?.number || '');
    setEditComplement(client.address?.complement || '');
    setEditNeighborhood(client.address?.neighborhood || '');
    setEditCity(client.address?.city || '');
    setEditState(client.address?.state || 'SP');
    setEditCep(client.address?.cep || '');
  }, [client]);

  // Modal de Impressão de Carteirinha
  const [cardsToPrint, setCardsToPrint] = useState<PrintableCardData[] | null>(null);

  // Carteirinha selecionada
  const [selectedPersonIndex, setSelectedPersonIndex] = useState<number>(0);

  const clientInvoices = invoices.filter((inv) => inv.clientId === client.id);

  // Função auxiliar para converter referência MM/AAAA ou vencimento em valor numérico ordenável (AAAAMM)
  const parseRefMonth = (ref?: string, fallbackDueDate?: string): number => {
    if (ref && ref.includes('/')) {
      const parts = ref.split('/');
      const m = parseInt(parts[0], 10);
      const y = parseInt(parts[1], 10);
      if (!isNaN(m) && !isNaN(y)) {
        return y * 100 + m; // e.g. 08/2026 -> 202608, 09/2026 -> 202609
      }
    }
    if (fallbackDueDate) {
      const parts = fallbackDueDate.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (!isNaN(y) && !isNaN(m)) {
        return y * 100 + m;
      }
    }
    return 0;
  };

  // Ordenação das faturas por referência (mais antigo para o mais novo)
  const sortedClientInvoices = useMemo(() => {
    return [...clientInvoices].sort((a, b) => {
      const valA = parseRefMonth(a.referenceMonth, a.dueDate);
      const valB = parseRefMonth(b.referenceMonth, b.dueDate);
      if (valA !== valB) {
        return valA - valB; // Crescente: mais antigo para o mais novo
      }
      return (a.dueDate || '').localeCompare(b.dueDate || '');
    });
  }, [clientInvoices]);

  const effectiveClientStatus = getEffectiveClientStatus(client, invoices);
  const isOverdue = effectiveClientStatus === 'overdue' || effectiveClientStatus === 'blocked';

  const relationshipMap: Record<string, string> = {
    spouse: 'Cônjuge',
    child: 'Filho(a)',
    parent: 'Pai/Mãe',
    other: 'Dependente',
  };

  // Cálculo financeiro de dependentes e isenções
  const billing = calculateDependentsBilling(client.dependents, plan);
  const totalMonthlyCalculated = plan.basePrice + billing.totalDependentsAmount;

  // Salvar alterações nos dados do Titular
  const handleSaveTitular = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEditClient || !editName.trim()) return;

    const updated: Client = {
      ...client,
      name: editName.trim(),
      cpf: editCpf.trim(),
      rg: editRg.trim(),
      birthDate: editBirthDate,
      phone: editPhone.trim(),
      email: editEmail.trim(),
      dueDay: Number(editDueDay),
      address: {
        ...client.address,
        street: editStreet.trim(),
        number: editNumber.trim(),
        complement: editComplement.trim(),
        neighborhood: editNeighborhood.trim(),
        city: editCity.trim(),
        state: editState.trim().toUpperCase(),
        cep: editCep.trim(),
      },
    };

    onUpdateClient(updated);
    setIsEditingTitular(false);
  };

  // Alteração rápida apenas do dia de vencimento
  const handleQuickChangeDueDay = (newDay: number) => {
    if (!canEditClient) return;
    setEditDueDay(newDay);
    onUpdateClient({
      ...client,
      dueDay: newDay,
    });
    setDueDayNotice(`Vencimento alterado para dia ${String(newDay).padStart(2, '0')} com sucesso!`);
    setTimeout(() => {
      setDueDayNotice(null);
    }, 3500);
  };

  // Iniciar e salvar edição de dependente
  const handleStartEditDependent = (dep: Dependent) => {
    if (!canEditClient) return;
    setEditingDependentId(dep.id);
    setEditDepName(dep.name);
    setEditDepCpf(dep.cpf === 'Não informado' ? '' : dep.cpf);
    setEditDepRel(dep.relationship);
    setEditDepBirth(dep.birthDate);
    setEditDepIsPcd(Boolean(dep.isPcd));
  };

  const handleSaveEditDependent = (depId: string) => {
    if (!canEditClient || !editDepName.trim()) return;

    const updatedDeps = client.dependents.map((d) => {
      if (d.id === depId) {
        return {
          ...d,
          name: editDepName.trim(),
          cpf: editDepCpf.trim() || 'Não informado',
          relationship: editDepRel,
          birthDate: editDepBirth || d.birthDate,
          isPcd: editDepIsPcd,
          isExempt: true,
          exemptionReason:
            editDepRel !== 'child'
              ? 'Isenção Irrestrita por Parentesco'
              : editDepIsPcd
              ? 'Isenção PCD (Vitalícia)'
              : 'Isenção Filho(a) até 21 anos',
        };
      }
      return d;
    });

    onUpdateClient({
      ...client,
      dependents: updatedDeps,
    });

    setEditingDependentId(null);
  };

  // Funções de Impressão de Carteirinhas (Individual ou Família)
  const handlePrintSingleCard = (personIndex: number) => {
    if (personIndex === 0) {
      setCardsToPrint([
        {
          clientName: client.name,
          patientName: client.name,
          role: 'Titular',
          cardNumber: client.cardNumber,
          cpf: client.cpf,
          planName: plan.name,
          status: client.status,
          validUntil: '12/2027',
        },
      ]);
    } else {
      const dep = client.dependents[personIndex - 1];
      if (!dep) return;
      setCardsToPrint([
        {
          clientName: client.name,
          patientName: dep.name,
          role: 'Dependente',
          relationshipLabel: relationshipMap[dep.relationship] || 'Dependente',
          cardNumber: dep.cardNumber,
          cpf: dep.cpf,
          planName: plan.name,
          status: client.status,
          validUntil: '12/2027',
        },
      ]);
    }
  };

  const handlePrintAllCards = () => {
    const list: PrintableCardData[] = [
      {
        clientName: client.name,
        patientName: client.name,
        role: 'Titular',
        cardNumber: client.cardNumber,
        cpf: client.cpf,
        planName: plan.name,
        status: client.status,
        validUntil: '12/2027',
      },
      ...client.dependents.map((dep) => ({
        clientName: client.name,
        patientName: dep.name,
        role: 'Dependente' as const,
        relationshipLabel: relationshipMap[dep.relationship] || 'Dependente',
        cardNumber: dep.cardNumber,
        cpf: dep.cpf,
        planName: plan.name,
        status: client.status,
        validUntil: '12/2027',
      })),
    ];
    setCardsToPrint(list);
  };

  const handleSaveNewDependent = () => {
    if (!canEditClient) return;

    const errs: { name?: string; birthDate?: string } = {};
    const missing: string[] = [];
    if (!newDepName.trim()) {
      errs.name = 'Nome do dependente é obrigatório';
      missing.push('Nome Completo');
    }
    if (!newDepBirth.trim()) {
      errs.birthDate = 'Data de nascimento é obrigatória';
      missing.push('Data de Nascimento');
    }
    setNewDepErrors(errs);
    if (missing.length > 0) {
      onShowToast?.(
        `Preencha ${missing.length === 1 ? 'o campo obrigatório' : 'os campos obrigatórios'} do dependente: ${missing.join(', ')}.`,
        'warning'
      );
      return;
    }

    const newDep: Dependent = {
      id: `dep_${Date.now()}`,
      clientId: client.id,
      name: newDepName.trim(),
      cpf: newDepCpf || 'Não informado',
      relationship: newDepRel,
      birthDate: newDepBirth.trim(),
      cardNumber: generateCardNumber('5040'),
      createdAt: new Date().toISOString().split('T')[0],
      isPcd: newDepIsPcd,
      isExempt: true,
      exemptionReason:
        newDepRel !== 'child'
          ? 'Isenção Irrestrita por Parentesco'
          : newDepIsPcd
          ? 'Isenção PCD (Vitalícia)'
          : 'Isenção Filho(a) até 21 anos',
    };

    const updated = {
      ...client,
      dependents: [...client.dependents, newDep],
    };

    onUpdateClient(updated);
    setNewDepName('');
    setNewDepCpf('');
    setNewDepBirth('');
    setNewDepIsPcd(false);
    setNewDepErrors({});
    setShowAddDep(false);
  };

  const handleRemoveDependent = (depId: string) => {
    if (!canEditClient) return;
    const updated = {
      ...client,
      dependents: client.dependents.filter((d) => d.id !== depId),
    };
    onUpdateClient(updated);
  };

  // Verificação de pagamentos para exclusão segura
  const hasPaidInvoices = clientInvoices.some((inv) => inv.status === 'paid');
  const paidInvoicesCount = clientInvoices.filter((inv) => inv.status === 'paid').length;

  const handleChangePlanSubmit = () => {
    if (!canEditClient) return;
    setPlanChangeError(null);
    if (newPlanId !== client.planId) {
      const targetPlan = allPlans.find((p) => p.id === newPlanId);
      if (!targetPlan || targetPlan.active === false) {
        setPlanChangeError('Este plano não está ativo para novas adesões. Por favor, escolha um plano ativo para venda.');
        return;
      }
      onUpdateClient({
        ...client,
        planId: newPlanId,
      });
    }
    setIsChangingPlan(false);
  };

  // Cancelar ou Reativar Cliente confirmado
  const handleConfirmToggleCancel = () => {
    if (!canEditClient) {
      setShowCancelConfirm(false);
      return;
    }
    const isReactivating = client.status === 'cancelled';
    const todayBR = getCurrentDateBR();

    if (isReactivating) {
      onUpdateClient({
        ...client,
        status: 'active',
        cancelledAt: undefined,
        reactivatedAt: todayBR,
      });
    } else {
      onUpdateClient({
        ...client,
        status: 'cancelled',
        cancelledAt: todayBR,
      });
    }
    setShowCancelConfirm(false);
  };

  // Excluir cliente permanentemente confirmado
  const handleConfirmDelete = () => {
    if (!canDeleteClient) {
      setShowDeleteConfirm(false);
      return;
    }
    if (hasPaidInvoices) {
      setShowDeleteConfirm(false);
      setShowDeleteBlockedNotice(true);
      return;
    }
    setShowDeleteConfirm(false);
    if (onDeleteClient) {
      onDeleteClient(client.id);
      onClose();
    }
  };

  // Plano e dependentes selecionados para a Migração de Particular para Conveniado
  const selectedMigratePlan = useMemo(() => {
    return allPlans.find((p) => p.id === migratePlanId) || activePlansForMigration[0] || allPlans[0] || plan;
  }, [allPlans, migratePlanId, activePlansForMigration, plan]);

  const migrateBilling = useMemo(() => {
    return calculateDependentsBilling(client.dependents, selectedMigratePlan);
  }, [client.dependents, selectedMigratePlan]);

  const proratedCalculation = useMemo(() => {
    const now = new Date();
    const todayDay = now.getDate();
    let daysUntilDue = 0;
    if (migrateDueDay > todayDay) {
      daysUntilDue = migrateDueDay - todayDay;
    } else {
      const daysInCurrentMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      daysUntilDue = (daysInCurrentMonth - todayDay) + migrateDueDay;
    }
    const effectiveDays = Math.max(1, Math.min(30, daysUntilDue));
    const factor = effectiveDays / 30;

    const proratedBase = Number((selectedMigratePlan.basePrice * factor).toFixed(2));
    const proratedDependents = Number((migrateBilling.totalDependentsAmount * factor).toFixed(2));
    const proratedTotal = Number((proratedBase + proratedDependents).toFixed(2));

    const dueDateObj = new Date(now.getFullYear(), now.getMonth(), todayDay + daysUntilDue);
    const dueDateIso = dueDateObj.toISOString().split('T')[0];

    return {
      todayDay,
      daysUntilDue,
      effectiveDays,
      factor,
      proratedBase,
      proratedDependents,
      proratedTotal,
      dueDateIso,
    };
  }, [migrateDueDay, selectedMigratePlan, migrateBilling]);

  // Executa migração de Particular para Conveniado com geração da 1ª fatura proporcional
  const handleConfirmMigration = () => {
    if (!canEditClient) return;
    setIsMigrating(true);
    const todayBR = getCurrentDateBR();
    const titularCardNumber = generateCardNumber('5040');

    // Gera carteirinhas oficiais de convênio para titular e dependentes
    const updatedDependents = client.dependents.map((d) => ({
      ...d,
      cardNumber: generateCardNumber('5040'),
    }));

    const migratedClient: Client = {
      ...client,
      clientType: 'conveniado',
      membershipDate: todayBR,
      planId: selectedMigratePlan.id,
      dueDay: migrateDueDay,
      cardNumber: titularCardNumber,
      dependents: updatedDependents,
    };

    const invoiceId = `inv_mig_${Date.now()}`;
    const boletoCode = generateBoletoCode(client.clientCode || '1001', invoices.length + 1);

    const proratedInvoice: Invoice = {
      id: invoiceId,
      boletoCode,
      clientId: client.id,
      clientName: client.name,
      clientCpf: client.cpf,
      clientPhone: client.phone,
      referenceMonth: `1ª Mensalidade (Adesão Proporcional ${proratedCalculation.effectiveDays} dias)`,
      dueDate: proratedCalculation.dueDateIso,
      baseAmount: proratedCalculation.proratedBase,
      dependentsCount: migrateBilling.totalCount,
      chargeableDependentsCount: migrateBilling.chargeableCount,
      exemptDependentsCount: migrateBilling.exemptCount,
      dependentsAmount: proratedCalculation.proratedDependents,
      totalAmount: proratedCalculation.proratedTotal,
      status: 'pending',
      paymentMethod: 'pix',
      pixCode: generatePixCode(
        invoiceId,
        proratedCalculation.proratedTotal,
        client.clientCode || '1001',
        settings,
        boletoCode
      ),
    };

    onUpdateClient(migratedClient);
    if (onBatchGenerateInvoices) {
      onBatchGenerateInvoices([proratedInvoice], false);
    }
    setShowMigrateModal(false);
    setIsMigrating(false);
  };

  // Determinar paciente selecionado na carteirinha
  const isTitular = selectedPersonIndex === 0;
  const currentDep = !isTitular ? client.dependents[selectedPersonIndex - 1] : null;
  const currentPatientName = isTitular ? client.name : (currentDep?.name || '');
  const currentCardNumber = isTitular ? client.cardNumber : (currentDep?.cardNumber || '');
  const currentCpf = isTitular ? client.cpf : (currentDep?.cpf || '');
  const currentRole: 'Titular' | 'Dependente' = isTitular ? 'Titular' : 'Dependente';
  const currentRelLabel = currentDep ? relationshipMap[currentDep.relationship] : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
        {/* Header com Perfil do Titular */}
        <div className="flex items-start justify-between pb-4 border-b border-slate-100 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center font-bold text-base shrink-0">
              {client.name.substring(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900">{client.name}</h3>
                {isParticular ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-sm uppercase bg-amber-100 text-amber-800 border border-amber-300">
                    Particular (Avulso)
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-sm uppercase bg-sky-100 text-sky-800 border border-sky-300">
                    Conveniado
                  </span>
                )}
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                  client.status === 'cancelled'
                    ? 'bg-slate-200 text-slate-700'
                    : isOverdue
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}>
                  {client.status === 'cancelled'
                    ? 'Cancelado / Inativo'
                    : isOverdue
                    ? 'Mensalidade em Atraso'
                    : 'Ativo & Regular'}
                </span>

                {isParticular && canEditClient && (
                  <button
                    type="button"
                    onClick={() => setShowMigrateModal(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs cursor-pointer transition-all ml-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Migrar para Conveniado</span>
                  </button>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                <span>Código: <span className="font-mono font-bold text-slate-700">{client.clientCode || '1001'}</span></span>
                <span>·</span>
                <span>CPF: <span className="font-mono tabular-nums">{client.cpf}</span></span>
                <span>·</span>
                {isParticular ? (
                  <span className="text-amber-800 font-semibold">Sem plano mensal contratado</span>
                ) : (
                  <>
                    <span>Plano: <span className="font-medium text-slate-700">{plan.name}</span></span>
                    <span>·</span>
                    <span>Cartão: <span className="font-mono tabular-nums">{client.cardNumber}</span></span>
                    {client.membershipDate && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-sky-800">Adesão: <span className="font-mono">{client.membershipDate}</span></span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Abas de Navegação */}
        <div className="flex items-center gap-2 border-b border-slate-200 pt-3 pb-0 shrink-0">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
              activeTab === 'overview'
                ? 'border-sky-600 text-sky-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <User className="w-4 h-4" />
            <span>Dados & Dependentes ({client.dependents.length})</span>
          </button>

          {canAccessCardTab && (
            <button
              onClick={() => setActiveTab('card')}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
                activeTab === 'card'
                  ? 'border-sky-600 text-sky-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>Carteirinha Digital</span>
            </button>
          )}

          {canViewInvoicesTab && (
            <button
              onClick={() => setActiveTab('invoices')}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer relative ${
                activeTab === 'invoices'
                  ? 'border-sky-600 text-sky-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Receipt className="w-4 h-4" />
              <span>Faturas & Cobrança ({clientInvoices.length})</span>
              {isOverdue && (
                <span className="w-2 h-2 rounded-full bg-rose-600"></span>
              )}
            </button>
          )}

          {canGenerateBoletosTab && (
            <button
              onClick={() => setActiveTab('boletos')}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
                activeTab === 'boletos'
                  ? 'border-sky-600 text-sky-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Printer className="w-4 h-4" />
              <span>Emissão de Boletos</span>
            </button>
          )}
        </div>

        {/* Conteúdo das Abas */}
        <div className="flex-1 overflow-y-auto py-4">
          {/* ABA 1: DADOS E DEPENDENTES */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Alerta de Atraso se aplicável */}
              {isOverdue && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs text-rose-800">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      Este cliente possui fatura em atraso. O cartão está temporariamente suspenso para uso.
                    </span>
                  </div>
                  {canViewInvoicesTab && (
                    <button
                      onClick={() => setActiveTab('invoices')}
                      className="shrink-0 px-2.5 py-1 font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer"
                    >
                      Ver Fatura & Cobrar
                    </button>
                  )}
                </div>
              )}

              {/* Alertas de Limite de Idade de Dependentes (21 anos / 90 dias) */}
              {client.dependents && client.dependents.length > 0 && (
                <div className="space-y-2">
                  {client.dependents.map((dep) => {
                    const status = calculateDependentAgeStatus(dep.birthDate, dep.isPcd, dep.relationship);
                    if (status.status === 'expired') {
                      return (
                        <div
                          key={`dep-alert-${dep.id}`}
                          className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-rose-900"
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                <span>Limite Atingido (21 anos): {dep.name}</span>
                                <span className="text-[10px] bg-rose-200/80 text-rose-900 px-1.5 py-0.2 rounded font-semibold">
                                  Expirado há {Math.abs(status.daysRemaining)} dia(s)
                                </span>
                              </div>
                              <p className="text-[11px] text-rose-800 mt-0.5">
                                Completou 21 anos em <strong>{status.limitDate}</strong> e não possui mais cobertura como dependente isento. O titular deve contratar um plano individual para manter os benefícios.
                              </p>
                            </div>
                          </div>
                          {canEditClient && onPromoteDependent && (
                            <button
                              type="button"
                              onClick={() => onPromoteDependent?.(dep, client)}
                              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 font-bold text-xs text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs transition-colors cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Contratar Plano Individual</span>
                            </button>
                          )}
                        </div>
                      );
                    }
                    if (status.status === 'warning_90') {
                      return (
                        <div
                          key={`dep-alert-${dep.id}`}
                          className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-950"
                        >
                          <div className="flex items-start gap-2.5">
                            <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                <span>Aviso de Limite Próximo (Faltam {status.daysRemaining} dias): {dep.name}</span>
                                <span className="text-[10px] bg-amber-200/80 text-amber-900 px-1.5 py-0.2 rounded font-semibold">
                                  Menos de 90 dias
                                </span>
                              </div>
                              <p className="text-[11px] text-amber-800 mt-0.5">
                                Este dependente completará 21 anos em <strong>{status.limitDate}</strong>. Antecipe a contratação do plano individual para manter a cobertura ativa.
                              </p>
                            </div>
                          </div>
                          {canEditClient && onPromoteDependent && (
                            <button
                              type="button"
                              onClick={() => onPromoteDependent?.(dep, client)}
                              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 font-bold text-xs text-amber-950 bg-amber-200 hover:bg-amber-300 border border-amber-300 rounded-lg shadow-xs transition-colors cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-amber-800" />
                              <span>Antecipar Plano Individual</span>
                            </button>
                          )}
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>
              )}

              {/* Formulário de Edição do Titular ou Cards Informativos */}
              {isEditingTitular && canEditClient ? (
                <form onSubmit={handleSaveTitular} className="p-4 rounded-xl border border-sky-300 bg-sky-50/50 space-y-4 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between border-b border-sky-200 pb-2">
                    <div className="font-bold text-xs text-sky-950 uppercase tracking-wider flex items-center gap-1.5">
                      <Edit3 className="w-4 h-4 text-sky-600" />
                      <span>Editar Cadastro do Titular</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingTitular(false)}
                        className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-xs cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Salvar Dados</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Nome Completo *</label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Dia de Vencimento *</label>
                      <select
                        value={editDueDay}
                        onChange={(e) => setEditDueDay(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500 font-bold text-sky-900 cursor-pointer"
                      >
                        <option value={5}>Dia 05 de cada mês</option>
                        <option value={10}>Dia 10 de cada mês</option>
                        <option value={15}>Dia 15 de cada mês</option>
                        <option value={20}>Dia 20 de cada mês</option>
                        <option value={25}>Dia 25 de cada mês</option>
                        <option value={28}>Dia 28 de cada mês</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">CPF</label>
                      <input
                        type="text"
                        value={editCpf}
                        onChange={(e) => setEditCpf(formatCPF(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">RG</label>
                      <input
                        type="text"
                        value={editRg}
                        onChange={(e) => setEditRg(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Data de Nascimento</label>
                      <input
                        type="date"
                        value={editBirthDate}
                        onChange={(e) => setEditBirthDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Telefone / WhatsApp</label>
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(formatPhone(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">E-mail</label>
                      <input
                        type="email"
                        placeholder="exemplo@email.com"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    {/* Endereço */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">CEP</label>
                      <input
                        type="text"
                        value={editCep}
                        onChange={(e) => setEditCep(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Logradouro / Rua</label>
                      <input
                        type="text"
                        value={editStreet}
                        onChange={(e) => setEditStreet(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Número</label>
                      <input
                        type="text"
                        value={editNumber}
                        onChange={(e) => setEditNumber(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Complemento</label>
                      <input
                        type="text"
                        value={editComplement}
                        onChange={(e) => setEditComplement(e.target.value)}
                        placeholder="Apto, Bloco..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Bairro</label>
                      <input
                        type="text"
                        value={editNeighborhood}
                        onChange={(e) => setEditNeighborhood(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cidade</label>
                      <input
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">UF</label>
                      <input
                        type="text"
                        maxLength={2}
                        value={editState}
                        onChange={(e) => setEditState(e.target.value.toUpperCase())}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </form>
              ) : (
                /* Modo de Visualização do Titular com Botão de Edição */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <div className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                        Contato & Documentos
                      </div>
                      {canEditClient && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditName(client.name);
                            setEditCpf(client.cpf);
                            setEditRg(client.rg);
                            setEditBirthDate(client.birthDate);
                            setEditPhone(client.phone);
                            setEditEmail(client.email);
                            setEditDueDay(client.dueDay);
                            setEditStreet(client.address?.street || '');
                            setEditNumber(client.address?.number || '');
                            setEditComplement(client.address?.complement || '');
                            setEditNeighborhood(client.address?.neighborhood || '');
                            setEditCity(client.address?.city || '');
                            setEditState(client.address?.state || 'SP');
                            setEditCep(client.address?.cep || '');
                            setIsEditingTitular(true);
                          }}
                          className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Editar Dados</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{formatPhone(client.phone)}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span className={client.email?.trim() ? undefined : 'text-slate-400 italic'}>
                        {client.email?.trim() || 'Não informado'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>Nascimento: {formatDateBR(client.birthDate)}</span>
                    </div>
                    <div className="text-slate-600 flex justify-between">
                      <span>RG: <span className="font-mono">{client.rg}</span></span>
                      <span>CPF: <span className="font-mono">{client.cpf}</span></span>
                    </div>
                    {client.address && (
                      <div className="pt-2 border-t border-slate-200/80 text-[11px] text-slate-500 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>
                          {client.address.street}, {client.address.number}
                          {client.address.complement ? ` (${client.address.complement})` : ''} - {client.address.neighborhood}, {client.address.city}/{client.address.state} · CEP {client.address.cep}
                        </span>
                      </div>
                    )}
                  </div>

                  {isParticular ? (
                    <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-amber-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                          <UserCheck className="w-4 h-4 text-amber-600" />
                          <span>Modalidade: Particular (Avulso)</span>
                        </div>
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-200">
                          Sem Mensalidade
                        </span>
                      </div>

                      <p className="text-slate-600 leading-relaxed text-[11px]">
                        Este cliente está registrado como <strong>Particular</strong>. Não possui contrato de plano de saúde nem mensalidades ativas. Suas guias e consultas são pagas de forma avulsa por procedimento emitido.
                      </p>

                      {canEditClient && (
                        <div className="p-3 bg-white rounded-lg border border-amber-200 space-y-2">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>Migração para Plano Conveniado:</span>
                            <span className="text-[11px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              Histórico Preservado
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Deseja que este cliente passe a ter carteirinha oficial de convênio e pague mensalidades? Você pode migrá-lo agora com geração da 1ª mensalidade proporcional.
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowMigrateModal(true)}
                            className="w-full py-2 px-3 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
                          >
                            <Sparkles className="w-4 h-4" />
                            <span>Migrar de Particular para Conveniado</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                          Plano & Vencimento
                        </div>
                        {allPlans.length > 0 && !isChangingPlan && canEditClient && (
                          <button
                            onClick={() => setIsChangingPlan(true)}
                            className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Mudar Plano</span>
                          </button>
                        )}
                      </div>

                      {client.membershipDate && (
                        <div className="text-[11px] text-sky-800 bg-sky-50 px-2.5 py-1 rounded-md border border-sky-200 flex items-center justify-between">
                          <span className="font-semibold">Data de Adesão:</span>
                          <span className="font-mono font-bold text-sky-900">{formatDateBR(client.membershipDate)}</span>
                        </div>
                      )}

                      {client.status === 'cancelled' && client.cancelledAt && (
                        <div className="text-[11px] text-rose-800 bg-rose-50 px-2.5 py-1 rounded-md border border-rose-200 flex items-center justify-between">
                          <span className="font-semibold">Data do Cancelamento:</span>
                          <span className="font-mono font-bold text-rose-900">{formatDateBR(client.cancelledAt)}</span>
                        </div>
                      )}

                      {client.status !== 'cancelled' && client.reactivatedAt && (
                        <div className="text-[11px] text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 flex items-center justify-between">
                          <span className="font-semibold">Última Reativação:</span>
                          <span className="font-mono font-bold text-emerald-900">{formatDateBR(client.reactivatedAt)}</span>
                        </div>
                      )}

                      {isChangingPlan ? (
                        <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <label className="block text-[11px] font-bold text-sky-950 uppercase tracking-wider">
                              Selecione o Novo Plano (Ativos para Venda):
                            </label>
                          </div>

                          {plan.active === false && (
                            <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200">
                              O plano atual deste cliente (<strong>{plan.name}</strong>) está descontinuado para novas vendas. Selecione abaixo um plano ativo para migrar.
                            </div>
                          )}

                          {allPlans.filter((p) => p.active !== false).length === 0 ? (
                            <div className="text-[11px] text-amber-800 bg-amber-100/60 p-2.5 rounded-lg border border-amber-200">
                              Nenhum plano está ativo para vendas no momento. Acesse o menu Sistema &gt; Planos e ative ao menos um plano comercial.
                            </div>
                          ) : (
                            <select
                              value={newPlanId}
                              onChange={(e) => {
                                setNewPlanId(e.target.value);
                                setPlanChangeError(null);
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg cursor-pointer focus:ring-2 focus:ring-sky-500"
                            >
                              {allPlans
                                .filter((p) => p.active !== false)
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} - {formatCurrency(p.basePrice)}/mês (inclui {p.includedDependentsCount || 0} dep. isento{p.includedDependentsCount === 1 ? '' : 's'})
                                  </option>
                                ))}
                            </select>
                          )}

                          {planChangeError && (
                            <p className="text-[11px] text-rose-600 font-bold">{planChangeError}</p>
                          )}

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setIsChangingPlan(false);
                                setPlanChangeError(null);
                              }}
                              className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={handleChangePlanSubmit}
                              disabled={allPlans.filter((p) => p.active !== false).length === 0}
                              className="px-3 py-1 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-lg cursor-pointer"
                            >
                              Confirmar Troca
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="text-slate-800 font-bold text-sm">{plan.name}</div>
                          <div className="text-[11px] text-emerald-700 mt-0.5 flex items-center gap-1 font-medium">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Isenção irrestrita para cônjuge/pais/outros; Filho(a) até 21 anos (ou PCD vitalício)</span>
                          </div>
                        </div>
                      )}

                      {/* Vencimento Mensal com seletor interativo */}
                      <div className="pt-2 border-t border-slate-200 text-slate-700 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">Dia de Vencimento:</span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-500">Todo dia</span>
                            {canEditClient ? (
                              <select
                                value={client.dueDay}
                                onChange={(e) => handleQuickChangeDueDay(Number(e.target.value))}
                                className="px-2.5 py-1 text-xs font-extrabold text-sky-900 bg-white border-2 border-sky-400 rounded-lg shadow-2xs cursor-pointer focus:ring-2 focus:ring-sky-500"
                                title="Clique para alterar a data de vencimento mensal deste cliente"
                              >
                                <option value={5}>05</option>
                                <option value={10}>10</option>
                                <option value={15}>15</option>
                                <option value={20}>20</option>
                                <option value={25}>25</option>
                                <option value={28}>28</option>
                              </select>
                            ) : (
                              <span className="px-2.5 py-1 text-xs font-extrabold text-slate-800 bg-white border border-slate-200 rounded-lg">
                                {String(client.dueDay).padStart(2, '0')}
                              </span>
                            )}
                          </div>
                        </div>
                        {dueDayNotice && (
                          <div className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md flex items-center gap-1.5 animate-in fade-in duration-200">
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{dueDayNotice}</span>
                          </div>
                        )}
                      </div>

                      <div className="text-slate-700 flex items-center justify-between">
                        <span>Mensalidade do Plano:</span>
                        <span className="font-mono font-bold text-sky-700 text-sm">
                          {formatCurrency(plan.basePrice)} /mês
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Titular ({formatCurrency(plan.basePrice)}) • {client.dependents.length} dependente(s) isento(s)
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Bloco de Gestão do Contrato: Cancelamento e Exclusão Segura */}
              {(canEditClient || canDeleteClient) && (
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <h5 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <UserX className="w-4 h-4 text-slate-500" />
                        <span>Situação do Contrato & Ações Cadastrais</span>
                      </h5>
                      <p className="text-[11px] text-slate-500">
                        {client.status === 'cancelled'
                          ? 'Contrato atualmente inativo/cancelado. Cartões estão suspensos na rede.'
                          : 'Contrato ativo. O cliente pode ser cancelado ou excluído caso não tenha pagamentos.'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Botão de Cancelar / Reativar */}
                      {canEditClient && (
                        <button
                          type="button"
                          onClick={() => setShowCancelConfirm(true)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            client.status === 'cancelled'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                          }`}
                        >
                          {client.status === 'cancelled' ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Reativar Cliente</span>
                            </>
                          ) : (
                            <>
                              <UserX className="w-3.5 h-3.5 text-amber-700" />
                              <span>Cancelar Assinatura</span>
                            </>
                          )}
                        </button>
                      )}

                      {/* Botão de Excluir Cadastro (apenas se possuir permissão e sem pagamentos registrados) */}
                      {canDeleteClient && (
                        <button
                          type="button"
                          onClick={() => {
                            if (hasPaidInvoices) {
                              setShowDeleteBlockedNotice(true);
                            } else {
                              setShowDeleteConfirm(true);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            hasPaidInvoices
                              ? 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100'
                              : 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                          }`}
                          title={
                            hasPaidInvoices
                              ? 'Não é possível excluir cliente com histórico de pagamentos confirmados. Use Cancelar.'
                              : 'Excluir permanentemente este cliente e faturas em aberto'
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Excluir Cadastro</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {hasPaidInvoices ? (
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <ShieldAlert className="w-4 h-4 text-sky-600 shrink-0" />
                      <span>
                        Este cliente possui <strong>{paidInvoicesCount} pagamento(s) confirmado(s)</strong> no histórico contábil. A exclusão permanente é bloqueada por segurança fiscal; para encerrar o benefício, marque como <strong>Cancelado</strong>.
                      </span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-emerald-700 flex items-center gap-1.5 bg-emerald-50/60 p-2.5 rounded-lg border border-emerald-200">
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Cliente sem pagamentos confirmados registrados. A exclusão permanente é permitida.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Dependentes da Família */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-sky-600" />
                      <span>Dependentes Cadastrados ({client.dependents.length})</span>
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Permite alterar dados, parentesco, CPF e isenções individuais de cada dependente.
                    </p>
                  </div>

                  {!showAddDep && canEditClient && (
                    <button
                      onClick={() => setShowAddDep(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Dependente</span>
                    </button>
                  )}
                </div>

                {/* Formulário de adicionar dependente inline */}
                {showAddDep && canEditClient && (
                  <div className="p-4 mb-4 rounded-xl border border-sky-200 bg-sky-50/40 space-y-3 animate-in fade-in duration-150">
                    <div className="font-bold text-xs text-sky-900">
                      Novo Dependente para {client.name}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className={`block text-[11px] font-semibold mb-1 ${newDepErrors.name ? 'text-rose-700' : 'text-slate-600'}`}>
                          Nome Completo *
                        </label>
                        <input
                          type="text"
                          required
                          value={newDepName}
                          onChange={(e) => {
                            setNewDepName(e.target.value);
                            if (newDepErrors.name) setNewDepErrors((prev) => ({ ...prev, name: undefined }));
                          }}
                          aria-invalid={Boolean(newDepErrors.name)}
                          placeholder="Ex: Gabriel da Silva"
                          className={`w-full px-2.5 py-1.5 text-xs border rounded-lg focus:outline-none focus:ring-1 ${
                            newDepErrors.name
                              ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                              : 'bg-white border-slate-300 focus:ring-sky-500'
                          }`}
                        />
                        {newDepErrors.name && (
                          <p className="text-[11px] text-rose-600 font-medium mt-1">{newDepErrors.name}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Parentesco</label>
                        <select
                          value={newDepRel}
                          onChange={(e) => setNewDepRel(e.target.value as Relationship)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                        >
                          <option value="spouse">Cônjuge</option>
                          <option value="child">Filho(a)</option>
                          <option value="parent">Pai/Mãe</option>
                          <option value="other">Outro</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">CPF</label>
                        <input
                          type="text"
                          maxLength={14}
                          value={newDepCpf}
                          onChange={(e) => setNewDepCpf(formatCPF(e.target.value))}
                          placeholder="000.000.000-00"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={`block text-[11px] font-semibold mb-1 ${newDepErrors.birthDate ? 'text-rose-700' : 'text-slate-600'}`}>
                          Data de Nascimento *
                        </label>
                        <input
                          type="date"
                          required
                          value={newDepBirth}
                          onChange={(e) => {
                            setNewDepBirth(e.target.value);
                            if (newDepErrors.birthDate) setNewDepErrors((prev) => ({ ...prev, birthDate: undefined }));
                          }}
                          aria-invalid={Boolean(newDepErrors.birthDate)}
                          className={`w-full px-2.5 py-1.5 text-xs border rounded-lg focus:outline-none focus:ring-1 ${
                            newDepErrors.birthDate
                              ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                              : 'bg-white border-slate-300 focus:ring-sky-500'
                          }`}
                        />
                        {newDepErrors.birthDate && (
                          <p className="text-[11px] text-rose-600 font-medium mt-1">{newDepErrors.birthDate}</p>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="inline-new-pcd"
                          checked={newDepIsPcd}
                          onChange={(e) => setNewDepIsPcd(e.target.checked)}
                          className="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                        />
                        <label htmlFor="inline-new-pcd" className="text-[11px] font-semibold text-slate-700 cursor-pointer flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-indigo-800">Pessoa com Deficiência (PCD)</span>
                          <span className="text-slate-500 text-[10.5px]">
                            {newDepRel === 'child'
                              ? '(sem limite de 21 anos, permanência indeterminada)'
                              : '(dado cadastral — este parentesco já possui isenção irrestrita)'}
                          </span>
                        </label>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddDep(false);
                          setNewDepErrors({});
                        }}
                        className="px-3 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveNewDependent}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                      >
                        Salvar Dependente
                      </button>
                    </div>
                  </div>
                )}

                {/* Tabela de Dependentes com status de isenção e data limite de idade */}
                {client.dependents.length === 0 ? (
                  <div className="p-4 border border-slate-200 rounded-xl text-center text-xs text-slate-500 bg-slate-50">
                    Nenhum dependente cadastrado ainda.
                  </div>
                ) : (
                  <div className="overflow-hidden border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold">Nome do Dependente</th>
                          <th className="px-3.5 py-2.5 font-semibold">Parentesco</th>
                          <th className="px-3.5 py-2.5 font-semibold">CPF & Idade</th>
                          <th className="px-3.5 py-2.5 font-semibold">Condição & Limite 21 Anos</th>
                          {canEditClient && (
                            <th className="px-3.5 py-2.5 font-semibold text-right">Ações</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {client.dependents.map((dep) => {
                          const ageStatus = calculateDependentAgeStatus(dep.birthDate, dep.isPcd, dep.relationship);

                          // Se estiver editando este dependente
                          if (editingDependentId === dep.id && canEditClient) {
                            return (
                              <tr key={dep.id} className="bg-sky-50/70 border-y-2 border-sky-400 animate-in fade-in duration-150">
                                <td colSpan={5} className="p-3.5">
                                  <div className="space-y-3">
                                    <div className="flex items-center justify-between border-b border-sky-200 pb-2">
                                      <span className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                                        <Edit3 className="w-3.5 h-3.5 text-sky-600" />
                                        <span>Editar Cadastro do Dependente: {dep.name}</span>
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setEditingDependentId(null)}
                                          className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                                        >
                                          Cancelar
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleSaveEditDependent(dep.id)}
                                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-xs cursor-pointer"
                                        >
                                          <Save className="w-3.5 h-3.5" />
                                          <span>Salvar Alterações</span>
                                        </button>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                      <div className="sm:col-span-2">
                                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Nome Completo *</label>
                                        <input
                                          type="text"
                                          required
                                          value={editDepName}
                                          onChange={(e) => setEditDepName(e.target.value)}
                                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Parentesco</label>
                                        <select
                                          value={editDepRel}
                                          onChange={(e) => setEditDepRel(e.target.value as Relationship)}
                                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                                        >
                                          <option value="spouse">Cônjuge</option>
                                          <option value="child">Filho(a)</option>
                                          <option value="parent">Pai/Mãe</option>
                                          <option value="other">Outro</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">CPF</label>
                                        <input
                                          type="text"
                                          maxLength={14}
                                          value={editDepCpf}
                                          onChange={(e) => setEditDepCpf(formatCPF(e.target.value))}
                                          placeholder="000.000.000-00"
                                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                                        />
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                      <div>
                                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Data de Nascimento</label>
                                        <input
                                          type="date"
                                          value={editDepBirth}
                                          onChange={(e) => setEditDepBirth(e.target.value)}
                                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                                        />
                                      </div>
                                      <div className="flex items-center gap-2 pt-4">
                                        <input
                                          type="checkbox"
                                          id={`edit-dep-pcd-${dep.id}`}
                                          checked={editDepIsPcd}
                                          onChange={(e) => setEditDepIsPcd(e.target.checked)}
                                          className="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                                        />
                                        <label htmlFor={`edit-dep-pcd-${dep.id}`} className="text-[11px] font-semibold text-slate-700 cursor-pointer flex items-center gap-1.5 flex-wrap">
                                          <span className="font-bold text-indigo-800">Pessoa com Deficiência (PCD)</span>
                                          <span className="text-slate-500 text-[10.5px]">
                                            {editDepRel === 'child'
                                              ? '(sem limite de 21 anos)'
                                              : '(dado cadastral — isenção irrestrita)'}
                                          </span>
                                        </label>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <tr key={dep.id} className="hover:bg-slate-50/50">
                              <td className="px-3.5 py-2.5 font-medium text-slate-900">
                                {dep.name}
                              </td>
                              <td className="px-3.5 py-2.5 text-slate-600">
                                {formatRelationshipBR(dep.relationship)}
                              </td>
                              <td className="px-3.5 py-2.5 text-slate-600">
                                <div className="font-mono text-xs tabular-nums">{dep.cpf}</div>
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {ageStatus.age !== null ? `${ageStatus.age} anos` : 'Idade não informada'}
                                </div>
                              </td>
                              <td className="px-3.5 py-2.5">
                                {ageStatus.status === 'unrestricted_exempt' ? (
                                  <div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-sm inline-flex items-center gap-1">
                                        <span>Isenção Irrestrita</span>
                                      </span>
                                      {ageStatus.isPcd && (
                                        <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded-sm">
                                          PCD
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-teal-700 mt-0.5 font-medium">
                                      Sem limite de idade por parentesco
                                    </div>
                                  </div>
                                ) : ageStatus.status === 'pcd_unlimited' ? (
                                  <div>
                                    <span className="text-[10px] font-bold text-indigo-800 bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded-sm inline-flex items-center gap-1">
                                      <span>PCD (Sem Limite de Idade)</span>
                                    </span>
                                    <div className="text-[10px] text-indigo-600 mt-0.5 font-medium">
                                      Permanência vitalícia assegurada
                                    </div>
                                  </div>
                                ) : ageStatus.status === 'expired' ? (
                                  <div>
                                    <span className="text-[10px] font-bold text-rose-800 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-sm inline-flex items-center gap-1">
                                      <AlertCircle className="w-3 h-3 text-rose-600" />
                                      <span>Limite 21 Anos Atingido</span>
                                    </span>
                                    <div className="text-[10px] text-rose-700 font-medium mt-0.5">
                                      Expirou em {ageStatus.limitDate}
                                    </div>
                                  </div>
                                ) : ageStatus.status === 'warning_90' ? (
                                  <div>
                                    <span className="text-[10px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-sm inline-flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-amber-600" />
                                      <span>Restam {ageStatus.daysRemaining} dias</span>
                                    </span>
                                    <div className="text-[10px] text-amber-800 mt-0.5 font-semibold">
                                      Limite: {ageStatus.limitDate}
                                    </div>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-sm">
                                      100% Isento (Filho(a) até 21 anos)
                                    </span>
                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                      Limite: {ageStatus.limitDate} ({ageStatus.daysRemaining} dias)
                                    </div>
                                  </div>
                                )}
                              </td>
                              {canEditClient && (
                                <td className="px-3.5 py-2.5 text-right">
                                  <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                    {(ageStatus.status === 'expired' || ageStatus.status === 'warning_90') && onPromoteDependent && (
                                      <button
                                        type="button"
                                        onClick={() => onPromoteDependent?.(dep, client)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md shadow-xs transition-colors cursor-pointer"
                                        title="Contratar plano individual reaproveitando os dados preenchidos"
                                      >
                                        <Sparkles className="w-3 h-3" />
                                        <span>Plano Individual</span>
                                      </button>
                                    )}

                                    <button
                                      onClick={() => handleStartEditDependent(dep)}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors cursor-pointer"
                                      title="Alterar dados deste dependente"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      <span>Editar</span>
                                    </button>

                                    <button
                                      onClick={() => handleRemoveDependent(dep.id)}
                                      className="text-slate-400 hover:text-rose-600 p-1 rounded-md transition-colors cursor-pointer"
                                      title="Remover dependente"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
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

          {/* ABA 2: CARTEIRINHA DIGITAL */}
          {activeTab === 'card' && canAccessCardTab && (
            isParticular ? (
              <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
                  <CreditCard className="w-7 h-7" />
                </div>
                <div className="max-w-md mx-auto space-y-1">
                  <h4 className="text-base font-bold text-slate-900">
                    Sem Carteirinha de Convênio
                  </h4>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Este cliente está cadastrado na modalidade <strong>Particular</strong> com o código de identificação <strong className="font-mono text-slate-800">{client.clientCode || '1001'}</strong>.
                    Ele não possui carteirinha de convênio ou plano de saúde ativo.
                  </p>
                </div>
                {canEditClient && (
                  <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 max-w-md mx-auto space-y-2 text-left">
                    <p className="font-semibold text-center text-amber-950">Deseja emitir carteirinhas oficiais para este cliente?</p>
                    <p className="text-[11px] text-amber-800">
                      Ao migrar para Conveniado, carteirinhas oficiais com QR Code e validade contratual serão geradas automaticamente para o titular e seus dependentes.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowMigrateModal(true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs cursor-pointer transition-all"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Migrar para Conveniado Agora</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
            <div className="space-y-4">
              {/* Barra de Ação de Impressão de Carteirinhas */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-sky-600" />
                    <span>Impressão de Carteirinha Oficial</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Selecione o titular ou dependente para imprimir o documento individual ou gere para a família inteira.
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrintSingleCard(selectedPersonIndex)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-xs transition-colors cursor-pointer"
                    title={`Imprimir carteirinha de ${currentPatientName}`}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir de {currentPatientName.split(' ')[0]} ({currentRole})</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintAllCards}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer"
                    title="Imprimir todas as carteirinhas desta família"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-400" />
                    <span>Imprimir Todas ({client.dependents.length + 1})</span>
                  </button>
                </div>
              </div>

              {/* Seletor Individual de Titular ou Dependentes */}
              <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
                <button
                  onClick={() => setSelectedPersonIndex(0)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                    selectedPersonIndex === 0
                      ? 'bg-white text-sky-700 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{client.name.split(' ')[0]} (Titular)</span>
                </button>

                {client.dependents.map((dep, idx) => (
                  <button
                    key={dep.id}
                    onClick={() => setSelectedPersonIndex(idx + 1)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                      selectedPersonIndex === idx + 1
                        ? 'bg-white text-sky-700 shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{dep.name.split(' ')[0]} ({relationshipMap[dep.relationship] || 'Dep'})</span>
                  </button>
                ))}
              </div>

              <div className="py-2 flex flex-col items-center justify-center gap-2">
                <DigitalCardItem
                  clientName={client.name}
                  patientName={currentPatientName}
                  role={currentRole}
                  relationshipLabel={currentRelLabel}
                  cardNumber={currentCardNumber}
                  cpf={currentCpf}
                  planName={plan.name}
                  status={client.status}
                  settings={settings}
                />
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-1">
                  <Printer className="w-3.5 h-3.5 text-slate-400" />
                  <span>Carteirinha pronta para impressão individual com QR Code e chip virtual.</span>
                </div>
              </div>
            </div>
            )
          )}

          {/* ABA 3: FATURAS & MENSALIDADES */}
          {activeTab === 'invoices' && canViewInvoicesTab && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 pb-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Histórico de Faturas & Mensalidades
                  </h4>
                  <div className="text-[11px] text-slate-500">
                    Ordenado por referência (mais antigo para o mais novo).
                  </div>
                </div>
                <div className="text-xs text-slate-600">
                  Dia de vencimento: <span className="font-bold text-sky-900">{client.dueDay} de cada mês</span>
                </div>
              </div>

              {sortedClientInvoices.length === 0 ? (
                <div className="p-4 border border-slate-200 rounded-xl text-center text-xs text-slate-500 bg-slate-50">
                  Nenhuma fatura gerada para este cliente.
                </div>
              ) : (
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Referência</th>
                        <th className="px-3.5 py-2.5 font-semibold">Vencimento</th>
                        <th className="px-3.5 py-2.5 font-semibold">Valor</th>
                        <th className="px-3.5 py-2.5 font-semibold">Status</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedClientInvoices.map((inv) => {
                        const effectiveStatus = getEffectiveInvoiceStatus(inv);
                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/50">
                            <td className="px-3.5 py-2.5 font-medium text-slate-900">
                              {inv.referenceMonth}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-600">
                              {formatDateBR(inv.dueDate)}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono tabular-nums font-bold text-slate-900">
                              {formatCurrency(inv.totalAmount)}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                                effectiveStatus === 'paid'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : effectiveStatus === 'overdue'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-700'
                              }`}>
                                {effectiveStatus === 'paid' ? 'Pago' : effectiveStatus === 'overdue' ? 'Em Atraso' : 'Pendente'}
                              </span>
                            </td>
                          <td className="px-3.5 py-2.5 text-right">
                            {inv.status !== 'paid' ? (
                              <div className="flex items-center justify-end gap-1.5">
                                {onOpenBoletoPrint && (
                                  <button
                                    onClick={() => onOpenBoletoPrint([inv])}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                                    title="Visualizar Boleto Pix"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Boleto</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => onOpenPixModal(inv)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 transition-colors cursor-pointer"
                                >
                                  <Smartphone className="w-3.5 h-3.5" />
                                  <span>Pix</span>
                                </button>
                              </div>
                            ) : (
                              <span
                                className="text-emerald-700 bg-emerald-50 border border-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded-sm"
                                title={inv.paidAt ? `Data e hora da baixa: ${formatDateTimeBR(inv.paidAt)}` : undefined}
                              >
                                Pago em {inv.paidAt ? formatDateBR(inv.paidAt) : '-'}
                              </span>
                            )}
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

          {/* ABA: EMISSÃO DE BOLETOS PIX & CARNÊ DE MESES FUTUROS */}
          {activeTab === 'boletos' && canGenerateBoletosTab && (
            isParticular ? (
              <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
                  <Receipt className="w-7 h-7" />
                </div>
                <div className="max-w-md mx-auto space-y-1">
                  <h4 className="text-base font-bold text-slate-900">
                    Sem Boletos de Mensalidade Recorrente
                  </h4>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Clientes particulares realizam pagamentos avulsos diretamente por cada guia emitida e não geram carnês ou mensalidades recorrentes.
                  </p>
                </div>
                {canEditClient && (
                  <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 max-w-md mx-auto space-y-2 text-left">
                    <p className="font-semibold text-center text-amber-950">Deseja habilitar mensalidades e carnês?</p>
                    <p className="text-[11px] text-amber-800">
                      Ao migrar para a modalidade Conveniado, as mensalidades passarão a ser geradas com dia de vencimento fixo e a 1ª mensalidade proporcional calculada automaticamente no ato da adesão.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowMigrateModal(true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs cursor-pointer transition-all"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Migrar para Conveniado Agora</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
            <div className="space-y-6">
              {/* BLOCO 1: GERADOR DE CARNÊ PARA MESES FUTUROS */}
              <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-3.5 shadow-2xs">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        Gerar Carnê de Mensalidades Futuras
                      </h4>
                      <p className="text-[11px] text-slate-600">
                        Selecione os meses desejados para gerar o carnê de boletos Pix de <strong>{client.name}</strong>.
                      </p>
                    </div>
                  </div>

                  {/* Botões de Atalhos Rápidos */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const next3 = availableFutureMonths.slice(0, 3).map((m) => m.code);
                        setSelectedCarnetMonths(new Set(next3));
                      }}
                      className="px-2.5 py-1 text-xs font-bold text-sky-700 bg-white hover:bg-sky-50 border border-sky-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Próximos 3 Meses
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const currentYear = carnetCurrentYearMonths.map((m) => m.code);
                        setSelectedCarnetMonths(new Set(currentYear));
                      }}
                      className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-white hover:bg-indigo-50 border border-indigo-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Até o Final do Ano
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next12 = availableFutureMonths.slice(0, 12).map((m) => m.code);
                        setSelectedCarnetMonths(new Set(next12));
                      }}
                      className="px-2.5 py-1 text-xs font-bold text-emerald-700 bg-white hover:bg-emerald-50 border border-emerald-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Carnê 12 Meses
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextYear = carnetNextYearMonths.map((m) => m.code);
                        setSelectedCarnetMonths(new Set(nextYear));
                      }}
                      className="px-2.5 py-1 text-xs font-bold text-amber-800 bg-white hover:bg-amber-50 border border-amber-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Próximo Ano ({carnetNextYear})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCarnetMonths(new Set())}
                      className="px-2 py-1 text-xs text-slate-400 hover:text-slate-600 cursor-pointer whitespace-nowrap"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                {/* Grade Separada em Duas Seções Visuais: Ano Atual e Próximo Ano */}
                <div className="space-y-4">
                  {/* Seção 1: Ano Atual */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 font-bold text-slate-700">
                        <span>Ano Atual</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono tabular-nums text-sky-700">{carnetCurrentYear}</span>
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                        {carnetCurrentYearMonths.filter((m) => selectedCarnetMonths.has(m.code)).length} de {carnetCurrentYearMonths.length} selecionado(s)
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                      {carnetCurrentYearMonths.map((comp) => {
                        const isChecked = selectedCarnetMonths.has(comp.code);
                        return (
                          <div
                            key={comp.code}
                            onClick={() => {
                              const next = new Set(selectedCarnetMonths);
                              if (next.has(comp.code)) next.delete(comp.code);
                              else next.add(comp.code);
                              setSelectedCarnetMonths(next);
                            }}
                            className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex flex-col justify-between ${
                              isChecked
                                ? 'border-sky-500 bg-white shadow-2xs text-sky-950 font-bold'
                                : 'border-slate-200/80 bg-white/70 hover:bg-white text-slate-600'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-mono tabular-nums text-[10px] text-slate-400">{comp.code}</span>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                className="w-3.5 h-3.5 text-sky-600 rounded border-slate-300 pointer-events-none"
                              />
                            </div>
                            <div className="text-xs font-bold truncate">
                              {comp.label.split('/')[0]}
                            </div>
                            <div className="text-[9px] text-slate-400 mt-0.5 font-mono tabular-nums">
                              {comp.year} · Ano Atual
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Seção 2: Próximo Ano (Jan a Dez) */}
                  <div className="pt-3 border-t border-sky-200/70 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 font-bold text-slate-700">
                        <span>Próximo Ano</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono tabular-nums text-amber-700">{carnetNextYear}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-medium text-slate-500">12 mensalidades (Jan a Dez)</span>
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                        {carnetNextYearMonths.filter((m) => selectedCarnetMonths.has(m.code)).length} de 12 selecionado(s)
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                      {carnetNextYearMonths.map((comp) => {
                        const isChecked = selectedCarnetMonths.has(comp.code);
                        return (
                          <div
                            key={comp.code}
                            onClick={() => {
                              const next = new Set(selectedCarnetMonths);
                              if (next.has(comp.code)) next.delete(comp.code);
                              else next.add(comp.code);
                              setSelectedCarnetMonths(next);
                            }}
                            className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex flex-col justify-between ${
                              isChecked
                                ? 'border-amber-500 bg-white shadow-2xs text-amber-950 font-bold'
                                : 'border-slate-200/80 bg-white/70 hover:bg-white text-slate-600'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-mono tabular-nums text-[10px] text-slate-400">{comp.code}</span>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                className="w-3.5 h-3.5 text-amber-600 rounded border-slate-300 pointer-events-none"
                              />
                            </div>
                            <div className="text-xs font-bold truncate">
                              {comp.label.split('/')[0]}
                            </div>
                            <div className="text-[9px] text-slate-400 mt-0.5 font-mono tabular-nums">
                              {comp.year} · Próximo Ano
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Ação de Emissão do Carnê deste Cliente */}
                <div className="pt-2 border-t border-sky-200/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  <div className="text-slate-600">
                    <strong className="text-sky-800">{selectedCarnetMonths.size} boleto(s)</strong> no carnê · Vencimento todo dia <strong>{client.dueDay}</strong> · Total: <strong className="font-mono text-slate-900 font-extrabold">{formatCurrency(selectedCarnetMonths.size * totalMonthlyCalculated)}</strong>
                  </div>

                  <button
                    type="button"
                    disabled={selectedCarnetMonths.size === 0}
                    onClick={() => {
                      if (selectedCarnetMonths.size === 0) return;
                      // Gerar faturas para os meses selecionados
                      const candidateInvoices: Invoice[] = [];
                      const orderedCodes = availableFutureMonths
                        .filter((fc) => selectedCarnetMonths.has(fc.code))
                        .map((fc) => fc.code);

                      orderedCodes.forEach((monthCode) => {
                        const existing = clientInvoices.find((i) => i.referenceMonth === monthCode);
                        if (existing) {
                          candidateInvoices.push(existing);
                        } else {
                          const candidate = buildInvoiceForCompetence(client, plan, monthCode);
                          candidateInvoices.push(candidate);
                        }
                      });

                      if (onBatchGenerateInvoices) {
                        onBatchGenerateInvoices(candidateInvoices, true);
                      } else if (onOpenBoletoPrint) {
                        onOpenBoletoPrint(candidateInvoices);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-xs transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Gerar & Imprimir Carnê deste Cliente ({selectedCarnetMonths.size})</span>
                  </button>
                </div>
              </div>

              {/* BLOCO 2: BOLETOS JÁ LANÇADOS / HISTÓRICO DO PERÍODO */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-slate-500" />
                    <span>Boletos Já Emitidos / Filtro por Período</span>
                  </h4>
                </div>

              {/* Seletor de Período de Vencimento e Status */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Vencimento Inicial *
                  </label>
                  <input
                    type="date"
                    value={boletoStartDate}
                    onChange={(e) => setBoletoStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Vencimento Final *
                  </label>
                  <input
                    type="date"
                    value={boletoEndDate}
                    onChange={(e) => setBoletoEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Filtrar Status
                  </label>
                  <select
                    value={boletoStatusFilter}
                    onChange={(e) => setBoletoStatusFilter(e.target.value as any)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
                  >
                    <option value="unpaid">Apenas Em Aberto (Pendentes & Atrasadas)</option>
                    <option value="all">Todas as Faturas (Incluindo Pagas)</option>
                  </select>
                </div>
              </div>

              {/* Tabela de Boletos do Cliente no Período */}
              {(() => {
                const periodInvoices = sortedClientInvoices.filter((inv) => {
                  const inRange = (!boletoStartDate || inv.dueDate >= boletoStartDate) && (!boletoEndDate || inv.dueDate <= boletoEndDate);
                  if (!inRange) return false;
                  if (boletoStatusFilter === 'unpaid' && inv.status === 'paid') return false;
                  return true;
                });

                const unpaidInvoices = periodInvoices.filter((i) => i.status !== 'paid');
                const selectedInvoicesList = periodInvoices.filter((i) => selectedBoletoIds.has(i.id));
                const selectedTotalAmount = selectedInvoicesList.reduce((a, b) => a + b.totalAmount, 0);

                const handleToggleBoleto = (id: string) => {
                  const next = new Set(selectedBoletoIds);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  setSelectedBoletoIds(next);
                };

                const handleToggleAll = () => {
                  if (selectedBoletoIds.size === unpaidInvoices.length && unpaidInvoices.length > 0) {
                    setSelectedBoletoIds(new Set());
                  } else {
                    setSelectedBoletoIds(new Set(unpaidInvoices.map((i) => i.id)));
                  }
                };

                if (periodInvoices.length === 0) {
                  return (
                    <div className="p-8 border border-slate-200 rounded-xl text-center text-xs text-slate-500 bg-slate-50">
                      Nenhuma fatura encontrada para o período de vencimento selecionado ({formatDateBR(boletoStartDate)} até {formatDateBR(boletoEndDate)}).
                    </div>
                  );
                }

                return (
                  <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                    {/* Barra de Ações e Seleção em Lote */}
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                        <button
                          type="button"
                          onClick={handleToggleAll}
                          className="inline-flex items-center gap-1.5 font-bold text-slate-700 hover:text-sky-600 transition-colors cursor-pointer"
                        >
                          {selectedBoletoIds.size === unpaidInvoices.length && unpaidInvoices.length > 0 ? (
                            <CheckSquare className="w-4 h-4 text-sky-600" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400" />
                          )}
                          <span>Selecionar Todos Não Pagos ({unpaidInvoices.length})</span>
                        </button>

                        {selectedBoletoIds.size > 0 && (
                          <span className="text-slate-600">
                            · <strong className="text-sky-900 font-bold">{selectedBoletoIds.size}</strong> marcado(s) (Total: <strong className="font-mono text-slate-900">{formatCurrency(selectedTotalAmount)}</strong>)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {selectedBoletoIds.size > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedBoletoIds(new Set())}
                            className="text-xs text-slate-400 hover:text-slate-600 px-2 py-1 cursor-pointer"
                          >
                            Limpar
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={selectedBoletoIds.size === 0}
                          onClick={() => {
                            if (selectedInvoicesList.length > 0 && onOpenBoletoPrint) {
                              onOpenBoletoPrint(selectedInvoicesList);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shadow-xs transition-all cursor-pointer"
                          title="Imprimir boletos selecionados com QR Code Pix"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Imprimir Boletos Selecionados ({selectedBoletoIds.size})</span>
                        </button>
                      </div>
                    </div>

                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3.5 py-2.5 w-8">
                            <input
                              type="checkbox"
                              title="Selecionar / Desmarcar todos os boletos não pagos"
                              checked={unpaidInvoices.length > 0 && selectedBoletoIds.size === unpaidInvoices.length}
                              onChange={handleToggleAll}
                              className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
                            />
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold">Competência</th>
                          <th className="px-3.5 py-2.5 font-semibold">Vencimento</th>
                          <th className="px-3.5 py-2.5 font-semibold">Composição</th>
                          <th className="px-3.5 py-2.5 font-semibold">Valor Total</th>
                          <th className="px-3.5 py-2.5 font-semibold">Status</th>
                          <th className="px-3.5 py-2.5 font-semibold text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {periodInvoices.map((inv) => {
                          const effectiveStatus = getEffectiveInvoiceStatus(inv);
                          const isPaid = effectiveStatus === 'paid';
                          const isOverdueInv = effectiveStatus === 'overdue';
                          const isChecked = selectedBoletoIds.has(inv.id);

                          return (
                            <tr key={inv.id} className={`hover:bg-slate-50/50 ${isChecked ? 'bg-sky-50/40' : ''}`}>
                              <td className="px-3.5 py-2.5">
                                {!isPaid && (
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => handleToggleBoleto(inv.id)}
                                    className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
                                  />
                                )}
                              </td>
                              <td className="px-3.5 py-2.5 font-medium text-slate-900">
                                {inv.referenceMonth}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-600">
                                {formatDateBR(inv.dueDate)}
                              </td>
                              <td className="px-3.5 py-2.5 text-slate-500 text-[11px]">
                                Titular + {inv.dependentsCount} dep
                              </td>
                              <td className="px-3.5 py-2.5 font-mono font-bold text-slate-900 tabular-nums">
                                {formatCurrency(inv.totalAmount)}
                              </td>
                              <td className="px-3.5 py-2.5">
                                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                                  isPaid
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : isOverdueInv
                                    ? 'bg-rose-100 text-rose-700 font-bold'
                                    : 'bg-amber-100 text-amber-700'
                                }`}>
                                  {isPaid ? 'Pago' : isOverdueInv ? 'Em Atraso' : 'Pendente'}
                                </span>
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {!isPaid ? (
                                    <>
                                      {onOpenBoletoPrint && (
                                        <button
                                          onClick={() => onOpenBoletoPrint([inv])}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors cursor-pointer"
                                          title="Visualizar e imprimir guia Boleto Pix"
                                        >
                                          <Printer className="w-3.5 h-3.5" />
                                          <span>Boleto Pix</span>
                                        </button>
                                      )}

                                      {isOverdueInv && (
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
                                    <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded-sm">
                                      Liquidada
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
                );
              })()}
              </div>
            </div>
          )
        )}
        </div>

        {/* Rodapé */}
        <div className="pt-4 border-t border-slate-100 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            Fechar Detalhes
          </button>
        </div>
      </div>

      {/* Modal de Impressão de Carteirinhas */}
      {cardsToPrint && (
        <CardPrintModal
          cards={cardsToPrint}
          settings={settings}
          onClose={() => setCardsToPrint(null)}
        />
      )}

      {/* Modal de Confirmação: Cancelar ou Reativar Assinatura */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-4">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                client.status === 'cancelled'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}>
                {client.status === 'cancelled' ? (
                  <UserCheck className="w-5 h-5 text-emerald-600" />
                ) : (
                  <UserX className="w-5 h-5 text-amber-700" />
                )}
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {client.status === 'cancelled'
                    ? 'Confirmar Reativação do Cliente'
                    : 'Confirmar Cancelamento da Assinatura'}
                </h4>
                <p className="text-xs text-slate-500">{client.name}</p>
              </div>
            </div>

            <div className="text-xs text-slate-600 space-y-2 mb-6 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              {client.status === 'cancelled' ? (
                <>
                  <p>
                    Deseja reativar a assinatura de <strong>{client.name}</strong>?
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    <li>O status retornará para <strong>Ativo & Regular</strong>.</li>
                    <li>O titular e seus dependentes voltarão a ter benefícios e descontos liberados na rede credenciada.</li>
                  </ul>
                </>
              ) : (
                <>
                  <p>
                    Tem certeza que deseja cancelar a assinatura de <strong>{client.name}</strong>?
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    <li>O status passará para <strong>Cancelado / Inativo</strong>.</li>
                    <li>As carteirinhas do titular e seus dependentes serão <strong>suspensas</strong>.</li>
                    <li>O cliente será <strong>oculto da listagem principal por padrão</strong> (acessível no filtro de Cancelados).</li>
                    <li>O histórico de faturas permanecerá preservado e você poderá reativá-lo quando quiser.</li>
                  </ul>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleCancel}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-xl shadow-xs transition-colors cursor-pointer ${
                  client.status === 'cancelled'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {client.status === 'cancelled' ? 'Reativar Cadastro' : 'Confirmar Cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação: Exclusão Permanente */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Excluir Permanentemente o Cadastro
                </h4>
                <p className="text-xs text-rose-600 font-semibold">Esta ação é irreversível</p>
              </div>
            </div>

            <div className="text-xs text-slate-600 space-y-2 mb-6 bg-rose-50/50 p-3.5 rounded-xl border border-rose-200">
              <p>
                Deseja realmente apagar o cadastro de <strong>{client.name}</strong>?
              </p>
              <p className="text-[11px] text-slate-500">
                Serão excluídos definitivamente os dados do titular, seus {client.dependents.length} dependente(s) e as faturas pendentes.
              </p>
              <p className="text-[11px] font-semibold text-emerald-700 pt-1 border-t border-rose-200/60">
                ✓ Confirmado: O cliente não possui pagamentos registrados, portanto a exclusão não afeta relatórios contábeis.
              </p>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                Excluir Definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Informativo: Exclusão Bloqueada por Faturas Pagas */}
      {showDeleteBlockedNotice && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Exclusão Bloqueada por Integridade Contábil
                </h4>
                <p className="text-xs text-slate-500">{client.name}</p>
              </div>
            </div>

            <div className="text-xs text-slate-700 space-y-2.5 mb-6 bg-slate-50 p-4 rounded-xl border border-slate-200 leading-relaxed">
              <p>
                Não é permitido excluir o cadastro de <strong>{client.name}</strong> pois constam <strong>{paidInvoicesCount} fatura(s) paga(s)</strong> no histórico financeiro.
              </p>
              <p className="text-slate-500 text-[11px]">
                A exclusão apagaria transações financeiras consolidadas, gerando divergência em relatórios contábeis e demonstrativos de receita.
              </p>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-medium text-[11px]">
                <strong>Como proceder:</strong> Utilize a opção <strong>"Cancelar Assinatura"</strong> para desativar o cliente e suspender os cartões mantendo a integridade fiscal.
              </div>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowDeleteBlockedNotice(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
              >
                Fechar
              </button>
              {client.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteBlockedNotice(false);
                    setShowCancelConfirm(true);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  Ir para Cancelar Assinatura
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Migração: Particular para Conveniado com Cálculo Proporcional */}
      {showMigrateModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 my-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    Migrar de Particular para Conveniado
                  </h4>
                  <p className="text-xs text-slate-500">
                    Cliente: <strong>{client.name}</strong> (Cód: {client.clientCode || '1001'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMigrateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Aviso de Preservação do Histórico */}
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 leading-relaxed flex items-start gap-2.5">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Histórico Preservado & Adesão Oficial</p>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Todas as guias anteriores emitidas como particular permanecem salvas no prontuário. A partir da adesão oficial, o cliente passa a ter carteirinha de convênio e passará a gerar mensalidades recorrentes.
                </p>
              </div>
            </div>

            {/* Passo 1: Escolha do Plano */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                1. Escolha o Plano de Saúde para a Adesão:
              </label>
              {activePlansForMigration.length === 0 ? (
                <div className="p-3 bg-amber-50 text-amber-800 text-xs rounded-lg">
                  Nenhum plano ativo encontrado. Ative ao menos um plano em Sistema.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
                  {activePlansForMigration.map((p) => {
                    const isSelected = p.id === selectedMigratePlan.id;
                    return (
                      <div
                        key={p.id}
                        onClick={() => setMigratePlanId(p.id)}
                        className={`p-3 rounded-xl border-2 cursor-pointer transition-all ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/50 shadow-xs'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-xs text-slate-900">{p.name}</span>
                          {isSelected && (
                            <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                          )}
                        </div>
                        <div className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
                          {formatCurrency(p.basePrice)} <span className="text-[10px] font-normal text-slate-500">/mês</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          + {formatCurrency(p.pricePerDependent)} /dependente ({p.includedDependentsCount || 0} isento(s))
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Passo 2: Escolha do Vencimento */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800">
                  2. Melhor Dia de Vencimento da Mensalidade:
                </label>
                <span className="text-[11px] text-slate-500">
                  Vence todo dia {String(migrateDueDay).padStart(2, '0')}
                </span>
              </div>
              <div className="flex gap-2">
                {[5, 10, 15, 20, 25, 28].map((day) => (
                  <button
                    type="button"
                    key={day}
                    onClick={() => setMigrateDueDay(day)}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                      migrateDueDay === day
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>

            {/* Passo 3: Cálculo da Primeira Mensalidade Proporcional */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-700 font-bold border-b border-slate-200 pb-2">
                <div className="flex items-center gap-1.5 text-slate-900">
                  <Calculator className="w-4 h-4 text-emerald-600" />
                  <span>3. Primeira Mensalidade Proporcional (No ato da adesão):</span>
                </div>
                <span className="font-mono text-emerald-800 font-extrabold text-sm">
                  {formatCurrency(proratedCalculation.proratedTotal)}
                </span>
              </div>

              <div className="space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>Data da Adesão:</span>
                  <span className="font-semibold text-slate-800">{getCurrentDateBR()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Dias no ciclo proporcional (até dia {migrateDueDay}):</span>
                  <span className="font-semibold text-slate-800">{proratedCalculation.effectiveDays} dia(s)</span>
                </div>
                <div className="flex justify-between">
                  <span>Proporcional Titular ({selectedMigratePlan.name}):</span>
                  <span className="font-mono">{formatCurrency(proratedCalculation.proratedBase)}</span>
                </div>
                {client.dependents.length > 0 && (
                  <div className="flex justify-between">
                    <span>
                      Proporcional {client.dependents.length} Dependente(s) ({migrateBilling.chargeableCount} cobrado(s)):
                    </span>
                    <span className="font-mono">{formatCurrency(proratedCalculation.proratedDependents)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-slate-200 font-semibold text-slate-800">
                  <span>Vencimento desta 1ª Mensalidade:</span>
                  <span className="font-mono text-sky-700">{formatDateBR(proratedCalculation.dueDateIso)}</span>
                </div>
              </div>

              <p className="text-[10px] text-slate-400 pt-1">
                * As faturas seguintes serão integrais no valor de {formatCurrency(selectedMigratePlan.basePrice + migrateBilling.totalDependentsAmount)} /mês, todo dia {migrateDueDay}.
              </p>
            </div>

            {/* Ações */}
            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowMigrateModal(false)}
                disabled={isMigrating}
                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmMigration}
                disabled={isMigrating || activePlansForMigration.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isMigrating ? 'Migrando...' : 'Confirmar Migração & Gerar Fatura'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useMemo } from 'react';
import {
  Client,
  Dependent,
  Invoice,
  Partner,
  PartnerSpecialtyPrice,
  MedicalGuide,
  MedicalGuideItem,
  User,
  CompanySettings,
  PaymentMethod,
} from '../types';
import {
  Search,
  Stethoscope,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Printer,
  FileText,
  UserCheck,
  Calendar,
  Sparkles,
  ShieldAlert,
  ArrowRight,
  Info,
  Clock,
  KeyRound,
  Filter,
  Plus,
  Check,
  X,
  Layers,
  QrCode,
  Copy,
} from 'lucide-react';
import {
  formatCurrency,
  formatCPF,
  formatDateBR,
  formatDateTimeBR,
  generateGuideNumber,
  getCurrentDateTimeBR,
  getLocalDateTimeInputValue,
  formatInputDateTimeToBR,
  generatePixCode,
  generateBoletoCode,
  getClientCode,
  formatRelationshipBR,
  formatCategoryBR,
  getCurrentDateIsoBR,
  isInvoiceOverdue,
} from '../utils/formatters';
import { SupervisorApprovalModal } from './SupervisorApprovalModal';
import { MedicalGuidePrintModal } from './MedicalGuidePrintModal';
import { PaymentReceiptModal, PaymentReceiptData } from './PaymentReceiptModal';
import { QRCodeDisplay } from './QRCodeDisplay';
import { saveMedicalGuideApi, updateMedicalGuideApi, settleInvoiceApi } from '../services/api';

interface MedicalGuideViewProps {
  clients: Client[];
  invoices: Invoice[];
  partners: Partner[];
  guides: MedicalGuide[];
  currentUser: User;
  users?: User[];
  settings?: CompanySettings;
  onUpdateGuides: (updatedGuides: MedicalGuide[]) => void;
  onUpdateInvoices: (updatedInvoices: Invoice[]) => void;
  showToast: (msg: string) => void;
}

export const MedicalGuideView: React.FC<MedicalGuideViewProps> = ({
  clients,
  invoices,
  partners,
  guides,
  currentUser,
  users,
  settings,
  onUpdateGuides,
  onUpdateInvoices,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'emitir' | 'historico'>('emitir');

  // --- Estados da Emissão ---
  // 1. Busca do Paciente
  const [patientSearchTerm, setPatientSearchTerm] = useState('');
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [selectedPatientType, setSelectedPatientType] = useState<'titular' | string>('titular'); // 'titular' ou id do dependente
  const [clientType, setClientType] = useState<'conveniado' | 'particular'>('conveniado');

  // 2. Modo de Busca de Atendimento
  const [searchMode, setSearchMode] = useState<'doctor' | 'specialty'>('doctor');
  const [doctorSearchTerm, setDoctorSearchTerm] = useState('');
  const [specialtySearchTerm, setSpecialtySearchTerm] = useState('');

  const [selectedPartner, setSelectedPartner] = useState<Partner | null>(null);
  // Suporte a múltiplos exames e procedimentos da mesma clínica/parceiro
  const [selectedSpecialties, setSelectedSpecialties] = useState<PartnerSpecialtyPrice[]>([]);

  // 3. Opções
  const [notes, setNotes] = useState('');

  // 4. Modais
  const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState(false);
  const [supervisorApproval, setSupervisorApproval] = useState<{
    authorizedByUserId: string;
    authorizedByUserName: string;
    authorizedAt: string;
    overrideJustification: string;
  } | null>(null);

  // Modal de Confirmação antes de emitir a guia
  const [isConfirmEmitModalOpen, setIsConfirmEmitModalOpen] = useState(false);

  // Modal de Exibição do QR Code Pix após a emissão
  const [pixModalGuide, setPixModalGuide] = useState<MedicalGuide | null>(null);
  const [pixCopied, setPixCopied] = useState(false);

  // Modal de Impressão A4
  const [guideForPrint, setGuideForPrint] = useState<MedicalGuide | null>(null);

  // Modal de Recibo
  const [receiptData, setReceiptData] = useState<PaymentReceiptData | null>(null);

  // Modal de Auditoria Gerencial
  const [selectedGuideForAudit, setSelectedGuideForAudit] = useState<MedicalGuide | null>(null);

  // Modal de Confirmação de baixa / pagamento manual
  const [guideToSettle, setGuideToSettle] = useState<MedicalGuide | null>(null);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('pix');
  const [settleDateTime, setSettleDateTime] = useState<string>('');
  const [settleOperatorId, setSettleOperatorId] = useState<string>('');
  const [isSettling, setIsSettling] = useState(false);

  const isAdmin = currentUser?.role === 'admin';

  // Filtros do Histórico
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'pending' | 'paid'>('all');

  // --- Verificação de Débitos do Cliente Selecionado ---
  const todayIso = getCurrentDateIsoBR();
  const overdueInvoices = useMemo(() => {
    if (!selectedClient || selectedClient.status === 'cancelled' || selectedClient.clientType === 'particular') {
      return [];
    }
    return invoices.filter(
      (inv) => inv.clientId === selectedClient.id && isInvoiceOverdue(inv, todayIso)
    );
  }, [selectedClient, invoices, todayIso]);

  const hasOverdueDebt = overdueInvoices.length > 0;
  const totalDebtAmount = useMemo(
    () => overdueInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0),
    [overdueInvoices]
  );

  // Lista de pacientes elegíveis pela busca (estritamente isolados por modalidade)
  const filteredPatients = useMemo(() => {
    const term = patientSearchTerm.trim().toLowerCase();
    if (!term || term.length < 2) return [];

    const matches: { client: Client; dependent?: Dependent }[] = [];
    for (const c of clients) {
      // Regra estrita: conveniados só veem conveniados, particulares só veem particulares
      const isParticular = c.clientType === 'particular';
      if (clientType === 'conveniado' && isParticular) continue;
      if (clientType === 'particular' && !isParticular) continue;

      const codeMatch = c.clientCode ? c.clientCode.toLowerCase().includes(term) : false;
      const cardMatch = c.cardNumber ? c.cardNumber.toLowerCase().includes(term) : false;

      if (c.name.toLowerCase().includes(term) || c.cpf.includes(term) || cardMatch || codeMatch) {
        matches.push({ client: c });
      }
      if (c.dependents) {
        for (const d of c.dependents) {
          const depCardMatch = d.cardNumber ? d.cardNumber.toLowerCase().includes(term) : false;
          if (d.name.toLowerCase().includes(term) || d.cpf.includes(term) || depCardMatch) {
            matches.push({ client: c, dependent: d });
          }
        }
      }
    }
    return matches.slice(0, 8);
  }, [clients, patientSearchTerm, clientType]);

  // Lista de todos os serviços/especialidades agrupadas da rede
  const allNetworkSpecialties = useMemo(() => {
    const map = new Map<
      string,
      { name: string; category: string; partners: { partner: Partner; spec: PartnerSpecialtyPrice }[] }
    >();

    for (const p of partners) {
      if (p.active === false || !p.specialties) continue;
      for (const sp of p.specialties) {
        const key = sp.name.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, { name: sp.name, category: sp.category, partners: [] });
        }
        map.get(key)!.partners.push({ partner: p, spec: sp });
      }
    }
    return Array.from(map.values());
  }, [partners]);

  const filteredSpecialtiesList = useMemo(() => {
    const term = specialtySearchTerm.trim().toLowerCase();
    if (!term) return allNetworkSpecialties;
    return allNetworkSpecialties.filter((s) => s.name.toLowerCase().includes(term));
  }, [allNetworkSpecialties, specialtySearchTerm]);

  const filteredDoctorsList = useMemo(() => {
    const term = doctorSearchTerm.trim().toLowerCase();
    return partners.filter(
      (p) =>
        p.active !== false &&
        (p.name.toLowerCase().includes(term) ||
          p.city.toLowerCase().includes(term) ||
          p.address.toLowerCase().includes(term))
    );
  }, [partners, doctorSearchTerm]);

  // Dados do paciente atendido
  const patientData = useMemo(() => {
    if (!selectedClient) return null;
    if (selectedPatientType === 'titular') {
      return {
        name: selectedClient.name,
        cpf: selectedClient.cpf,
        role: 'Titular' as const,
        cardNumber: clientType === 'conveniado' ? selectedClient.cardNumber : 'PARTICULAR / AVULSO',
      };
    }
    const dep = selectedClient.dependents?.find((d) => d.id === selectedPatientType);
    if (dep) {
      return {
        name: dep.name,
        cpf: dep.cpf,
        role: 'Dependente' as const,
        cardNumber: clientType === 'conveniado' ? dep.cardNumber : 'PARTICULAR / AVULSO',
      };
    }
    return {
      name: selectedClient.name,
      cpf: selectedClient.cpf,
      role: 'Titular' as const,
      cardNumber: clientType === 'conveniado' ? selectedClient.cardNumber : 'PARTICULAR / AVULSO',
    };
  }, [selectedClient, selectedPatientType, clientType]);

  // Preço calculado somando todos os procedimentos selecionados
  const pricing = useMemo(() => {
    if (selectedSpecialties.length === 0) {
      return { costPrice: 0, privatePrice: 0, chargedAmount: 0, savings: 0 };
    }
    const totalCost = selectedSpecialties.reduce((sum, s) => sum + (s.costPrice || 0), 0);
    const totalPrivate = selectedSpecialties.reduce((sum, s) => sum + (s.privatePrice || 0), 0);
    const totalMember = selectedSpecialties.reduce((sum, s) => sum + (s.memberPrice || 0), 0);

    if (clientType === 'conveniado') {
      return {
        costPrice: totalCost,
        privatePrice: totalPrivate,
        chargedAmount: totalMember,
        savings: Math.max(0, totalPrivate - totalMember),
      };
    }
    return {
      costPrice: totalCost,
      privatePrice: totalPrivate,
      chargedAmount: totalPrivate,
      savings: 0,
    };
  }, [selectedSpecialties, clientType]);

  // Handler de Seleção de Paciente
  const handleSelectPatient = (c: Client, d?: Dependent) => {
    setSelectedClient(c);
    if (d) {
      setSelectedPatientType(d.id);
    } else {
      setSelectedPatientType('titular');
    }
    setPatientSearchTerm('');
    setSupervisorApproval(null);
  };

  // Toggle de seleção de exames/procedimentos
  const handleToggleSpecialty = (spec: PartnerSpecialtyPrice) => {
    setSelectedSpecialties((prev) => {
      const exists = prev.some((s) => s.id === spec.id);
      if (exists) {
        return prev.filter((s) => s.id !== spec.id);
      } else {
        return [...prev, spec];
      }
    });
  };

  // Selecionar todos os procedimentos do parceiro atual
  const handleSelectAllPartnerSpecialties = () => {
    if (selectedPartner?.specialties) {
      setSelectedSpecialties(selectedPartner.specialties);
    }
  };

  // Limpar exames selecionados
  const handleClearSpecialties = () => {
    setSelectedSpecialties([]);
  };

  // Clique no botão "Emitir e Imprimir Guia A4": Valida e abre a confirmação
  const handlePreIssueClick = () => {
    if (!selectedClient || !patientData || !selectedPartner || selectedSpecialties.length === 0) {
      alert('Por favor, selecione o paciente, o prestador credenciado e ao menos um procedimento ou exame.');
      return;
    }

    if (hasOverdueDebt && !supervisorApproval) {
      setIsSupervisorModalOpen(true);
      return;
    }

    // Abre modal de confirmação antes de emitir
    setIsConfirmEmitModalOpen(true);
  };

  // Executa a Emissão da Guia após a confirmação do operador
  const handleExecuteIssueGuide = async () => {
    if (!selectedClient || !patientData || !selectedPartner || selectedSpecialties.length === 0) {
      return;
    }

    const guideId = `gui_${Date.now()}`;
    const guideNumber = generateGuideNumber();
    const issuedAt = getCurrentDateTimeBR();

    // Data de validade (30 dias)
    const validDate = new Date();
    validDate.setDate(validDate.getDate() + 30);
    const validUntil = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(validDate);

    const invoiceId = `inv_gui_${guideId}`;
    const clientCode = selectedClient.clientCode || getClientCode(selectedClient);
    const boletoCode = generateBoletoCode(clientCode, guideId);

    const pixPayload = generatePixCode(
      invoiceId,
      pricing.chargedAmount,
      clientCode,
      settings,
      boletoCode
    );

    // Mapeamento dos itens individuais da guia
    const guideItems: MedicalGuideItem[] = selectedSpecialties.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      costPrice: s.costPrice,
      privatePrice: s.privatePrice,
      memberPrice: s.memberPrice,
    }));

    const combinedSpecialtyNames = selectedSpecialties.map((s) => s.name).join(' + ');
    const primaryCategory = selectedSpecialties[0]?.category || 'consultation';

    // Criação da Fatura Vinculada no Financeiro com Status 'pending' (A pagar)
    const linkedInvoice: Invoice = {
      id: invoiceId,
      boletoCode,
      clientId: selectedClient.id,
      clientName: selectedClient.name,
      clientCpf: selectedClient.cpf,
      clientPhone: selectedClient.phone,
      referenceMonth: `Guia ${guideNumber}`,
      dueDate: todayIso,
      baseAmount: pricing.chargedAmount,
      dependentsCount: 0,
      chargeableDependentsCount: 0,
      exemptDependentsCount: 0,
      dependentsAmount: 0,
      totalAmount: pricing.chargedAmount,
      status: 'pending', // Status 'A pagar'
      paymentMethod: 'pix',
      pixCode: pixPayload,
      guideId: guideId,
    };

    // Criação da Guia com Status 'pending' (A pagar)
    const newGuide: MedicalGuide = {
      id: guideId,
      guideNumber,
      clientId: selectedClient.id,
      clientName: selectedClient.name,
      patientName: patientData.name,
      patientRole: patientData.role,
      patientCpf: patientData.cpf,
      cardNumber: patientData.cardNumber,
      isMember: clientType === 'conveniado',
      partnerId: selectedPartner.id,
      partnerName: selectedPartner.name,
      partnerAddress: selectedPartner.address,
      partnerPhone: selectedPartner.phone,
      specialtyId: selectedSpecialties.map((s) => s.id).join(','),
      specialtyName: combinedSpecialtyNames,
      category: primaryCategory,
      costPrice: pricing.costPrice,
      privatePrice: pricing.privatePrice,
      chargedAmount: pricing.chargedAmount,
      savings: pricing.savings,
      items: guideItems,
      invoiceId,
      paymentStatus: 'pending', // Status 'A pagar' conforme solicitado
      paymentMethod: 'pix',
      issuedAt,
      validUntil,
      hasOverdueAlert: hasOverdueDebt,
      authorizedByUserId: supervisorApproval?.authorizedByUserId,
      authorizedByUserName: supervisorApproval?.authorizedByUserName,
      authorizedAt: supervisorApproval?.authorizedAt,
      overrideJustification: supervisorApproval?.overrideJustification,
      status: 'active',
      notes: notes.trim() || undefined,
    };

    const updatedGuides = [newGuide, ...guides];
    const updatedInvoices = [linkedInvoice, ...invoices];

    onUpdateGuides(updatedGuides);
    onUpdateInvoices(updatedInvoices);

    saveMedicalGuideApi(newGuide, linkedInvoice);

    showToast(`Guia ${guideNumber} emitida com sucesso! Status: A pagar.`);

    // Fecha modal de confirmação
    setIsConfirmEmitModalOpen(false);

    // Reseta formulário de emissão
    setSelectedSpecialties([]);
    setNotes('');

    // Abre o modal de QR Code Pix para pagamento imediato
    setPixModalGuide(newGuide);
  };

  // Abre modal de confirmação de baixa manual
  const handleOpenSettleConfirmation = (guide: MedicalGuide) => {
    setGuideToSettle(guide);
    setSettleMethod(guide.paymentMethod || 'pix');
    setSettleDateTime(getLocalDateTimeInputValue());
    setSettleOperatorId(currentUser?.id || '');
  };

  // Executa a baixa com confirmação e registro do operador
  const handleConfirmSettle = async () => {
    if (!guideToSettle) return;
    setIsSettling(true);

    const paidAt = formatInputDateTimeToBR(settleDateTime);
    const selectedUser = users?.find((u) => u.id === settleOperatorId);
    const finalOperatorId = isAdmin && selectedUser ? selectedUser.id : (currentUser?.id || 'usr_operador');
    const finalOperatorName = isAdmin && selectedUser ? selectedUser.name : (currentUser?.name || 'Operador BeneSaúde');

    const updatedGuide: MedicalGuide = {
      ...guideToSettle,
      paymentStatus: 'paid',
      paymentMethod: settleMethod,
      paidAt,
      receivedByUserId: finalOperatorId,
      receivedByUserName: finalOperatorName,
    };

    const updatedGuides = guides.map((g) => (g.id === guideToSettle.id ? updatedGuide : g));
    onUpdateGuides(updatedGuides);
    updateMedicalGuideApi(updatedGuide);

    // Atualiza fatura vinculada se houver
    if (guideToSettle.invoiceId) {
      const updatedInvoices = invoices.map((inv) =>
        inv.id === guideToSettle.invoiceId
          ? {
              ...inv,
              status: 'paid' as const,
              paymentMethod: settleMethod,
              paidAt,
              receivedByUserId: finalOperatorId,
              receivedByUserName: finalOperatorName,
            }
          : inv
      );
      onUpdateInvoices(updatedInvoices);
      settleInvoiceApi(guideToSettle.invoiceId, {
        paidAt,
        paymentMethod: settleMethod,
        receivedByUserId: finalOperatorId,
        receivedByUserName: finalOperatorName,
      });
    }

    showToast(`Baixa da Guia ${guideToSettle.guideNumber} confirmada com sucesso!`);

    // Abre recibo com opção de térmica ou A4
    setReceiptData({
      receiptNumber: `REC-${guideToSettle.guideNumber.replace('GUA-', '')}`,
      clientName: guideToSettle.clientName,
      clientCpf: guideToSettle.patientCpf,
      description: `Guia de Atendimento Médico Nº ${guideToSettle.guideNumber}`,
      partnerName: guideToSettle.partnerName,
      specialtyName: guideToSettle.specialtyName,
      amount: guideToSettle.chargedAmount,
      paymentMethod:
        settleMethod === 'pix'
          ? 'Pix'
          : settleMethod === 'cash'
          ? 'Dinheiro'
          : settleMethod === 'credit_card'
          ? 'Cartão de Crédito'
          : 'Boleto Bancário',
      paidAt,
      receivedByUserName: finalOperatorName,
    });

    setIsSettling(false);
    setGuideToSettle(null);
  };

  // Copia código Pix para a área de transferência
  const handleCopyPix = (pixCode: string) => {
    navigator.clipboard.writeText(pixCode);
    setPixCopied(true);
    setTimeout(() => setPixCopied(false), 2500);
  };

  // Filtros de histórico
  const filteredGuidesHistory = useMemo(() => {
    return guides.filter((g) => {
      const term = historySearch.toLowerCase();
      const matchesSearch =
        !term ||
        g.guideNumber.toLowerCase().includes(term) ||
        g.patientName.toLowerCase().includes(term) ||
        g.partnerName.toLowerCase().includes(term) ||
        g.specialtyName.toLowerCase().includes(term);

      const matchesStatus =
        historyStatusFilter === 'all' || g.paymentStatus === historyStatusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [guides, historySearch, historyStatusFilter]);

  return (
    <div className="space-y-6">
      {/* Topo e Abas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Stethoscope className="w-6 h-6 text-sky-600" />
            <span>Guias de Autorização de Atendimento</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Emissão de guias médicas com QR Code Pix para consultas e exames na rede credenciada.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('emitir')}
            className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              activeTab === 'emitir'
                ? 'bg-white text-sky-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Emitir Nova Guia
          </button>
          <button
            onClick={() => setActiveTab('historico')}
            className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'historico'
                ? 'bg-white text-sky-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Histórico Emitido ({guides.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'emitir' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Coluna 1 & 2: Fluxo de Emissão */}
          <div className="lg:col-span-2 space-y-6">
            {/* ETAPA 1: Identificação do Paciente */}
            <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center">
                    1
                  </span>
                  <h3 className="font-bold text-slate-900 text-sm">
                    {clientType === 'conveniado'
                      ? 'Consultar Conveniado ou Dependente'
                      : 'Consultar Cliente Particular (Avulso)'}
                  </h3>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="clientType"
                      checked={clientType === 'conveniado'}
                      onChange={() => {
                        setClientType('conveniado');
                        setSelectedClient(null);
                        setSelectedPatientType('titular');
                        setPatientSearchTerm('');
                        setSupervisorApproval(null);
                      }}
                      className="text-sky-600"
                    />
                    <span className="font-semibold text-slate-800">Conveniado</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer ml-2">
                    <input
                      type="radio"
                      name="clientType"
                      checked={clientType === 'particular'}
                      onChange={() => {
                        setClientType('particular');
                        setSelectedClient(null);
                        setSelectedPatientType('titular');
                        setPatientSearchTerm('');
                        setSupervisorApproval(null);
                      }}
                      className="text-sky-600"
                    />
                    <span className="font-semibold text-slate-800">Cliente Particular</span>
                  </label>
                </div>
              </div>

              {/* Campo de Busca de Paciente */}
              <div className="relative">
                <input
                  type="text"
                  placeholder={
                    clientType === 'conveniado'
                      ? 'Digite o nome, CPF ou carteirinha do conveniado/dependente...'
                      : 'Digite o nome, CPF ou código ID do cliente particular...'
                  }
                  value={patientSearchTerm}
                  onChange={(e) => setPatientSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 text-xs text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />

                {/* Dropdown de resultados */}
                {filteredPatients.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    {filteredPatients.map(({ client, dependent }, idx) => (
                      <button
                        key={`${client.id}_${dependent?.id || 'titular'}_${idx}`}
                        type="button"
                        onClick={() => handleSelectPatient(client, dependent)}
                        className="w-full px-4 py-2.5 text-left text-xs hover:bg-sky-50 transition-colors flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{dependent ? dependent.name : client.name}</span>
                            <span className="text-[10px] font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">
                              {dependent
                                ? `Dependente (${formatRelationshipBR(dependent.relationship)})`
                                : 'Titular'}
                            </span>
                            {client.clientType === 'particular' ? (
                              <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                Particular
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-sky-800 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">
                                Conveniado
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            CPF: {formatCPF(dependent ? dependent.cpf : client.cpf)} • {client.clientType === 'particular' ? `Código: ${client.clientCode || 'Avulso'}` : `Cartão: ${dependent ? dependent.cardNumber : client.cardNumber}`}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-400" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Paciente Selecionado */}
              {selectedClient ? (
                <div className={`p-4 rounded-xl border space-y-3 ${
                  selectedClient.clientType === 'particular'
                    ? 'bg-amber-50/50 border-amber-200'
                    : 'bg-sky-50/60 border-sky-200'
                }`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] uppercase font-bold block ${
                          selectedClient.clientType === 'particular' ? 'text-amber-700' : 'text-sky-700'
                        }`}>
                          Paciente Selecionado
                        </span>
                        {selectedClient.clientType === 'particular' ? (
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                            Cliente Particular (Avulso)
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-sky-800 bg-sky-100 px-2 py-0.5 rounded-full border border-sky-300">
                            Conveniado
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 mt-0.5">
                        {patientData?.name}
                      </h4>
                      <p className="text-xs text-slate-600 font-mono mt-0.5">
                        CPF: {formatCPF(patientData?.cpf || '')} • {selectedClient.clientType === 'particular' ? `Código ID: ${patientData?.cardNumber || selectedClient.clientCode}` : `Carteirinha: ${patientData?.cardNumber}`}
                        {selectedClient.membershipDate && (
                          <span className="ml-2 text-slate-500 font-sans font-normal">
                            (Adesão: {selectedClient.membershipDate})
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClient(null);
                        setSupervisorApproval(null);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      Trocar Paciente
                    </button>
                  </div>

                  {/* Se for titular e tiver dependentes, permite trocar entre eles */}
                  {selectedClient.dependents && selectedClient.dependents.length > 0 && (
                    <div className="pt-2 border-t border-sky-200/60">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Quem será atendido nesta consulta/exame?
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedPatientType('titular')}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                            selectedPatientType === 'titular'
                              ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          Titular: {selectedClient.name.split(' ')[0]}
                        </button>
                        {selectedClient.dependents.map((dep) => (
                          <button
                            key={dep.id}
                            type="button"
                            onClick={() => setSelectedPatientType(dep.id)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                              selectedPatientType === dep.id
                                ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {dep.name} ({formatRelationshipBR(dep.relationship)})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ALERTA DE DÉBITOS / INADIMPLÊNCIA */}
                  {hasOverdueDebt && (
                    <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl space-y-2 text-xs animate-in fade-in">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-rose-900">
                          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                          <span>Atenção: Cliente com {overdueInvoices.length} parcela(s) em atraso!</span>
                        </div>
                        <span className="font-mono font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded">
                          Total Débito: {formatCurrency(totalDebtAmount)}
                        </span>
                      </div>

                      <div className="text-[11px] text-rose-800 space-y-1 pl-7">
                        {overdueInvoices.map((inv) => (
                          <div key={inv.id} className="flex justify-between font-mono">
                            <span>Mensalidade Ref. {inv.referenceMonth} (Venc: {formatDateBR(inv.dueDate)})</span>
                            <span className="font-bold">{formatCurrency(inv.totalAmount)}</span>
                          </div>
                        ))}
                      </div>

                      {supervisorApproval ? (
                        <div className="mt-2 p-2.5 bg-emerald-50 border border-emerald-300 rounded-lg flex items-center justify-between text-emerald-950 font-medium">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>
                              Liberação autorizada pelo supervisor:{' '}
                              <strong>{supervisorApproval.authorizedByUserName}</strong>
                            </span>
                          </div>
                          <span className="text-[10px] text-emerald-800 font-mono">
                            ({formatDateTimeBR(supervisorApproval.authorizedAt)})
                          </span>
                        </div>
                      ) : (
                        <div className="mt-2 pt-2 border-t border-rose-200 flex items-center justify-between">
                          <span className="text-[11px] text-rose-700">
                            Emissão bloqueada conforme regras de inadimplência.
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsSupervisorModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs rounded-lg shadow-xs transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Liberar com Senha de Supervisor</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 border border-dashed border-slate-200 rounded-xl text-center text-slate-400 text-xs">
                  Nenhum paciente selecionado. Busque pelo nome ou CPF acima.
                </div>
              )}
            </div>

            {/* ETAPA 2: Busca Bidirecional (Por Médico OU Por Especialidade) com Seleção Múltipla de Exames */}
            <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center">
                    2
                  </span>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Localizar Serviços & Prestador
                  </h3>
                </div>

                {/* Seletor do Modo de Busca */}
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMode('doctor');
                    }}
                    className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      searchMode === 'doctor'
                        ? 'bg-white text-sky-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Buscar por Médico / Clínica</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMode('specialty');
                    }}
                    className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      searchMode === 'specialty'
                        ? 'bg-white text-sky-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>Buscar por Especialidade</span>
                  </button>
                </div>
              </div>

              {/* MODO A: Buscar por Médico / Clínica */}
              {searchMode === 'doctor' ? (
                <div className="space-y-3">
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Filtrar médico ou clínica pelo nome ou cidade..."
                      value={doctorSearchTerm}
                      onChange={(e) => setDoctorSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-56 overflow-y-auto pr-1">
                    {filteredDoctorsList.map((partner) => {
                      const isPartnerSelected = selectedPartner?.id === partner.id;
                      return (
                        <div
                          key={partner.id}
                          onClick={() => {
                            if (selectedPartner?.id !== partner.id) {
                              setSelectedPartner(partner);
                              setSelectedSpecialties([]);
                            }
                          }}
                          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isPartnerSelected
                              ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20'
                              : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="font-bold text-xs text-slate-900">{partner.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {partner.address} • {partner.city}
                          </div>
                          <div className="text-[10px] text-sky-700 font-semibold mt-1">
                            {partner.specialties?.length || 1} procedimento(s) atendido(s)
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Especialidades e Exames do Prestador Selecionado com Seleção Múltipla */}
                  {selectedPartner && (
                    <div className="mt-4 pt-4 border-t border-slate-200 space-y-3 animate-in fade-in duration-200">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                            <Layers className="w-4 h-4 text-sky-600" />
                            <span>Procedimentos disponíveis em {selectedPartner.name}:</span>
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Você pode marcar <strong>um ou mais exames</strong> para serem gerados em uma única guia.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSelectAllPartnerSpecialties}
                            className="text-[11px] text-sky-700 hover:text-sky-900 font-semibold cursor-pointer"
                          >
                            Marcar Todos
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={handleClearSpecialties}
                            className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            Limpar
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto pr-1">
                        {selectedPartner.specialties?.map((spec) => {
                          const isChecked = selectedSpecialties.some((s) => s.id === spec.id);
                          return (
                            <div
                              key={spec.id}
                              onClick={() => handleToggleSpecialty(spec)}
                              className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                                isChecked
                                  ? 'border-sky-600 bg-sky-50/80 ring-2 ring-sky-600/20'
                                  : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                                    isChecked
                                      ? 'bg-sky-600 border-sky-600 text-white'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </div>
                                <div>
                                  <div className="font-bold text-xs text-slate-900">{spec.name}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {formatCategoryBR(spec.category)}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right">
                                <div className="text-xs font-bold text-sky-950 font-mono">
                                  {clientType === 'conveniado'
                                    ? formatCurrency(spec.memberPrice)
                                    : formatCurrency(spec.privatePrice)}
                                </div>
                                <div className="text-[10px] text-slate-400 line-through">
                                  Particular: {formatCurrency(spec.privatePrice)}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* MODO B: Buscar por Especialidade / Exame */
                <div className="space-y-3">
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Pesquisar especialidade ou exame (ex: Cardiologia, Hemograma, Ultrassom, Oftalmologia)..."
                      value={specialtySearchTerm}
                      onChange={(e) => setSpecialtySearchTerm(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  </div>

                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {filteredSpecialtiesList.map((item, idx) => (
                      <div key={idx} className="border border-slate-200 rounded-xl p-3 bg-white space-y-2">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                          <div>
                            <span className="font-bold text-xs text-slate-900">{item.name}</span>
                            <span className="ml-2 text-[10px] text-slate-500 font-medium">
                              {formatCategoryBR(item.category)}
                            </span>
                          </div>
                          <span className="text-[10px] text-sky-700 font-semibold bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                            {item.partners.length} credenciado(s)
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-1.5">
                          {item.partners.map(({ partner, spec }) => {
                            const isSamePartner = selectedPartner?.id === partner.id;
                            const isChecked = selectedSpecialties.some((s) => s.id === spec.id);

                            return (
                              <div
                                key={`${partner.id}_${spec.id}`}
                                onClick={() => {
                                  if (selectedPartner?.id !== partner.id) {
                                    setSelectedPartner(partner);
                                    setSelectedSpecialties([spec]);
                                  } else {
                                    handleToggleSpecialty(spec);
                                  }
                                }}
                                className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between ${
                                  isChecked && isSamePartner
                                    ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-600/20'
                                    : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-center gap-2.5">
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                                      isChecked && isSamePartner
                                        ? 'bg-sky-600 border-sky-600 text-white'
                                        : 'border-slate-300 bg-white'
                                    }`}
                                  >
                                    {isChecked && isSamePartner && <Check className="w-3 h-3 stroke-[3]" />}
                                  </div>
                                  <div>
                                    <div className="font-bold text-[11px] text-slate-900">{partner.name}</div>
                                    <div className="text-[10px] text-slate-500">
                                      {partner.city} • Fone: {partner.phone || '-'}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-xs font-bold font-mono text-emerald-800">
                                    {clientType === 'conveniado'
                                      ? formatCurrency(spec.memberPrice)
                                      : formatCurrency(spec.privatePrice)}
                                  </div>
                                  <div className="text-[10px] text-slate-400 line-through">
                                    Particular: {formatCurrency(spec.privatePrice)}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ETAPA 3: Observações de Encaminhamento */}
            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Observações Clínicas / Recomendações de Encaminhamento (opcional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Trazer exames laboratoriais anteriores; Paciente encaminhado para avaliação pré-operatória em jejum de 12 horas..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Coluna 3: Resumo Financeiro & Ação de Emissão */}
          <div className="space-y-5">
            <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-4 sticky top-20">
              <div className="border-b border-slate-100 pb-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Resumo da Guia Médica
                  </span>
                  {selectedSpecialties.length > 0 && (
                    <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full border border-sky-200">
                      {selectedSpecialties.length} item(ns)
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-1 line-clamp-2">
                  {selectedSpecialties.length > 0
                    ? selectedSpecialties.map((s) => s.name).join(' + ')
                    : 'Nenhum serviço selecionado'}
                </h3>
              </div>

              {/* Detalhes do Prestador e Paciente */}
              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span className="text-slate-400">Paciente:</span>
                  <span className="font-bold text-slate-900 truncate max-w-[170px]">
                    {patientData ? patientData.name : 'Não selecionado'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Prestador:</span>
                  <span className="font-bold text-slate-900 truncate max-w-[170px]">
                    {selectedPartner ? selectedPartner.name : 'Não selecionado'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Tabela Aplicada:</span>
                  <span className="font-semibold text-sky-800">
                    {clientType === 'conveniado' ? 'Conveniado BeneSaúde' : 'Particular Avulso'}
                  </span>
                </div>
              </div>

              {/* Lista compacta de exames selecionados com remoção rápida */}
              {selectedSpecialties.length > 0 && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Procedimentos / Exames na Guia:
                  </span>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {selectedSpecialties.map((sp) => (
                      <div
                        key={sp.id}
                        className="flex items-center justify-between text-[11px] bg-white p-1.5 rounded border border-slate-200"
                      >
                        <span className="font-medium text-slate-800 truncate max-w-[140px]">
                          {sp.name}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {formatCurrency(clientType === 'conveniado' ? sp.memberPrice : sp.privatePrice)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleSpecialty(sp)}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remover este item"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Valores da Guia */}
              <div className="p-4 bg-sky-50/50 border border-sky-100 rounded-xl space-y-2">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Preço Balcão Particular:</span>
                  <span className="font-mono">{formatCurrency(pricing.privatePrice)}</span>
                </div>

                <div className="pt-2 border-t border-sky-200/60 flex justify-between items-baseline">
                  <span className="text-xs font-bold text-slate-800">Valor Total a Pagar:</span>
                  <span className="text-xl font-black font-mono text-slate-950">
                    {formatCurrency(pricing.chargedAmount)}
                  </span>
                </div>
              </div>

              {/* Caixa Informativa do Fluxo de Pagamento Pix & Status */}
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-amber-950">
                  <QrCode className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Cobrança Pix Integrada • Status: A Pagar</span>
                </div>
                <p className="text-[11px] text-amber-900">
                  A guia será emitida com status <strong>A pagar</strong> e enviada para o Financeiro. O código <strong>QR Code Pix</strong> será exibido na tela para recebimento, devendo a baixa manual ser realizada após a confirmação do pagamento.
                </p>
              </div>

              {/* Botão de Ação: Dispara Confirmação Prévia */}
              <button
                type="button"
                onClick={handlePreIssueClick}
                disabled={!selectedClient || !selectedPartner || selectedSpecialties.length === 0}
                className="w-full py-3 px-4 bg-sky-600 hover:bg-sky-700 active:scale-98 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Printer className="w-4 h-4" />
                <span>
                  Gerar Guia
                  {selectedSpecialties.length > 1 ? ` (${selectedSpecialties.length} exames)` : ''}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* ABA 2: Histórico de Guias Emitidas */
        <div className="space-y-4">
          <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="relative flex-1 w-full sm:w-auto">
              <input
                type="text"
                placeholder="Filtrar por código da guia, paciente, médico ou procedimento..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            </div>

            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value as any)}
                className="px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              >
                <option value="all">Todos os Status</option>
                <option value="pending">A pagar (Pendentes)</option>
                <option value="paid">Pagas / Baixadas</option>
              </select>
            </div>
          </div>

          {filteredGuidesHistory.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs">
              Nenhuma guia médica encontrada com os filtros informados.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 text-[11px] uppercase font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Nº Guia</th>
                      <th className="px-4 py-3">Paciente / Titular</th>
                      <th className="px-4 py-3">Prestador & Especialidade/Exames</th>
                      <th className="px-3 py-3 text-right">Valor</th>
                      <th className="px-3 py-3 text-center">Status Pagto</th>
                      <th className="px-4 py-3">Emissão</th>
                      <th className="px-4 py-3 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredGuidesHistory.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {g.guideNumber}
                          {g.items && g.items.length > 1 && (
                            <span className="ml-1.5 inline-block text-[9px] px-1.5 py-0.5 bg-sky-100 text-sky-900 rounded font-sans font-bold">
                              {g.items.length} exames
                            </span>
                          )}
                          {g.hasOverdueAlert && (
                            <span
                              className="ml-1.5 inline-block text-[9px] px-1.5 py-0.5 bg-amber-100 text-amber-900 rounded font-sans font-bold cursor-help"
                              title="Emitida com autorização de supervisor (cliente possuía débitos)"
                            >
                              Exceção
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{g.patientName}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatRelationshipBR(g.patientRole)} • {formatCPF(g.patientCpf)}
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <div className="font-semibold text-slate-900 truncate" title={g.specialtyName}>
                            {g.specialtyName}
                          </div>
                          <div className="text-[11px] text-slate-500">{g.partnerName}</div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(g.chargedAmount)}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              g.paymentStatus === 'paid'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {g.paymentStatus === 'paid' ? 'Pago' : 'A Pagar'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          <div>{formatDateTimeBR(g.issuedAt)}</div>
                          {g.receivedByUserName && (
                            <div className="text-[10px] text-slate-400">
                              Operador: {g.receivedByUserName.split(' ')[0]}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            {/* Ver QR Code Pix */}
                            {g.paymentStatus === 'pending' && (
                              <button
                                type="button"
                                onClick={() => setPixModalGuide(g)}
                                className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                                title="Ver QR Code Pix para pagamento"
                              >
                                <QrCode className="w-4 h-4" />
                              </button>
                            )}

                            {/* Reimprimir A4 */}
                            <button
                              type="button"
                              onClick={() => setGuideForPrint(g)}
                              className="p-1.5 text-sky-700 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                              title="Reimprimir Guia A4"
                            >
                              <Printer className="w-4 h-4" />
                            </button>

                            {/* Detalhes Gerenciais / Auditoria */}
                            <button
                              type="button"
                              onClick={() => setSelectedGuideForAudit(g)}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                              title="Ver histórico gerencial e autorização"
                            >
                              <Info className="w-4 h-4" />
                            </button>

                            {/* Dar Baixa se Pendente (com confirmação prévia) */}
                            {g.paymentStatus === 'pending' && (
                              <button
                                type="button"
                                onClick={() => handleOpenSettleConfirmation(g)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer shadow-2xs"
                                title="Confirmar pagamento recebido e emitir recibo"
                              >
                                Dar Baixa
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: Confirmação Antes de Emitir a Guia */}
      {isConfirmEmitModalOpen && selectedClient && patientData && selectedPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">
                  Confirmar Emissão da Guia de Atendimento
                </h3>
              </div>
              <button
                onClick={() => setIsConfirmEmitModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Paciente:</span>
                  <span className="font-bold text-slate-900">{patientData.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">CPF:</span>
                  <span className="font-mono text-slate-800">{formatCPF(patientData.cpf)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Titular do Plano:</span>
                  <span className="font-semibold text-slate-800">{selectedClient.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Prestador / Clínica:</span>
                  <span className="font-semibold text-slate-800">{selectedPartner.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Tabela de Preço:</span>
                  <span className="font-semibold text-sky-800">
                    {clientType === 'conveniado' ? 'Conveniado BeneSaúde' : 'Particular Avulso'}
                  </span>
                </div>
              </div>

              {/* Lista dos procedimentos selecionados */}
              <div>
                <span className="font-bold text-slate-800 block mb-1.5">
                  Procedimentos Selecionados ({selectedSpecialties.length}):
                </span>
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {selectedSpecialties.map((sp, idx) => (
                    <div
                      key={sp.id || idx}
                      className="flex items-center justify-between p-2 bg-white rounded-lg border border-slate-200"
                    >
                      <div>
                        <span className="font-bold text-slate-900 block">{sp.name}</span>
                        <span className="text-[10px] text-slate-400">{formatCategoryBR(sp.category)}</span>
                      </div>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(clientType === 'conveniado' ? sp.memberPrice : sp.privatePrice)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-slate-600 block text-[11px]">Valor Total a Pagar</span>
                  <span className="text-lg font-black font-mono text-sky-950">
                    {formatCurrency(pricing.chargedAmount)}
                  </span>
                </div>
              </div>

              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 space-y-1">
                <p>
                  ✓ A guia será gerada com status <strong>A Pagar</strong> e vinculada automaticamente ao módulo de <strong>Cobranças</strong>.
                </p>
                <p>
                  ✓ Na próxima tela será exibido o <strong>QR Code Pix</strong> para recebimento, devendo o atendente dar baixa manual após o pagamento.
                </p>
              </div>
            </div>

            <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsConfirmEmitModalOpen(false)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Voltar / Ajustar
              </button>
              <button
                type="button"
                onClick={handleExecuteIssueGuide}
                className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Confirmar e Gerar Guia Pix</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Exibição do QR Code Pix após a emissão da Guia */}
      {pixModalGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Pagamento Pix • Guia {pixModalGuide.guideNumber}
                  </h3>
                  <p className="text-[10px] text-amber-700 font-bold uppercase">
                    Status: A Pagar (Aguardando Recebimento)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPixModalGuide(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Resumo do Atendimento */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Paciente:</span>
                  <span className="font-bold text-slate-900">{pixModalGuide.patientName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Prestador:</span>
                  <span className="font-semibold text-slate-800">{pixModalGuide.partnerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Procedimento(s):</span>
                  <span className="font-semibold text-slate-800 truncate max-w-[200px]" title={pixModalGuide.specialtyName}>
                    {pixModalGuide.specialtyName}
                  </span>
                </div>
              </div>

              {/* Valor em destaque */}
              <div className="text-center py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl">
                <span className="text-[11px] text-emerald-800 block font-medium">Valor Total a Pagar</span>
                <span className="text-2xl font-black font-mono text-emerald-950">
                  {formatCurrency(pixModalGuide.chargedAmount)}
                </span>
              </div>

              {/* QR Code Pix */}
              <div className="flex flex-col items-center justify-center p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
                {(() => {
                  const clientCode = pixModalGuide.clientId.replace(/\D/g, '') || '1001';
                  const boletoCode = generateBoletoCode(clientCode, pixModalGuide.id);
                  const pixPayload = generatePixCode(
                    pixModalGuide.invoiceId || `inv_gui_${pixModalGuide.id}`,
                    pixModalGuide.chargedAmount,
                    clientCode,
                    settings,
                    boletoCode
                  );

                  return (
                    <>
                      <QRCodeDisplay value={pixPayload} size={180} />
                      <span className="text-[10px] text-slate-500 font-medium mt-2">
                        Aponte a câmera do aplicativo do seu banco para escanear
                      </span>

                      {/* Pix Copia e Cola */}
                      <div className="w-full mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700">
                          Código Pix Copia e Cola:
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            readOnly
                            value={pixPayload}
                            className="flex-1 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 bg-slate-50 border border-slate-300 rounded-lg truncate select-all"
                          />
                          <button
                            type="button"
                            onClick={() => handleCopyPix(pixPayload)}
                            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-lg transition-colors flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {pixCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Copiado!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                Esta guia já consta em <strong>Cobranças & Boletos</strong> com status <strong>A pagar</strong>. O atendente deve efetuar a baixa manual assim que o cliente realizar o pagamento.
              </div>
            </div>

            {/* Ações do Modal */}
            <div className="pt-4 mt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setGuideForPrint(pixModalGuide);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Guia A4</span>
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const guideToPay = pixModalGuide;
                    setPixModalGuide(null);
                    handleOpenSettleConfirmation(guideToPay);
                  }}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Dar Baixa Agora</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPixModalGuide(null)}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Autorização de Supervisor com Senha Pessoal e Seleção do Aprovador */}
      {isSupervisorModalOpen && selectedClient && (
        <SupervisorApprovalModal
          currentUser={currentUser}
          users={users}
          clientName={selectedClient.name}
          overdueCount={overdueInvoices.length}
          totalDebt={totalDebtAmount}
          onClose={() => setIsSupervisorModalOpen(false)}
          onApproved={(approval) => {
            setSupervisorApproval(approval);
            setIsSupervisorModalOpen(false);
            showToast('Autorização do supervisor registrada com sucesso!');
          }}
        />
      )}

      {/* MODAL 4: Impressão Exclusiva da Guia em Formato A4 */}
      {guideForPrint && (
        <MedicalGuidePrintModal
          guide={guideForPrint}
          settings={settings}
          onClose={() => setGuideForPrint(null)}
        />
      )}

      {/* MODAL 5: Recibo de Pagamento com Opção Térmica ou A4 */}
      {receiptData && (
        <PaymentReceiptModal
          receipt={receiptData}
          settings={settings}
          onClose={() => setReceiptData(null)}
        />
      )}

      {/* MODAL 6: Confirmação Antes de Efetuar a Baixa / Pagamento */}
      {guideToSettle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Confirmar Baixa de Pagamento
                </h3>
              </div>
              <button
                onClick={() => setGuideToSettle(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Guia:</span>
                  <span className="font-mono font-bold text-slate-900">{guideToSettle.guideNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Paciente:</span>
                  <span className="font-bold text-slate-900">{guideToSettle.patientName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Prestador:</span>
                  <span className="font-semibold text-slate-800">{guideToSettle.partnerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Procedimento(s):</span>
                  <span className="font-semibold text-slate-800 truncate max-w-[200px]" title={guideToSettle.specialtyName}>
                    {guideToSettle.specialtyName}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                  <span className="font-bold text-slate-700">Valor a Receber:</span>
                  <span className="text-lg font-black font-mono text-emerald-700">
                    {formatCurrency(guideToSettle.chargedAmount)}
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

              {/* Data e Hora da Baixa com ajuste manual */}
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
                onClick={() => setGuideToSettle(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSettling}
                onClick={handleConfirmSettle}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{isSettling ? 'Registrando...' : 'Confirmar Baixa e Recibo'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: Histórico Gerencial Sigiloso da Guia */}
      {selectedGuideForAudit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <h3 className="font-bold text-slate-900 text-sm">
                Histórico e Auditoria Gerencial • Guia {selectedGuideForAudit.guideNumber}
              </h3>
              <button
                onClick={() => setSelectedGuideForAudit(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 text-xs text-slate-700">
              {/* Exibição exclusiva do Custo Repasse Médico para a Gerência */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                    Custo Repasse Médico (Sigiloso)
                  </span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {formatCurrency(selectedGuideForAudit.costPrice)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                    Valor Cobrado do Paciente
                  </span>
                  <span className="font-mono font-bold text-emerald-800 text-sm">
                    {formatCurrency(selectedGuideForAudit.chargedAmount)}
                  </span>
                </div>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">
                  Status do Débito na Emissão
                </span>
                <span className="font-bold text-slate-900">
                  {selectedGuideForAudit.hasOverdueAlert
                    ? 'Cliente com parcelas em atraso (Emissão por Exceção)'
                    : 'Cliente regular / sem pendências'}
                </span>
              </div>

              {selectedGuideForAudit.authorizedByUserName && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-700" />
                    <span>Autorizado pelo Supervisor: {selectedGuideForAudit.authorizedByUserName}</span>
                  </div>
                  <div className="text-[11px] text-amber-800">
                    Data/Hora da Liberação: {formatDateTimeBR(selectedGuideForAudit.authorizedAt)}
                  </div>
                  <div className="text-[11px] text-amber-900 font-medium pt-1">
                    <strong>Justificativa da liberação:</strong>{' '}
                    {selectedGuideForAudit.overrideJustification}
                  </div>
                 
                </div>
              )}

              {selectedGuideForAudit.receivedByUserName && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
                  <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Pagamento Recebido por: {selectedGuideForAudit.receivedByUserName}</span>
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Data/Hora da Baixa: {formatDateTimeBR(selectedGuideForAudit.paidAt || selectedGuideForAudit.issuedAt)}
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Forma de Pagamento:{' '}
                    {selectedGuideForAudit.paymentMethod?.toUpperCase() || 'PIX'}
                  </div>
                </div>
              )}
            </div>
            <div className="pt-4 flex justify-end">
              <button
                onClick={() => setSelectedGuideForAudit(null)}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

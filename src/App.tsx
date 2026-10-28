import React, { useState, useEffect } from 'react';
import {
  Client,
  Invoice,
  BenefitUsage,
  Plan,
  Partner,
  PaymentMethod,
  CompanySettings,
  User,
  MedicalGuide,
} from './types';
import {
  INITIAL_PLANS,
  INITIAL_PARTNERS,
  INITIAL_USERS,
  INITIAL_GUIDES,
  DEFAULT_COMPANY_SETTINGS,
  loadStoredData,
  persistAllData,
  resetStoredData,
  getStoredCurrentUser,
  setStoredCurrentUser,
} from './data/mockData';
import {
  generatePixCode,
  calculateDependentsBilling,
  generateBoletoCode,
  getClientCode,
  getCurrentDateTimeBR,
} from './utils/formatters';

import { TopBar } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { ClientsListView } from './components/ClientsListView';
import { BillingView } from './components/BillingView';
import { CardsGalleryView } from './components/CardsGalleryView';
import { UsageHistoryView } from './components/UsageHistoryView';
import { CadastrosView } from './components/CadastrosView';
import { MedicalGuideView } from './components/MedicalGuideView';

import { NewClientModal } from './components/NewClientModal';
import { NewUsageModal } from './components/NewUsageModal';
import { ClientDetailModal } from './components/ClientDetailModal';
import { DigitalCardModal } from './components/DigitalCardModal';
import { PixBillingModal } from './components/PixBillingModal';
import { BoletoPrintModal } from './components/BoletoPrintModal';
import { PartnerModal } from './components/PartnerModal';
import { PlanModal } from './components/PlanModal';
import { LoginModal } from './components/LoginModal';

import {
  LayoutDashboard, Users, CreditCard, Receipt, Activity,
  RefreshCw, CheckCircle2, ShieldCheck, FolderCog, Stethoscope
} from 'lucide-react';
import {
  loadInitialData,
  fetchDatabaseStatus,
  saveClientApi,
  deleteClientApi,
  saveInvoiceApi,
  saveInvoicesBatchApi,
  settleInvoiceApi,
  saveSettingsApi,
  savePartnerApi,
  deletePartnerApi,
  DatabaseStatus,
} from './services/api';

export default function App() {
  // Estado principal carregado do storage com persistência
  const [data, setData] = useState<{
    clients: Client[];
    invoices: Invoice[];
    usages: BenefitUsage[];
    plans: Plan[];
    partners: Partner[];
    settings?: CompanySettings;
    users?: User[];
    guides?: MedicalGuide[];
  }>(() => loadStoredData());
  const { clients, invoices, usages, plans, partners } = data;
  const users = data.users || INITIAL_USERS;
  const guides = data.guides || INITIAL_GUIDES;

  // Configurações do sistema e dados da empresa
  const [settings, setSettings] = useState<CompanySettings>(
    () => data.settings || DEFAULT_COMPANY_SETTINGS
  );

  // Status da conexão com o banco de dados PostgreSQL
  const [dbStatus, setDbStatus] = useState<DatabaseStatus | null>(null);

  // Sessão do Usuário Logado (RBAC)
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    return getStoredCurrentUser() || INITIAL_USERS[0];
  });
  const [isSwitchUserModalOpen, setIsSwitchUserModalOpen] = useState(false);

  // Navegação
  const [currentTab, setCurrentTab] = useState<string>('dashboard');

  // Modais de Clientes e Faturamento
  const [isNewClientModalOpen, setIsNewClientModalOpen] = useState(false);
  const [isNewUsageModalOpen, setIsNewUsageModalOpen] = useState(false);
  const [selectedClientForDetail, setSelectedClientForDetail] = useState<Client | null>(null);
  const [selectedClientForCard, setSelectedClientForCard] = useState<Client | null>(null);
  const [selectedInvoiceForPix, setSelectedInvoiceForPix] = useState<Invoice | null>(null);
  const [selectedInvoicesForBoletoPrint, setSelectedInvoicesForBoletoPrint] = useState<Invoice[] | null>(null);

  // Modais de Parceiros e Planos
  const [isPartnerModalOpen, setIsPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<Partner | null>(null);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);

  // Toast de feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Carregamento inicial via backend PostgreSQL com fallback
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [status, initData] = await Promise.all([
          fetchDatabaseStatus(),
          loadInitialData(),
        ]);
        if (isMounted) {
          setDbStatus(status);
          if (initData && initData.clients) {
            setData({
              clients: initData.clients,
              invoices: initData.invoices,
              usages: initData.usages,
              plans: initData.plans,
              partners: initData.partners,
              settings: initData.settings,
              users: initData.users && initData.users.length > 0 ? initData.users : INITIAL_USERS,
              guides: initData.guides && initData.guides.length > 0 ? initData.guides : INITIAL_GUIDES,
            });
            if (initData.settings) {
              setSettings(initData.settings);
            }
          }
        }
      } catch (err) {
        console.warn('Erro na carga remota:', err);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleRefreshDbStatus = async () => {
    const s = await fetchDatabaseStatus();
    setDbStatus(s);
  };

  // Persistir no storage local para redundância offline
  useEffect(() => {
    persistAllData(clients, invoices, usages, plans, partners, settings, users, guides);
  }, [clients, invoices, usages, plans, partners, settings, users, guides]);

  // Contagem de inadimplência
  const overdueInvoicesCount = invoices.filter((i: Invoice) => i.status === 'overdue').length;

  // Login & Troca de Operador
  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    setStoredCurrentUser(user);
    setIsSwitchUserModalOpen(false);
    showToast(`Bem-vindo(a), ${user.name}! Sessão iniciada como ${user.role}.`);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setStoredCurrentUser(null);
    showToast('Sessão encerrada com sucesso.');
  };

  // Atualização da lista de guias
  const handleUpdateGuides = (updatedGuides: MedicalGuide[]) => {
    setData((prev) => ({
      ...prev,
      guides: updatedGuides,
    }));
  };

  // Atualização da lista de faturas
  const handleUpdateInvoices = (updatedInvoices: Invoice[]) => {
    setData((prev) => ({
      ...prev,
      invoices: updatedInvoices,
    }));
  };

  // Atualização da lista de usuários
  const handleUpdateUsers = (updatedUsers: User[]) => {
    setData((prev) => ({
      ...prev,
      users: updatedUsers,
    }));
  };

  // Salvar novo cliente
  const handleSaveClient = (newClient: Client) => {
    const plan = plans.find((p: Plan) => p.id === newClient.planId) || plans[0];
    const billing = calculateDependentsBilling(newClient.dependents, plan);
    const totalAmount = plan.basePrice + billing.totalDependentsAmount;

    let clientCode = newClient.clientCode;
    if (!clientCode || !clientCode.trim()) {
      const existingCodes = clients
        .map((c: Client) => parseInt(c.clientCode || '0', 10))
        .filter((n: number) => !isNaN(n) && n >= 1000);
      const nextCodeNum = existingCodes.length > 0 ? Math.max(...existingCodes) + 1 : 1000 + clients.length + 1;
      clientCode = String(nextCodeNum);
    }

    const finalizedClient: Client = {
      ...newClient,
      clientCode,
      cardNumber:
        newClient.clientType === 'particular'
          ? `PART-${clientCode}`
          : newClient.cardNumber,
    };

    // Clientes particulares não geram boletos ou faturas de mensalidade
    if (finalizedClient.clientType === 'particular') {
      setData((prev) => ({
        ...prev,
        clients: [finalizedClient, ...prev.clients],
      }));

      saveClientApi(finalizedClient, true);
      showToast(`Cliente Particular ${finalizedClient.name} cadastrado com sucesso! Sem geração de mensalidades.`);
      setIsNewClientModalOpen(false);
      return;
    }

    const initialInvoiceId = `inv_${Date.now()}`;
    const boletoCode = generateBoletoCode(clientCode, 1);
    const initialInvoice: Invoice = {
      id: initialInvoiceId,
      boletoCode,
      clientId: finalizedClient.id,
      clientName: finalizedClient.name,
      clientCpf: finalizedClient.cpf,
      clientPhone: finalizedClient.phone,
      referenceMonth: 'Adesão',
      dueDate: new Date().toISOString().split('T')[0],
      baseAmount: plan.basePrice,
      dependentsCount: billing.totalCount,
      chargeableDependentsCount: billing.chargeableCount,
      exemptDependentsCount: billing.exemptCount,
      dependentsAmount: billing.totalDependentsAmount,
      totalAmount,
      status: 'pending',
      pixCode: generatePixCode(initialInvoiceId, totalAmount, clientCode, settings, boletoCode),
    };

    setData((prev) => ({
      ...prev,
      clients: [finalizedClient, ...prev.clients],
      invoices: [initialInvoice, ...prev.invoices],
    }));

    saveClientApi(finalizedClient, true);
    saveInvoiceApi(initialInvoice, true);

    showToast(`Cliente Conveniado ${finalizedClient.name} cadastrado com sucesso!`);
    setIsNewClientModalOpen(false);
  };

  const handleUpdateClient = (updatedClient: Client) => {
    setData((prev) => ({
      ...prev,
      clients: prev.clients.map((c: Client) => (c.id === updatedClient.id ? updatedClient : c)),
    }));
    saveClientApi(updatedClient, false);
    showToast(`Dados de ${updatedClient.name} atualizados com sucesso.`);
    setSelectedClientForDetail(null);
  };

  const handleDeleteClient = (clientId: string) => {
    setData((prev) => ({
      ...prev,
      clients: prev.clients.filter((c: Client) => c.id !== clientId),
      invoices: prev.invoices.filter((i: Invoice) => i.clientId !== clientId),
      usages: prev.usages.filter((u: BenefitUsage) => u.clientId !== clientId),
    }));
    deleteClientApi(clientId);
    showToast('Cliente e histórico removidos com sucesso.');
    setSelectedClientForDetail(null);
  };

  const handleSaveUsage = (newUsage: BenefitUsage) => {
    setData((prev) => ({
      ...prev,
      usages: [newUsage, ...prev.usages],
    }));
    showToast(`Benefício registrado! Economia de R$ ${newUsage.savings.toFixed(2)}.`);
    setIsNewUsageModalOpen(false);
  };

  // Liquidação de fatura com registro obrigatório de data/hora GMT-3 e operador
  const handleSettleInvoice = (invoiceId: string, method: PaymentMethod) => {
    const paidAt = getCurrentDateTimeBR();
    const operatorId = currentUser?.id || 'usr_operador';
    const operatorName = currentUser?.name || 'Operador BeneSaúde';

    const targetInvoice = invoices.find((i: Invoice) => i.id === invoiceId);
    const updatedInvoices = invoices.map((inv: Invoice) => {
      if (inv.id === invoiceId) {
        return {
          ...inv,
          status: 'paid' as const,
          paymentMethod: method,
          paidAt,
          receivedByUserId: operatorId,
          receivedByUserName: operatorName,
        };
      }
      return inv;
    });

    const clientStillHasOverdue = updatedInvoices.some(
      (inv: Invoice) => inv.clientId === targetInvoice?.clientId && inv.status === 'overdue'
    );

    const updatedClients = clients.map((c: Client) => {
      if (c.id === targetInvoice?.clientId) {
        return {
          ...c,
          status: clientStillHasOverdue ? ('overdue' as const) : ('active' as const),
        };
      }
      return c;
    });

    setData((prev) => ({
      ...prev,
      invoices: updatedInvoices,
      clients: updatedClients,
    }));

    settleInvoiceApi(invoiceId, {
      paidAt,
      paymentMethod: method,
      receivedByUserId: operatorId,
      receivedByUserName: operatorName,
    });

    showToast(
      !clientStillHasOverdue
        ? `Pagamento confirmado por ${operatorName}! Cartão desbloqueado.`
        : `Pagamento registrado por ${operatorName}.`
    );
  };

  const handleBatchGenerateInvoices = (newInvoices: Invoice[], andPrint: boolean = true) => {
    const existingMap = new Map<string, Invoice>();
    invoices.forEach((inv) => {
      existingMap.set(`${inv.clientId}_${inv.referenceMonth}`, inv);
    });

    const newlyCreated: Invoice[] = [];
    const fullTargetList: Invoice[] = [];

    newInvoices.forEach((candidate) => {
      const key = `${candidate.clientId}_${candidate.referenceMonth}`;
      const existing = existingMap.get(key);
      if (existing) {
        fullTargetList.push(existing);
      } else {
        existingMap.set(key, candidate);
        newlyCreated.push(candidate);
        fullTargetList.push(candidate);
      }
    });

    if (newlyCreated.length > 0) {
      setData((prev) => ({
        ...prev,
        invoices: [...newlyCreated, ...prev.invoices],
      }));
      saveInvoicesBatchApi(newlyCreated);
    }

    if (andPrint && fullTargetList.length > 0) {
      setSelectedInvoicesForBoletoPrint(fullTargetList);
    }

    showToast(
      newlyCreated.length > 0
        ? `${newlyCreated.length} boleto(s) gerado(s) e registrado(s) no sistema!`
        : `${fullTargetList.length} boleto(s) selecionado(s) para impressão!`
    );
  };

  // Gestão de Parceiros Credenciados
  const handleSavePartner = (partnerToSave: Partner) => {
    const exists = partners.some((p: Partner) => p.id === partnerToSave.id);
    let updatedPartners: Partner[];

    if (exists) {
      updatedPartners = partners.map((p: Partner) =>
        p.id === partnerToSave.id ? partnerToSave : p
      );
      showToast(`Parceiro ${partnerToSave.name} atualizado com sucesso!`);
    } else {
      updatedPartners = [partnerToSave, ...partners];
      showToast(`Novo credenciado ${partnerToSave.name} adicionado à rede!`);
    }

    setData((prev) => ({
      ...prev,
      partners: updatedPartners,
    }));
    savePartnerApi(partnerToSave, !exists);
  };

  const handleDeletePartner = (partnerId: string) => {
    const updatedPartners = partners.filter((p: Partner) => p.id !== partnerId);
    setData((prev) => ({
      ...prev,
      partners: updatedPartners,
    }));
    deletePartnerApi(partnerId);
    showToast('Parceiro credenciado removido.');
  };

  // Gestão de Planos
  const handleSavePlan = (planToSave: Plan) => {
    const exists = plans.some((p: Plan) => p.id === planToSave.id);
    let updatedPlans: Plan[];

    if (exists) {
      updatedPlans = plans.map((p: Plan) =>
        p.id === planToSave.id ? planToSave : p
      );
      showToast(`Plano ${planToSave.name} atualizado com sucesso!`);
    } else {
      updatedPlans = [...plans, planToSave];
      showToast(`Novo plano ${planToSave.name} criado e disponível para vendas!`);
    }

    setData((prev) => ({
      ...prev,
      plans: updatedPlans,
    }));
  };

  const handleDeletePlan = (planId: string) => {
    const updatedPlans = plans.filter((p: Plan) => p.id !== planId);
    setData((prev) => ({
      ...prev,
      plans: updatedPlans,
    }));
    showToast('Plano excluído com sucesso.');
  };

  // Gestão das Configurações do Sistema e Empresa
  const handleSaveSettings = (updatedSettings: CompanySettings) => {
    const updatedInvoices = invoices.map((inv: Invoice) => {
      if (inv.status === 'paid') return inv;
      const client = clients.find((c: Client) => c.id === inv.clientId);
      const clientCode = client?.clientCode || getClientCode(inv.clientId);
      const boletoCode = inv.boletoCode || generateBoletoCode(clientCode, inv.id);
      return {
        ...inv,
        boletoCode,
        pixCode: generatePixCode(inv.id, inv.totalAmount, clientCode, updatedSettings, boletoCode),
      };
    });

    setSettings(updatedSettings);
    setData((prev) => ({
      ...prev,
      settings: updatedSettings,
      invoices: updatedInvoices,
    }));
    saveSettingsApi(updatedSettings);
    persistAllData(clients, updatedInvoices, usages, plans, partners, updatedSettings, users, guides);
    showToast('Configurações da empresa e chaves Pix salvas com sucesso!');
  };

  const handleResetSettings = () => {
    if (window.confirm('Deseja restaurar as configurações padrão da empresa e do sistema?')) {
      setSettings(DEFAULT_COMPANY_SETTINGS);
      setData((prev) => ({
        ...prev,
        settings: DEFAULT_COMPANY_SETTINGS,
      }));
      saveSettingsApi(DEFAULT_COMPANY_SETTINGS);
      showToast('Configurações padrão restauradas.');
    }
  };

  const handleResetData = () => {
    if (window.confirm('Atenção: Isso irá restaurar a base de demonstração inicial no navegador. Continuar?')) {
      resetStoredData();
      window.location.reload();
    }
  };

  // Se o operador não estiver logado, exibe tela de login inicial
  if (!currentUser) {
    return (
      <LoginModal
        systemName={settings.systemName}
        logoUrl={settings.logoUrl}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      {/* Toast flutuante de notificação */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl animate-in slide-in-from-bottom-3 duration-200 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Bar Principal com Menus e Operador */}
      <TopBar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        onOpenNewClient={() => setIsNewClientModalOpen(true)}
        overdueCount={overdueInvoicesCount}
        guidesCount={guides.length}
        settings={settings}
        dbConnected={Boolean(dbStatus?.connected)}
        currentUser={currentUser}
        onSwitchUser={() => setIsSwitchUserModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* Sub-header móvel para navegação limpa em telas menores */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto px-4 py-2.5 bg-white border-b border-slate-200">
        <button
          onClick={() => setCurrentTab('dashboard')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            currentTab === 'dashboard' ? 'bg-sky-600 text-white font-semibold' : 'text-slate-600'
          }`}
        >
          Painel
        </button>
        <button
          onClick={() => setCurrentTab('clients')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            currentTab === 'clients' ? 'bg-sky-600 text-white font-semibold' : 'text-slate-600'
          }`}
        >
          Clientes & Família
        </button>
        <button
          onClick={() => setCurrentTab('guides')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer flex items-center gap-1 ${
            currentTab === 'guides' ? 'bg-sky-600 text-white font-semibold' : 'text-slate-600'
          }`}
        >
          <Stethoscope className="w-3.5 h-3.5" />
          <span>Guias de Atendimento</span>
        </button>
        <button
          onClick={() => setCurrentTab('billing')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            currentTab === 'billing' ? 'bg-sky-600 text-white font-semibold' : 'text-slate-600'
          }`}
        >
          Cobranças {overdueInvoicesCount > 0 && `(${overdueInvoicesCount})`}
        </button>
        <button
          onClick={() => setCurrentTab('cards')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            currentTab === 'cards' ? 'bg-sky-600 text-white font-semibold' : 'text-slate-600'
          }`}
        >
          Carteirinhas
        </button>
        <button
          onClick={() => setCurrentTab('cadastros')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            currentTab === 'cadastros' ? 'bg-sky-600 text-white font-semibold' : 'text-slate-600'
          }`}
        >
          Sistema
        </button>
        <button
          onClick={() => setCurrentTab('usages')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            currentTab === 'usages' ? 'bg-sky-600 text-white font-semibold' : 'text-slate-600'
          }`}
        >
          Extrato de Uso
        </button>
      </div>

      {/* Área Central de Conteúdo */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {currentTab === 'dashboard' && (
          <DashboardView
            clients={clients}
            invoices={invoices}
            usages={usages}
            plans={plans}
            settings={settings}
            onSelectTab={setCurrentTab}
            onOpenNewClient={() => setIsNewClientModalOpen(true)}
            onOpenNewUsage={() => setIsNewUsageModalOpen(true)}
            onSelectClient={(c) => setSelectedClientForDetail(c)}
            onOpenPixModal={(inv) => setSelectedInvoiceForPix(inv)}
          />
        )}

        {currentTab === 'clients' && (
          <ClientsListView
            clients={clients}
            plans={plans}
            invoices={invoices}
            onOpenNewClient={() => setIsNewClientModalOpen(true)}
            onSelectClient={(c) => setSelectedClientForDetail(c)}
            onOpenCardModal={(c) => setSelectedClientForCard(c)}
            onOpenPixModal={(inv) => setSelectedInvoiceForPix(inv)}
          />
        )}

        {currentTab === 'guides' && (
          <MedicalGuideView
            clients={clients}
            invoices={invoices}
            partners={partners}
            guides={guides}
            currentUser={currentUser}
            users={users}
            settings={settings}
            onUpdateGuides={handleUpdateGuides}
            onUpdateInvoices={handleUpdateInvoices}
            showToast={showToast}
          />
        )}

        {currentTab === 'billing' && (
          <BillingView
            invoices={invoices}
            clients={clients}
            plans={plans}
            settings={settings}
            currentUser={currentUser}
            onOpenPixModal={(inv) => setSelectedInvoiceForPix(inv)}
            onSettleInvoice={handleSettleInvoice}
            onOpenBoletoPrint={(invs) => setSelectedInvoicesForBoletoPrint(invs)}
            onBatchGenerateInvoices={handleBatchGenerateInvoices}
          />
        )}

        {currentTab === 'cards' && (
          <CardsGalleryView
            clients={clients}
            plans={plans}
            settings={settings}
            onOpenCardModal={(c) => setSelectedClientForCard(c)}
          />
        )}

        {currentTab === 'cadastros' && (
          <CadastrosView
            plans={plans}
            partners={partners}
            clients={clients}
            settings={settings}
            users={users}
            currentUser={currentUser}
            onUpdateUsers={handleUpdateUsers}
            showToast={showToast}
            onSaveSettings={handleSaveSettings}
            onResetSettings={handleResetSettings}
            onOpenNewPlan={() => {
              setEditingPlan(null);
              setIsPlanModalOpen(true);
            }}
            onEditPlan={(plan) => {
              setEditingPlan(plan);
              setIsPlanModalOpen(true);
            }}
            onDeletePlan={handleDeletePlan}
            onOpenNewPartner={() => {
              setEditingPartner(null);
              setIsPartnerModalOpen(true);
            }}
            onEditPartner={(partner) => {
              setEditingPartner(partner);
              setIsPartnerModalOpen(true);
            }}
            onDeletePartner={handleDeletePartner}
            dbStatus={dbStatus}
            onRefreshDbStatus={handleRefreshDbStatus}
          />
        )}

        {currentTab === 'usages' && (
          <UsageHistoryView
            usages={usages}
            partners={partners}
            onOpenNewUsage={() => setIsNewUsageModalOpen(true)}
          />
        )}
      </main>

      {/* Rodapé Limpo e Dinâmico com Dados da Empresa */}
      <footer className="mt-auto border-t border-slate-200 bg-white px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={settings.systemName}
                className="h-5 max-w-[60px] object-contain rounded"
              />
            ) : (
              <ShieldCheck className="w-4 h-4 text-sky-600" />
            )}
            <span>
              {settings.systemName} · {settings.companyName} · CNPJ: {settings.cnpj}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-slate-400">
              Operador: <strong>{currentUser.name}</strong> ({currentUser.role})
            </span>
            <span className="text-slate-300">|</span>
            <button
              onClick={handleResetData}
              className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              title="Restaurar base de testes inicial"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Restaurar Demonstração</span>
            </button>
            <span className="text-slate-300">|</span>
            <span>Atendimento: {settings.whatsapp || settings.phone}</span>
          </div>
        </div>
      </footer>

      {/* MODAIS GLOBAIS */}

      {/* Modal Alternar Operador */}
      {isSwitchUserModalOpen && (
        <LoginModal
          systemName={settings.systemName}
          logoUrl={settings.logoUrl}
          isSwitchUser={true}
          onLoginSuccess={handleLoginSuccess}
          onCancelSwitch={() => setIsSwitchUserModalOpen(false)}
        />
      )}

      {/* Modal 1: Novo Cliente */}
      {isNewClientModalOpen && (
        <NewClientModal
          plans={plans}
          onClose={() => setIsNewClientModalOpen(false)}
          onSaveClient={handleSaveClient}
        />
      )}

      {/* Modal 2: Novo Uso de Benefício */}
      {isNewUsageModalOpen && (
        <NewUsageModal
          clients={clients}
          partners={partners}
          onClose={() => setIsNewUsageModalOpen(false)}
          onSaveUsage={handleSaveUsage}
        />
      )}

      {/* Modal 3: Detalhes do Cliente */}
      {selectedClientForDetail && (
        <ClientDetailModal
          client={selectedClientForDetail}
          plan={plans.find((p: Plan) => p.id === selectedClientForDetail.planId) || plans[0]}
          allPlans={plans}
          invoices={invoices}
          usages={usages}
          settings={settings}
          onClose={() => setSelectedClientForDetail(null)}
          onUpdateClient={handleUpdateClient}
          onDeleteClient={handleDeleteClient}
          onOpenPixModal={(inv) => setSelectedInvoiceForPix(inv)}
          onOpenBoletoPrint={(invs) => setSelectedInvoicesForBoletoPrint(invs)}
          onBatchGenerateInvoices={handleBatchGenerateInvoices}
        />
      )}

      {/* Modal 4: Carteirinha Digital */}
      {selectedClientForCard && (
        <DigitalCardModal
          client={selectedClientForCard}
          plan={plans.find((p: Plan) => p.id === selectedClientForCard.planId) || plans[0]}
          settings={settings}
          onClose={() => setSelectedClientForCard(null)}
          onGoToBilling={() => setCurrentTab('billing')}
        />
      )}

      {/* Modal 5: Cobrança Pix & WhatsApp */}
      {selectedInvoiceForPix && (
        <PixBillingModal
          invoice={selectedInvoiceForPix}
          settings={settings}
          planName={plans.find((p: Plan) => p.id === clients.find((c: Client) => c.id === selectedInvoiceForPix.clientId)?.planId)?.name}
          onClose={() => setSelectedInvoiceForPix(null)}
          onSettleInvoice={handleSettleInvoice}
        />
      )}

      {/* Modal 6: Impressão / Visualização de Boletos com QR Code Pix */}
      {selectedInvoicesForBoletoPrint && (
        <BoletoPrintModal
          invoices={selectedInvoicesForBoletoPrint}
          clients={clients}
          plans={plans}
          settings={settings}
          onClose={() => setSelectedInvoicesForBoletoPrint(null)}
        />
      )}

      {/* Modal 7: Criação/Edição de Parceiro Credenciado */}
      {isPartnerModalOpen && (
        <PartnerModal
          partner={editingPartner}
          onClose={() => {
            setIsPartnerModalOpen(false);
            setEditingPartner(null);
          }}
          onSave={handleSavePartner}
        />
      )}

      {/* Modal 8: Criação/Edição de Plano */}
      {isPlanModalOpen && (
        <PlanModal
          plan={editingPlan}
          onClose={() => {
            setIsPlanModalOpen(false);
            setEditingPlan(null);
          }}
          onSave={handleSavePlan}
        />
      )}
    </div>
  );
}

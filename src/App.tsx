import React, { useState, useEffect, useRef } from "react";
import {
  Client,
  Invoice,
  Plan,
  Partner,
  PaymentMethod,
  CompanySettings,
  User,
  MedicalGuide,
  Dependent,
} from "./types";
import {
  DEFAULT_COMPANY_SETTINGS,
  EMPTY_PRODUCTION_COMPANY_SETTINGS,
  getStoredCurrentUser,
  setStoredCurrentUser,
  purgeLegacyOfflineBusinessData,
} from "./data/mockData";
import { applyDocumentBranding } from "./utils/branding";
import {
  generatePixCode,
  calculateDependentsBilling,
  generateBoletoCode,
  getClientCode,
  getCurrentDateIsoBR,
  formatDateTimeBR,
  isInvoiceOverdue,
  getEffectiveClientStatus,
  syncClientsAndInvoicesStatus,
  calculateOverdueSummary,
  hasUserPermission,
  hasAnyUserPermission,
  getPermittedTabs,
  getFirstPermittedTab,
  canViewDashboard,
  canViewClients,
  canCreateEditClients,
  canDeleteClients,
  canViewBilling,
  canGenerateBilling,
  canAccessGuidesModule,
  canAccessBillingModule,
  canViewCards,
  canViewReports,
  canAccessCashClosing,
  canAccessSystemModule,
  canManageUsers,
  canManagePlans,
  canManagePartners,
  canCreateGuides,
  canViewGuides,
  resolveNavigationTab,
  canSettlePayments,
  formatPaymentMethodLabel,
  formatGuideReceiptNumber,
} from "./utils/formatters";

import { TopBar } from "./components/TopBar";
import { Sidebar } from "./components/Sidebar";
import { DashboardView } from "./components/DashboardView";
import { ClientsListView } from "./components/ClientsListView";
import { BillingView } from "./components/BillingView";
import { CashClosingView } from "./components/CashClosingView";
import { CardsGalleryView } from "./components/CardsGalleryView";
import { CadastrosView } from "./components/CadastrosView";
import { MedicalGuideView } from "./components/MedicalGuideView";
import { UsersManagementView } from "./components/UsersManagementView";
import { PlansView } from "./components/PlansView";
import { PartnersView } from "./components/PartnersView";

import { NewClientModal } from "./components/NewClientModal";
import { ClientDetailModal } from "./components/ClientDetailModal";
import { DigitalCardModal } from "./components/DigitalCardModal";
import { PixBillingModal } from "./components/PixBillingModal";
import { BoletoPrintModal } from "./components/BoletoPrintModal";
import { PartnerModal } from "./components/PartnerModal";
import { PlanModal } from "./components/PlanModal";
import {
  PaymentSettleModal,
  PaymentSettleTarget,
  PaymentSettleConfirmPayload,
} from "./components/PaymentSettleModal";
import {
  PaymentReceiptModal,
  PaymentReceiptData,
} from "./components/PaymentReceiptModal";
import { LoginView } from "./components/LoginView";
import { ReportsView, ReportModelType } from "./components/ReportsView";
import { DatabaseUnavailableScreen } from "./components/DatabaseUnavailableScreen";
import { clearServiceWorkerCaches, useOnlineStatus } from "./utils/pwa";

import {
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  Loader2,
} from "lucide-react";
import {
  loadInitialData,
  fetchDatabaseStatus,
  fetchAdminDatabaseStatus,
  fetchCurrentSessionUserApi,
  saveClientApi,
  deleteClientApi,
  saveInvoiceApi,
  saveInvoicesBatchApi,
  settlePaymentApi,
  saveSettingsApi,
  savePartnerApi,
  deletePartnerApi,
  savePlanApi,
  deletePlanApi,
  setAuthToken,
  subscribeDbUnavailable,
  DatabaseStatus,
  BootstrapData,
} from "./services/api";

const isProdBuild = Boolean(import.meta.env?.PROD);

export default function App() {
  // Estado principal carregado exclusivamente do PostgreSQL (sem cache offline de dados de negócio)
  const [data, setData] = useState<{
    clients: Client[];
    invoices: Invoice[];
    plans: Plan[];
    partners: Partner[];
    settings?: CompanySettings;
    users?: User[];
    guides?: MedicalGuide[];
  }>({
    clients: [],
    invoices: [],
    plans: [],
    partners: [],
    users: [],
    guides: [],
  });
  const { clients, invoices, plans, partners } = data;
  const users = data.users || [];
  const guides = data.guides || [];

  // Configurações do sistema e dados da empresa
  const [settings, setSettings] = useState<CompanySettings>(
    () => (isProdBuild ? EMPTY_PRODUCTION_COMPANY_SETTINGS : DEFAULT_COMPANY_SETTINGS),
  );

  // Sincroniza título da aba, favicon, ícone iOS e link do manifest PWA com as configurações
  useEffect(() => {
    applyDocumentBranding(
      settings,
      isProdBuild ? "Sistema de Gestão" : "BeneSaúde Card",
    );
  }, [settings]);

  // Status da conexão com o banco de dados PostgreSQL e estado de bloqueio online-only
  const isOnline = useOnlineStatus();
  const [dbStatus, setDbStatus] = useState<DatabaseStatus | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true);
  const [dbUnavailableReason, setDbUnavailableReason] = useState<string | null>(null);
  const [isRetryingConnection, setIsRetryingConnection] = useState<boolean>(false);

  // Sessão do Usuário Logado (RBAC) - inicia em null se não houver operador autenticado
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    return getStoredCurrentUser();
  });
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [isSwitchUserModalOpen, setIsSwitchUserModalOpen] = useState(false);

  // Navegação iniciada automaticamente na primeira aba autorizada do operador
  const [currentTab, setCurrentTab] = useState<string>(() => {
    const stored = getStoredCurrentUser();
    return getFirstPermittedTab(stored) || "clients";
  });

  // Modais de Clientes e Faturamento
  const [isNewClientModalOpen, setIsNewClientModalOpen] = useState(false);
  const [initialClientForNewModal, setInitialClientForNewModal] =
    useState<Partial<Client> | null>(null);
  const [reportsInitialModel, setReportsInitialModel] =
    useState<ReportModelType>('clients');
  const [selectedClientForDetail, setSelectedClientForDetail] =
    useState<Client | null>(null);
  const [selectedClientForCard, setSelectedClientForCard] =
    useState<Client | null>(null);
  const [selectedInvoiceForPix, setSelectedInvoiceForPix] =
    useState<Invoice | null>(null);
  const [selectedInvoicesForBoletoPrint, setSelectedInvoicesForBoletoPrint] =
    useState<Invoice[] | null>(null);
  const [paymentTargetToSettle, setPaymentTargetToSettle] =
    useState<PaymentSettleTarget | null>(null);
  const [isSettlingPayment, setIsSettlingPayment] = useState(false);
  const [settleErrorMessage, setSettleErrorMessage] = useState<string | null>(null);
  const [selectedPaymentReceipt, setSelectedPaymentReceipt] =
    useState<PaymentReceiptData | null>(null);

  // Atalho do operador: mover dependente com limite/expirado para plano individual
  const handlePromoteDependent = (dependent: Dependent, titularClient: Client) => {
    if (!canCreateEditClients(liveCurrentUser || currentUser)) {
      showToast("Seu usuário não possui permissão para cadastrar novos clientes.");
      return;
    }
    const initialData: Partial<Client> = {
      clientType: titularClient.clientType || 'conveniado',
      name: dependent.name,
      cpf: dependent.cpf && dependent.cpf !== 'Não informado' ? dependent.cpf : '',
      birthDate: dependent.birthDate,
      phone: titularClient.phone,
      email: titularClient.email,
      address: titularClient.address ? { ...titularClient.address } : undefined,
      planId: titularClient.planId,
      dueDay: titularClient.dueDay || 10,
    };
    setInitialClientForNewModal(initialData);
    setSelectedClientForDetail(null);
    setIsNewClientModalOpen(true);
    showToast(`Iniciando contratação de plano individual para ${dependent.name}.`);
  };

  // Modais de Parceiros e Planos
  const [isPartnerModalOpen, setIsPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<Partner | null>(null);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);

  // Toast de feedback (sucesso, alerta ou erro)
  const [toastState, setToastState] = useState<{
    message: string;
    variant: 'success' | 'warning' | 'error';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  // Preferência visual do menu lateral (não afeta dados nem sessão)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("benesaude_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("benesaude_sidebar_collapsed", next ? "1" : "0");
      } catch {}
      return next;
    });
  };

  const showToast = (
    msg: string,
    variant: 'success' | 'warning' | 'error' = 'success'
  ) => {
    setToastState({ message: msg, variant });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, variant === 'success' ? 3500 : 4800);
  };

  const applyBootstrapData = (initData: BootstrapData) => {
    const synced = syncClientsAndInvoicesStatus(
      initData.clients || [],
      initData.invoices || [],
    );
    setData({
      clients: synced.clients,
      invoices: synced.invoices,
      plans: initData.plans || [],
      partners: initData.partners || [],
      settings: initData.settings,
      users: initData.users || [],
      guides: initData.guides || [],
    });
    if (initData.settings) {
      setSettings(initData.settings);
    }
  };

  const loadDbStatusForUser = async (user?: User | null) => {
    if (user?.role === "developer") {
      return fetchAdminDatabaseStatus();
    }
    return fetchDatabaseStatus();
  };

  // Limpa qualquer cache legado de dados de negócio e carrega estado inicial exclusivamente do PostgreSQL
  useEffect(() => {
    purgeLegacyOfflineBusinessData();
    const unsubscribe = subscribeDbUnavailable((reason) => {
      setDbUnavailableReason(reason);
    });

    let isMounted = true;
    (async () => {
      try {
        const storedUser = getStoredCurrentUser();
        const [status, initResult] = await Promise.all([
          loadDbStatusForUser(storedUser),
          loadInitialData(),
        ]);
        if (!isMounted) return;
        setDbStatus(status);

        if (!status.connected || !initResult.ok || !initResult.data) {
          setDbUnavailableReason(
            initResult.error ||
              status.error ||
              "Não foi possível estabelecer conexão com o banco de dados PostgreSQL.",
          );
        } else {
          applyBootstrapData(initResult.data);
          setDbUnavailableReason(null);
        }
      } catch (err: any) {
        if (isMounted) {
          setDbUnavailableReason(
            err?.message || "Falha ao conectar com o servidor PostgreSQL.",
          );
        }
      } finally {
        if (isMounted) {
          setIsBootstrapping(false);
        }
      }
    })();

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const handleRefreshDbStatus = async () => {
    const s = await loadDbStatusForUser(currentUser);
    setDbStatus(s);
    if (!s.connected) {
      setDbUnavailableReason(
        s.error || "Banco de dados PostgreSQL indisponível no momento.",
      );
    }
  };

  const handleRetryConnection = async () => {
    if (isRetryingConnection) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDbUnavailableReason(
        "Dispositivo sem conexão com a internet. Verifique sua rede e tente novamente.",
      );
      return;
    }

    setIsRetryingConnection(true);
    try {
      const [status, initResult] = await Promise.all([
        loadDbStatusForUser(currentUser),
        loadInitialData(),
      ]);
      setDbStatus(status);

      if (status.connected && initResult.ok && initResult.data) {
        applyBootstrapData(initResult.data);
        setDbUnavailableReason(null);
        showToast("Conexão com o banco de dados PostgreSQL restabelecida!");
      } else {
        setDbUnavailableReason(
          initResult.error ||
            status.error ||
            "Banco de dados PostgreSQL ainda indisponível.",
        );
      }
    } catch (err: any) {
      setDbUnavailableReason(
        err?.message || "Não foi possível contatar o servidor PostgreSQL.",
      );
    } finally {
      setIsRetryingConnection(false);
    }
  };

  // Contagem de inadimplência ativa unificada (exclui clientes cancelados)
  const overdueInvoicesCount = calculateOverdueSummary(clients, invoices).overdueCount;

  // Permissão de acesso baseada 100% nas flags granulares do operador ativo
  // O dropdown 'Perfil base' serve apenas de rótulo; as permissões refletem 100% as opções granulares
  const liveCurrentUser = currentUser
    ? users.find((u) => u.id === currentUser.id) || currentUser
    : null;
  const effectiveUser = liveCurrentUser || currentUser;
  const canAccessDashboard = canViewDashboard(effectiveUser);
  const canAccessClients = canViewClients(effectiveUser);
  const canCreateClients = canCreateEditClients(effectiveUser);
  const canRemoveClients = canDeleteClients(effectiveUser);
  const canAccessGuides = canAccessGuidesModule(effectiveUser);
  const canIssueGuides = canCreateGuides(effectiveUser);
  const canViewGuidesHistory = canViewGuides(effectiveUser);
  const canAccessBilling = canAccessBillingModule(effectiveUser);
  const canViewBillingTab = canViewBilling(effectiveUser);
  const canGenerateBillingTab = canGenerateBilling(effectiveUser);
  const canAccessCards = canViewCards(effectiveUser);
  const canAccessReports = canViewReports(effectiveUser);
  const canAccessCashClosingTab = canAccessCashClosing(effectiveUser);
  const canManageUsersTab = canManageUsers(effectiveUser);
  const canManagePlansTab = canManagePlans(effectiveUser);
  const canManagePartnersTab = canManagePartners(effectiveUser);
  const canAccessSystem = canAccessSystemModule(effectiveUser);
  const permittedTabs = getPermittedTabs(effectiveUser);
  const firstPermittedTab = getFirstPermittedTab(effectiveUser);

  const handleSelectTab = (tab: string) => {
    const resolved = resolveNavigationTab(tab, effectiveUser);
    if (resolved) {
      setCurrentTab(resolved);
    } else if (firstPermittedTab) {
      setCurrentTab(firstPermittedTab);
    }
  };

  // Redireciona automaticamente caso a aba atual não seja permitida ao operador ou encerra sessão se inativo/sem permissões
  useEffect(() => {
    if (!currentUser || !effectiveUser) return;
    if (effectiveUser.active === false || !hasAnyUserPermission(effectiveUser)) {
      const reason =
        effectiveUser.active === false
          ? "Sua sessão foi encerrada porque seu usuário foi marcado como Inativo."
          : "Sua sessão foi encerrada porque todas as suas permissões de acesso foram removidas.";
      setCurrentUser(null);
      setStoredCurrentUser(null);
      setAuthToken(null);
      showToast(reason);
      return;
    }
    if (permittedTabs.length > 0 && !permittedTabs.includes(currentTab as any)) {
      setCurrentTab(permittedTabs[0]);
    }
  }, [currentUser, effectiveUser, permittedTabs, currentTab]);

  // Sincronização em tempo real da sessão com o servidor (/api/auth/me)
  // Garante bloqueio imediato quando o administrador altera permissões ou inativa um usuário já conectado
  useEffect(() => {
    if (!currentUser?.id) return;
    let isCancelled = false;

    const syncLiveSession = async () => {
      const sessionRes = await fetchCurrentSessionUserApi();
      if (isCancelled) return;

      if (sessionRes.dbUnavailable) {
        return;
      }

      if (sessionRes.revoked) {
        setCurrentUser(null);
        setStoredCurrentUser(null);
        setAuthToken(null);
        purgeLegacyOfflineBusinessData();
        showToast(
          sessionRes.message ||
            "Sua sessão foi encerrada porque seu usuário foi inativado ou teve as permissões removidas.",
        );
        return;
      }

      if (sessionRes.success && sessionRes.user) {
        const freshUser = sessionRes.user;
        if (freshUser.active === false || !hasAnyUserPermission(freshUser)) {
          setCurrentUser(null);
          setStoredCurrentUser(null);
          setAuthToken(null);
          showToast(
            freshUser.active === false
              ? "Usuário inativado pelo administrador. Sessão encerrada."
              : "Seu usuário não possui permissões de acesso habilitadas. Sessão encerrada.",
          );
          return;
        }

        const hasChanged =
          freshUser.name !== currentUser.name ||
          freshUser.role !== currentUser.role ||
          freshUser.active !== currentUser.active ||
          JSON.stringify(freshUser.permissions) !==
            JSON.stringify(currentUser.permissions);

        if (hasChanged) {
          const mergedUser: User = {
            ...freshUser,
            token: currentUser.token,
          };
          const remember = Boolean(localStorage.getItem("benesaude_current_user"));
          setCurrentUser(mergedUser);
          setStoredCurrentUser(mergedUser, remember);
          setData((prev) => {
            const curUsers = prev.users || [];
            const exists = curUsers.some((u) => u.id === freshUser.id);
            return {
              ...prev,
              users: exists
                ? curUsers.map((u) => (u.id === freshUser.id ? { ...u, ...freshUser } : u))
                : [freshUser, ...curUsers],
            };
          });
        }
      }
    };

    syncLiveSession();

    const handleFocus = () => {
      syncLiveSession();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncLiveSession();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    const intervalId = window.setInterval(syncLiveSession, 15000);

    return () => {
      isCancelled = true;
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [currentUser?.id, dbStatus?.connected]);

  // Login & Troca de Operador
  const handleLoginSuccess = async (user: User, rememberMe: boolean = true) => {
    if (user.active === false) {
      showToast("Usuário inativo. Contate o administrador do sistema.");
      return;
    }
    if (!hasAnyUserPermission(user)) {
      showToast(
        "Seu usuário não possui nenhuma permissão de acesso configurada. Contate o administrador.",
      );
      return;
    }

    if (user.token) {
      setAuthToken(user.token, rememberMe);
    }
    setCurrentUser(user);
    setStoredCurrentUser(user, rememberMe);
    setIsSwitchUserModalOpen(false);
    setCurrentTab(getFirstPermittedTab(user) || "clients");

    // Reidrata os dados autorizados e o diagnóstico de banco (se developer) com o Bearer Token recém-autenticado
    try {
      const [initResult, status] = await Promise.all([
        loadInitialData(),
        loadDbStatusForUser(user),
      ]);
      setDbStatus(status);
      if (status.connected && initResult.ok && initResult.data) {
        applyBootstrapData(initResult.data);
        setDbUnavailableReason(null);
      } else if (initResult.dbUnavailable || !status.connected) {
        setDbUnavailableReason(
          initResult.error ||
            status.error ||
            "Banco de dados PostgreSQL indisponível no momento.",
        );
        return;
      }
    } catch (err: any) {
      setDbUnavailableReason(
        err?.message || "Falha ao carregar dados do banco PostgreSQL.",
      );
      return;
    }

    setSessionNotice(null);
    showToast(`Bem-vindo(a), ${user.name}! Sessão iniciada.`);
  };

  const handleLogout = async () => {
    setCurrentUser(null);
    setStoredCurrentUser(null);
    setAuthToken(null);
    setSessionNotice(null);
    await clearServiceWorkerCaches();
    purgeLegacyOfflineBusinessData();
    setData((prev) => ({
      ...prev,
      clients: [],
      invoices: [],
      plans: [],
      partners: [],
      users: [],
      guides: [],
    }));
    showToast("Sessão encerrada com sucesso.");
  };

  const handleOperatorLockedOut = async (reason: string) => {
    setCurrentUser(null);
    setStoredCurrentUser(null);
    setAuthToken(null);
    setIsSwitchUserModalOpen(false);
    setSessionNotice(reason);
    await clearServiceWorkerCaches();
    purgeLegacyOfflineBusinessData();
    setData((prev) => ({
      ...prev,
      clients: [],
      invoices: [],
      plans: [],
      partners: [],
      users: [],
      guides: [],
    }));
  };

  // Atualização da lista de guias
  const handleUpdateGuides = (updatedGuides: MedicalGuide[]) => {
    setData((prev) => ({
      ...prev,
      guides: updatedGuides,
    }));
  };

  // Atualização da lista de faturas com sincronização automática dos status de clientes
  const handleUpdateInvoices = (updatedInvoices: Invoice[]) => {
    setData((prev) => {
      const synced = syncClientsAndInvoicesStatus(prev.clients, updatedInvoices);
      return {
        ...prev,
        clients: synced.clients,
        invoices: synced.invoices,
      };
    });
  };

  // Atualização da lista de usuários (sincroniza operador logado caso suas permissões tenham sido alteradas)
  const handleUpdateUsers = (updatedUsers: User[]) => {
    setData((prev) => ({
      ...prev,
      users: updatedUsers,
    }));
    if (currentUser) {
      const updatedSelf = updatedUsers.find((u) => u.id === currentUser.id);
      if (updatedSelf) {
        const mergedSelf: User = {
          ...updatedSelf,
          token: currentUser.token,
        };
        setCurrentUser(mergedSelf);
        setStoredCurrentUser(mergedSelf, Boolean(localStorage.getItem('benesaude_current_user')));
      }
    }
  };

  // Salvar novo cliente (aguarda confirmação do PostgreSQL antes de atualizar a tela)
  const handleSaveClient = async (newClient: Client): Promise<boolean> => {
    if (!canCreateClients) {
      showToast("Seu usuário não possui permissão para cadastrar ou editar clientes.", "error");
      return false;
    }
    const plan = plans.find((p: Plan) => p.id === newClient.planId) || plans[0];
    const billing = calculateDependentsBilling(newClient.dependents, plan);
    const totalAmount = plan ? plan.basePrice + billing.totalDependentsAmount : 0;

    let clientCode = newClient.clientCode;
    if (!clientCode || !clientCode.trim()) {
      const existingCodes = clients
        .map((c: Client) => parseInt(c.clientCode || "0", 10))
        .filter((n: number) => !isNaN(n) && n >= 1000);
      const nextCodeNum =
        existingCodes.length > 0
          ? Math.max(...existingCodes) + 1
          : 1000 + clients.length + 1;
      clientCode = String(nextCodeNum);
    }

    const finalizedClient: Client = {
      ...newClient,
      clientCode,
      cardNumber:
        newClient.clientType === "particular"
          ? `PART-${clientCode}`
          : newClient.cardNumber,
    };

    const clientRes = await saveClientApi(finalizedClient, true);
    if (!clientRes.ok) {
      showToast(
        clientRes.error || "Não foi possível salvar o cliente no banco de dados PostgreSQL.",
        "error",
      );
      return false;
    }

    // Clientes particulares não geram boletos ou faturas de mensalidade
    if (finalizedClient.clientType === "particular") {
      setData((prev) => ({
        ...prev,
        clients: [finalizedClient, ...prev.clients],
      }));

      showToast(
        `Cliente Particular ${finalizedClient.name} cadastrado com sucesso! Sem geração de mensalidades.`,
      );
      setIsNewClientModalOpen(false);
      return true;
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
      referenceMonth: "Adesão",
      dueDate: getCurrentDateIsoBR(),
      baseAmount: plan.basePrice,
      dependentsCount: billing.totalCount,
      chargeableDependentsCount: billing.chargeableCount,
      exemptDependentsCount: billing.exemptCount,
      dependentsAmount: billing.totalDependentsAmount,
      totalAmount,
      status: "pending",
      pixCode: generatePixCode(
        initialInvoiceId,
        totalAmount,
        clientCode,
        settings,
        boletoCode,
      ),
    };

    const invRes = await saveInvoiceApi(initialInvoice, true);
    if (!invRes.ok) {
      setData((prev) => ({
        ...prev,
        clients: [finalizedClient, ...prev.clients],
      }));
      showToast(
        invRes.error ||
          "Cliente salvo, mas houve falha ao registrar a fatura de adesão no PostgreSQL.",
        "error",
      );
      setIsNewClientModalOpen(false);
      return true;
    }

    setData((prev) => {
      const synced = syncClientsAndInvoicesStatus(
        [finalizedClient, ...prev.clients],
        [initialInvoice, ...prev.invoices],
      );
      return {
        ...prev,
        clients: synced.clients,
        invoices: synced.invoices,
      };
    });

    showToast(
      `Cliente Conveniado ${finalizedClient.name} cadastrado com sucesso!`,
    );
    setIsNewClientModalOpen(false);
    return true;
  };

  const handleUpdateClient = async (updatedClient: Client): Promise<boolean> => {
    if (!canCreateClients) {
      showToast("Seu usuário não possui permissão para alterar dados de clientes.", "error");
      return false;
    }
    const syncedClient: Client = {
      ...updatedClient,
      status: getEffectiveClientStatus(updatedClient, invoices),
    };
    const res = await saveClientApi(syncedClient, false);
    if (!res.ok) {
      showToast(
        res.error || "Não foi possível atualizar os dados do cliente no banco de dados.",
        "error",
      );
      return false;
    }
    setData((prev) => ({
      ...prev,
      clients: prev.clients.map((c: Client) =>
        c.id === syncedClient.id ? syncedClient : c,
      ),
    }));
    showToast(`Dados de ${syncedClient.name} atualizados com sucesso.`);
    setSelectedClientForDetail(null);
    return true;
  };

  const handleDeleteClient = async (clientId: string): Promise<boolean> => {
    if (!canRemoveClients) {
      showToast("Seu usuário não possui permissão para excluir cadastros de clientes.", "error");
      return false;
    }
    const res = await deleteClientApi(clientId);
    if (!res.ok) {
      showToast(
        res.error || "Não foi possível excluir o cliente no banco de dados.",
        "error",
      );
      return false;
    }
    setData((prev) => ({
      ...prev,
      clients: prev.clients.filter((c: Client) => c.id !== clientId),
      invoices: prev.invoices.filter((i: Invoice) => i.clientId !== clientId),
    }));
    showToast("Cliente e histórico removidos com sucesso.");
    setSelectedClientForDetail(null);
    return true;
  };

  // Abertura centralizada do modal único de baixa (resolve Guia + Fatura vinculada)
  const handleRequestSettlePayment = (target: PaymentSettleTarget) => {
    const resolvedInvoice =
      target.invoice ||
      (target.guide
        ? invoices.find(
            (i: Invoice) =>
              i.id === target.guide!.invoiceId || i.guideId === target.guide!.id
          ) || null
        : null);
    const resolvedGuide =
      target.guide ||
      (target.invoice
        ? guides.find(
            (g: MedicalGuide) =>
              g.id === target.invoice!.guideId || g.invoiceId === target.invoice!.id
          ) || null
        : null);

    const effectiveUser = liveCurrentUser || currentUser;
    if (
      !canSettlePayments(effectiveUser, {
        allowGuideFallback: Boolean(resolvedGuide),
      })
    ) {
      showToast("Seu perfil não possui permissão para registrar baixas de pagamento.");
      return;
    }

    const invoicePaid = resolvedInvoice ? resolvedInvoice.status === "paid" : true;
    const guidePaid = resolvedGuide ? resolvedGuide.paymentStatus === "paid" : true;
    if ((resolvedInvoice || resolvedGuide) && invoicePaid && guidePaid) {
      showToast("Este documento já se encontra quitado no sistema.");
      return;
    }

    setSelectedInvoiceForPix(null);
    setSettleErrorMessage(null);
    setPaymentTargetToSettle({
      invoice: resolvedInvoice,
      guide: resolvedGuide,
    });
  };

  // Execução atômica da baixa unificada (backend transacional + atualização simultânea de Guia e Fatura)
  const handleConfirmUnifiedSettlement = async (
    payload: PaymentSettleConfirmPayload
  ) => {
    if (!paymentTargetToSettle || isSettlingPayment) return;
    setIsSettlingPayment(true);
    setSettleErrorMessage(null);

    const targetInvoice = paymentTargetToSettle.invoice || null;
    const targetGuide = paymentTargetToSettle.guide || null;

    try {
      const result = await settlePaymentApi({
        invoiceId: targetInvoice?.id,
        guideId: targetGuide?.id,
        paidAt: payload.paidAt,
        paymentMethod: payload.paymentMethod,
        receivedByUserId: payload.receivedByUserId,
        receivedByUserName: payload.receivedByUserName,
        invoiceSnapshot: targetInvoice || undefined,
        guideSnapshot: targetGuide || undefined,
      });

      if (!result.success) {
        setSettleErrorMessage(
          result.error || "Não foi possível registrar a baixa no banco de dados. Tente novamente."
        );
        return;
      }

      const finalPaidAt = result.paidAt || payload.paidAt;
      const finalMethod = (result.paymentMethod ||
        payload.paymentMethod) as PaymentMethod;
      const finalOperatorId =
        result.receivedByUserId || payload.receivedByUserId;
      const finalOperatorName =
        result.receivedByUserName || payload.receivedByUserName;

      const resolvedInvoiceId = result.invoice?.id || targetInvoice?.id;
      const resolvedGuideId = result.guide?.id || targetGuide?.id;
      const resolvedClientId =
        result.invoice?.clientId ||
        targetInvoice?.clientId ||
        result.guide?.clientId ||
        targetGuide?.clientId;

      let updatedInvoicesSnapshot: Invoice[] = [];

      setData((prev) => {
        const currentGuides = prev.guides || [];
        let foundInvoice = false;
        let nextInvoices = prev.invoices.map((inv: Invoice) => {
          const isMatch =
            (resolvedInvoiceId && inv.id === resolvedInvoiceId) ||
            (resolvedGuideId && inv.guideId === resolvedGuideId);
          if (isMatch) {
            foundInvoice = true;
            return {
              ...inv,
              ...(result.invoice || {}),
              status: "paid" as const,
              paymentMethod: finalMethod,
              paidAt: finalPaidAt,
              receivedByUserId: finalOperatorId,
              receivedByUserName: finalOperatorName,
            };
          }
          return inv;
        });

        if (!foundInvoice && result.invoice) {
          nextInvoices = [result.invoice, ...nextInvoices];
        }

        let foundGuide = false;
        let nextGuides = currentGuides.map((g: MedicalGuide) => {
          const isMatch =
            (resolvedGuideId && g.id === resolvedGuideId) ||
            (resolvedInvoiceId && g.invoiceId === resolvedInvoiceId);
          if (isMatch) {
            foundGuide = true;
            return {
              ...g,
              ...(result.guide || {}),
              paymentStatus: "paid" as const,
              paymentMethod: finalMethod,
              paidAt: finalPaidAt,
              receivedByUserId: finalOperatorId,
              receivedByUserName: finalOperatorName,
            };
          }
          return g;
        });

        if (!foundGuide && result.guide) {
          nextGuides = [result.guide, ...nextGuides];
        }

        const synced = syncClientsAndInvoicesStatus(prev.clients, nextInvoices);
        updatedInvoicesSnapshot = synced.invoices;

        return {
          ...prev,
          clients: synced.clients,
          invoices: synced.invoices,
          guides: nextGuides,
        };
      });

      const finalInvoice = result.invoice || targetInvoice;
      const finalGuide = result.guide || targetGuide;

      setPaymentTargetToSettle(null);
      setSelectedPaymentReceipt({
        receiptNumber: finalGuide
          ? formatGuideReceiptNumber(finalGuide.guideNumber)
          : `REC-${finalInvoice?.boletoCode || finalInvoice?.id || Date.now()}`,
        clientName:
          finalGuide?.clientName || finalInvoice?.clientName || "Cliente",
        clientCpf:
          finalGuide?.patientCpf || finalInvoice?.clientCpf || "",
        description: finalGuide
          ? `Guia de Atendimento Médico Nº ${finalGuide.guideNumber}`
          : `Mensalidade Ref. ${finalInvoice?.referenceMonth || "-"}`,
        partnerName: finalGuide?.partnerName,
        specialtyName: finalGuide?.specialtyName,
        amount: finalGuide
          ? Number(finalGuide.chargedAmount || 0)
          : Number(finalInvoice?.totalAmount || 0),
        paymentMethod: formatPaymentMethodLabel(finalMethod),
        paidAt: formatDateTimeBR(finalPaidAt) || finalPaidAt,
        receivedByUserName: finalOperatorName,
      });

      const clientStillHasOverdue = resolvedClientId
        ? updatedInvoicesSnapshot.some(
            (inv: Invoice) =>
              inv.clientId === resolvedClientId && isInvoiceOverdue(inv)
          )
        : false;

      showToast(
        resolvedClientId && !clientStillHasOverdue && !finalGuide
          ? `Pagamento confirmado por ${finalOperatorName}! Cartão desbloqueado.`
          : `Baixa registrada por ${finalOperatorName} com sucesso!`
      );
    } finally {
      setIsSettlingPayment(false);
    }
  };

  const handleBatchGenerateInvoices = async (
    newInvoices: Invoice[],
    andPrint: boolean = true,
  ): Promise<boolean> => {
    if (!canGenerateBilling(effectiveUser)) {
      showToast("Seu usuário não possui permissão para gerar lotes de cobranças ou boletos.", "error");
      return false;
    }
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
      const res = await saveInvoicesBatchApi(newlyCreated);
      if (!res.ok) {
        showToast(
          res.error || "Não foi possível gravar o lote de cobranças no banco de dados PostgreSQL.",
          "error",
        );
        return false;
      }
      setData((prev) => {
        const synced = syncClientsAndInvoicesStatus(
          prev.clients,
          [...newlyCreated, ...prev.invoices],
        );
        return {
          ...prev,
          clients: synced.clients,
          invoices: synced.invoices,
        };
      });
    }

    if (andPrint && fullTargetList.length > 0) {
      setSelectedInvoicesForBoletoPrint(fullTargetList);
    }

    showToast(
      newlyCreated.length > 0
        ? `${newlyCreated.length} boleto(s) gerado(s) e registrado(s) no sistema!`
        : `${fullTargetList.length} boleto(s) selecionado(s) para impressão!`,
    );
    return true;
  };

  // Gestão de Parceiros Credenciados
  const handleSavePartner = async (
    partnerToSave: Partner,
  ): Promise<{ ok: boolean; error?: string }> => {
    const exists = partners.some((p: Partner) => p.id === partnerToSave.id);
    const result = await savePartnerApi(partnerToSave, !exists);

    if (!result.ok) {
      return {
        ok: false,
        error: result.error || "Não foi possível salvar o parceiro.",
      };
    }

    const sanitizedSaved: Partner = result.partner
      ? result.partner
      : {
          ...partnerToSave,
          portalPassword: undefined,
          hasPortalPassword:
            Boolean(partnerToSave.portalPassword) || Boolean(partnerToSave.hasPortalPassword),
        };

    let updatedPartners: Partner[];
    if (exists) {
      updatedPartners = partners.map((p: Partner) =>
        p.id === sanitizedSaved.id ? sanitizedSaved : p,
      );
      showToast(`Parceiro ${sanitizedSaved.name} atualizado com sucesso!`);
    } else {
      updatedPartners = [sanitizedSaved, ...partners];
      showToast(`Novo credenciado ${sanitizedSaved.name} adicionado à rede!`);
    }

    setData((prev) => ({
      ...prev,
      partners: updatedPartners,
    }));

    return { ok: true };
  };

  const handleDeletePartner = async (partnerId: string): Promise<boolean> => {
    const res = await deletePartnerApi(partnerId);
    if (!res.ok) {
      showToast(
        res.error || "Não foi possível excluir o parceiro no banco de dados.",
        "error",
      );
      return false;
    }
    setData((prev) => ({
      ...prev,
      partners: prev.partners.filter((p: Partner) => p.id !== partnerId),
    }));
    showToast("Parceiro credenciado removido.");
    return true;
  };

  // Gestão de Planos (aguarda confirmação do PostgreSQL)
  const handleSavePlan = async (planToSave: Plan): Promise<boolean> => {
    const exists = plans.some((p: Plan) => p.id === planToSave.id);
    const res = await savePlanApi(planToSave, !exists);
    if (!res.ok) {
      showToast(
        res.error || "Não foi possível salvar o plano no banco de dados.",
        "error",
      );
      return false;
    }

    setData((prev) => ({
      ...prev,
      plans: exists
        ? prev.plans.map((p: Plan) => (p.id === planToSave.id ? planToSave : p))
        : [...prev.plans, planToSave],
    }));

    if (exists) {
      showToast(`Plano ${planToSave.name} atualizado com sucesso!`);
    } else {
      showToast(`Novo plano ${planToSave.name} criado e disponível para vendas!`);
    }
    return true;
  };

  const handleDeletePlan = async (planId: string): Promise<boolean> => {
    const res = await deletePlanApi(planId);
    if (!res.ok) {
      showToast(
        res.error || "Não foi possível excluir o plano no banco de dados.",
        "error",
      );
      return false;
    }
    setData((prev) => ({
      ...prev,
      plans: prev.plans.filter((p: Plan) => p.id !== planId),
    }));
    showToast("Plano excluído com sucesso.");
    return true;
  };

  // Gestão das Configurações do Sistema e Empresa (aguarda confirmação do PostgreSQL)
  const handleSaveSettings = async (updatedSettings: CompanySettings): Promise<boolean> => {
    const res = await saveSettingsApi(updatedSettings);
    if (!res.ok) {
      showToast(
        res.error || "Não foi possível salvar as configurações no banco de dados.",
        "error",
      );
      return false;
    }

    const updatedInvoices = invoices.map((inv: Invoice) => {
      if (inv.status === "paid") return inv;
      const client = clients.find((c: Client) => c.id === inv.clientId);
      const clientCode = client?.clientCode || getClientCode(inv.clientId);
      const boletoCode =
        inv.boletoCode || generateBoletoCode(clientCode, inv.id);
      return {
        ...inv,
        boletoCode,
        pixCode: generatePixCode(
          inv.id,
          inv.totalAmount,
          clientCode,
          updatedSettings,
          boletoCode,
        ),
      };
    });

    setSettings(updatedSettings);
    setData((prev) => ({
      ...prev,
      settings: updatedSettings,
      invoices: updatedInvoices,
    }));
    applyDocumentBranding(
      updatedSettings,
      isProdBuild ? "Sistema de Gestão" : "BeneSaúde Card",
    );
    showToast("Configurações da empresa, identidade visual e chaves Pix salvas com sucesso!");
    return true;
  };

  const handleResetSettings = async (): Promise<boolean> => {
    if (
      window.confirm(
        "Deseja restaurar as configurações padrão da empresa e do sistema?",
      )
    ) {
      const targetDefaults = isProdBuild
        ? EMPTY_PRODUCTION_COMPANY_SETTINGS
        : DEFAULT_COMPANY_SETTINGS;
      const res = await saveSettingsApi(targetDefaults);
      if (!res.ok) {
        showToast(
          res.error || "Não foi possível restaurar as configurações no banco de dados.",
          "error",
        );
        return false;
      }
      setSettings(targetDefaults);
      setData((prev) => ({
        ...prev,
        settings: targetDefaults,
      }));
      showToast("Configurações padrão restauradas.");
      return true;
    }
    return false;
  };

  // Bloqueio estrito online-only quando sem rede ou sem conexão com o PostgreSQL
  if (!isOnline || dbUnavailableReason !== null) {
    return (
      <DatabaseUnavailableScreen
        isOffline={!isOnline}
        reason={dbUnavailableReason}
        isRetrying={isRetryingConnection}
        onRetry={handleRetryConnection}
        systemName={settings.systemName}
      />
    );
  }

  // Aguardando resposta inicial do banco de dados PostgreSQL
  if (isBootstrapping) {
    return (
      <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-600 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
        <p className="text-xs font-medium text-slate-500">
          Conectando ao banco de dados PostgreSQL...
        </p>
      </div>
    );
  }

  // Se o operador não estiver logado, exibe tela inicial de login
  if (!currentUser) {
    return (
      <LoginView
        settings={settings}
        onLoginSuccess={handleLoginSuccess}
        onDbUnavailable={(reason) => setDbUnavailableReason(reason)}
        sessionNotice={sessionNotice}
        onDismissSessionNotice={() => setSessionNotice(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      {/* Toast flutuante de notificação (sempre acima de modais) */}
      {toastState && (
        <div
          role={toastState.variant === 'success' ? 'status' : 'alert'}
          className={`fixed bottom-6 right-6 z-[70] print:hidden flex items-center gap-2.5 px-4 py-3 text-xs font-semibold rounded-xl shadow-xl animate-in slide-in-from-bottom-3 duration-200 border max-w-md ${
            toastState.variant === 'warning'
              ? 'bg-amber-950 text-amber-50 border-amber-500/70'
              : toastState.variant === 'error'
              ? 'bg-rose-950 text-rose-50 border-rose-500/70'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toastState.variant === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : toastState.variant === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="leading-snug">{toastState.message}</span>
        </div>
      )}

      <Sidebar
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        settings={settings}
        currentUser={effectiveUser as User}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Coluna principal, deslocada pela largura do menu lateral */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 print:pl-0 ${
          sidebarCollapsed ? "lg:pl-[68px]" : "lg:pl-64"
        }`}
      >
      {/* Top Bar Principal com Operador */}
      <TopBar
        onOpenMenu={() => setMobileMenuOpen(true)}
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        overdueCount={overdueInvoicesCount}
        guidesCount={guides.length}
        settings={settings}
        dbConnected={Boolean(dbStatus?.connected)}
        currentUser={effectiveUser as User}
        onSwitchUser={() => setIsSwitchUserModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* Área Central de Conteúdo */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {permittedTabs.length === 0 ? (
          <div className="my-12 max-w-md mx-auto rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h3 className="mb-1 text-base font-bold text-slate-900">
              Nenhuma Permissão Habilitada
            </h3>
            <p className="mb-6 text-xs leading-relaxed text-slate-500">
              Seu usuário não possui nenhuma permissão de módulo habilitada no sistema. Contate o administrador para liberar seu acesso.
            </p>
            <button
              onClick={handleLogout}
              className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
            >
              Sair da Conta
            </button>
          </div>
        ) : null}

        {currentTab === "dashboard" && canAccessDashboard && (
          <DashboardView
            clients={clients}
            invoices={invoices}
            plans={plans}
            settings={settings}
            currentUser={effectiveUser}
            onSelectTab={(tab) => {
              const resolved = resolveNavigationTab(tab, effectiveUser);
              if (!resolved) return;
              if (resolved === "reports") {
                setReportsInitialModel("dependents_age_limit");
              }
              setCurrentTab(resolved);
            }}
            onSelectClient={(c) => {
              if (canAccessClients) setSelectedClientForDetail(c);
            }}
            onOpenPixModal={(inv) => {
              if (canViewBilling(effectiveUser) || canSettlePayments(effectiveUser)) {
                setSelectedInvoiceForPix(inv);
              }
            }}
            onPromoteDependent={handlePromoteDependent}
          />
        )}

        {currentTab === "clients" && canAccessClients && (
          <ClientsListView
            clients={clients}
            plans={plans}
            invoices={invoices}
            currentUser={effectiveUser}
            onOpenNewClient={() => {
              if (!canCreateClients) return;
              setInitialClientForNewModal(null);
              setIsNewClientModalOpen(true);
            }}
            onSelectClient={(c) => setSelectedClientForDetail(c)}
            onOpenCardModal={(c) => {
              if (canAccessCards) setSelectedClientForCard(c);
            }}
            onOpenPixModal={(inv) => {
              if (canViewBilling(effectiveUser) || canSettlePayments(effectiveUser)) {
                setSelectedInvoiceForPix(inv);
              }
            }}
          />
        )}

        {((currentTab === "guides_issue" && canIssueGuides) ||
          (currentTab === "guides_history" && canViewGuidesHistory)) &&
          canAccessGuides && (
          <MedicalGuideView
            mode={currentTab === "guides_issue" ? "emitir" : "historico"}
            clients={clients}
            invoices={invoices}
            partners={partners}
            guides={guides}
            currentUser={effectiveUser as User}
            users={users}
            settings={settings}
            onUpdateGuides={handleUpdateGuides}
            onUpdateInvoices={handleUpdateInvoices}
            onRequestSettlePayment={handleRequestSettlePayment}
            onOpenReceipt={setSelectedPaymentReceipt}
            showToast={showToast}
            onOperatorLockedOut={handleOperatorLockedOut}
          />
        )}

        {((currentTab === "billing_invoices" && canViewBillingTab) ||
          (currentTab === "billing_boletos" && canGenerateBillingTab)) &&
          canAccessBilling && (
          <BillingView
            mode={currentTab === "billing_boletos" ? "boletos" : "invoices"}
            invoices={invoices}
            guides={guides}
            clients={clients}
            plans={plans}
            settings={settings}
            currentUser={effectiveUser as User}
            onOpenPixModal={(inv) => {
              if (canViewBilling(effectiveUser) || canSettlePayments(effectiveUser)) {
                setSelectedInvoiceForPix(inv);
              }
            }}
            onRequestSettlePayment={handleRequestSettlePayment}
            onOpenReceipt={setSelectedPaymentReceipt}
            onOpenBoletoPrint={(invs) =>
              setSelectedInvoicesForBoletoPrint(invs)
            }
            onBatchGenerateInvoices={handleBatchGenerateInvoices}
          />
        )}

        {currentTab === "cards" && canAccessCards && (
          <CardsGalleryView
            clients={clients}
            plans={plans}
            settings={settings}
            onOpenCardModal={(c) => setSelectedClientForCard(c)}
          />
        )}

        {currentTab === "reports" &&
          (canAccessReports ? (
            <ReportsView
              clients={clients}
              invoices={invoices}
              guides={guides}
              partners={partners}
              plans={plans}
              settings={settings}
              currentUser={liveCurrentUser || currentUser}
              users={users}
              initialModel={reportsInitialModel}
              onPromoteDependent={handlePromoteDependent}
            />
          ) : (
            <div className="my-12 max-w-md mx-auto rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h3 className="mb-1 text-base font-bold text-slate-900">
                Acesso Restrito aos Relatórios
              </h3>
              <p className="mb-6 text-xs leading-relaxed text-slate-500">
                Seu perfil de{" "}
                <strong>
                  {currentUser.role === "attendant"
                    ? "Atendente"
                    : currentUser.role}
                </strong>{" "}
                não possui permissão para visualizar relatórios gerenciais e analíticos do sistema.
              </p>
              <button
                onClick={() => firstPermittedTab && setCurrentTab(firstPermittedTab)}
                className="cursor-pointer rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700"
              >
                Voltar à Tela Inicial
              </button>
            </div>
          ))}

        {currentTab === "cash_closing" && canAccessCashClosingTab && (
          <CashClosingView
            invoices={invoices}
            guides={guides}
            users={users}
            currentUser={effectiveUser as User}
            settings={settings}
            showToast={showToast}
          />
        )}

        {currentTab === "registrations_users" && canManageUsersTab && (
          <UsersManagementView
            users={users}
            currentUser={liveCurrentUser || currentUser}
            onUpdateUsers={handleUpdateUsers}
            showToast={showToast}
          />
        )}

        {currentTab === "registrations_plans" && canManagePlansTab && (
          <PlansView
            plans={plans}
            clients={clients}
            onOpenNewPlan={() => {
              setEditingPlan(null);
              setIsPlanModalOpen(true);
            }}
            onEditPlan={(plan) => {
              setEditingPlan(plan);
              setIsPlanModalOpen(true);
            }}
            onDeletePlan={handleDeletePlan}
          />
        )}

        {currentTab === "registrations_partners" && canManagePartnersTab && (
          <PartnersView
            partners={partners}
            onOpenNewPartner={() => {
              setEditingPartner(null);
              setIsPartnerModalOpen(true);
            }}
            onEditPartner={(partner) => {
              setEditingPartner(partner);
              setIsPartnerModalOpen(true);
            }}
            onDeletePartner={handleDeletePartner}
          />
        )}

        {currentTab === "system" &&
          (canAccessSystem ? (
            <CadastrosView
              plans={plans}
              partners={partners}
              clients={clients}
              settings={settings}
              users={users}
              currentUser={liveCurrentUser || currentUser}
              showToast={showToast}
              onSaveSettings={handleSaveSettings}
              onResetSettings={handleResetSettings}
              dbStatus={dbStatus}
              onRefreshDbStatus={handleRefreshDbStatus}
              invoices={invoices}
              guides={guides}
            />
          ) : (
            <div className="my-12 max-w-md mx-auto rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h3 className="mb-1 text-base font-bold text-slate-900">
                Acesso Restrito ao Sistema
              </h3>
              <p className="mb-6 text-xs leading-relaxed text-slate-500">
                Seu perfil de{" "}
                <strong>
                  {currentUser.role === "attendant"
                    ? "Atendente"
                    : currentUser.role}
                </strong>{" "}
                não possui permissões administrativas para gerenciar configurações ou auditoria do sistema.
              </p>
              <button
                onClick={() => firstPermittedTab && setCurrentTab(firstPermittedTab)}
                className="cursor-pointer rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700"
              >
                Voltar à Tela Inicial
              </button>
            </div>
          ))}
      </main>

      {/* Rodapé Limpo e Dinâmico com Dados da Empresa */}
      <footer className="mt-auto border-t border-slate-200 bg-white px-6 py-4 print:hidden">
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
              {[
                settings.systemName || 'Sistema de Gestão',
                settings.companyName,
                settings.cnpj ? `CNPJ: ${settings.cnpj}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>

          <div className="flex items-center gap-3.5 flex-wrap">
            <span className="text-slate-400">
              Operador: <strong>{currentUser.name}</strong> (
              {currentUser.role === "developer"
                ? "Programador"
                : currentUser.role === "admin"
                ? "Administrador"
                : currentUser.role === "supervisor"
                ? "Supervisor"
                : "Atendente"}
              )
            </span>
            {(settings.whatsapp || settings.phone) && (
              <>
                <span className="text-slate-300">|</span>
                <span>Atendimento: {settings.whatsapp || settings.phone}</span>
              </>
            )}
          </div>
        </div>
      </footer>
      </div>

      {/* MODAIS GLOBAIS */}

      {/* Modal Alternar Operador */}
      {isSwitchUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
          <LoginView
            settings={settings}
            isSwitchUser={true}
            onLoginSuccess={handleLoginSuccess}
            onCancelSwitch={() => setIsSwitchUserModalOpen(false)}
            onDbUnavailable={(reason) => setDbUnavailableReason(reason)}
          />
        </div>
      )}

      {/* Modal 1: Novo Cliente */}
      {isNewClientModalOpen && canCreateClients && (
        <NewClientModal
          plans={plans}
          initialData={initialClientForNewModal}
          onClose={() => {
            setIsNewClientModalOpen(false);
            setInitialClientForNewModal(null);
          }}
          onSaveClient={async (newClient) => {
            const saved = await handleSaveClient(newClient);
            if (saved) {
              setInitialClientForNewModal(null);
            }
            return saved;
          }}
          onShowToast={showToast}
        />
      )}

      {/* Modal 2: Detalhes do Cliente */}
      {selectedClientForDetail && canAccessClients && (
        <ClientDetailModal
          client={selectedClientForDetail}
          plan={
            plans.find((p: Plan) => p.id === selectedClientForDetail.planId) ||
            plans[0]
          }
          allPlans={plans}
          invoices={invoices}
          settings={settings}
          currentUser={effectiveUser}
          onClose={() => setSelectedClientForDetail(null)}
          onUpdateClient={handleUpdateClient}
          onDeleteClient={handleDeleteClient}
          onOpenPixModal={(inv) => {
            if (canViewBilling(effectiveUser) || canSettlePayments(effectiveUser)) {
              setSelectedInvoiceForPix(inv);
            }
          }}
          onOpenBoletoPrint={(invs) => setSelectedInvoicesForBoletoPrint(invs)}
          onBatchGenerateInvoices={handleBatchGenerateInvoices}
          onPromoteDependent={handlePromoteDependent}
          onShowToast={showToast}
        />
      )}

      {/* Modal 4: Carteirinha Digital */}
      {selectedClientForCard && canAccessCards && (
        <DigitalCardModal
          client={selectedClientForCard}
          plan={
            plans.find((p: Plan) => p.id === selectedClientForCard.planId) ||
            plans[0]
          }
          settings={settings}
          currentUser={effectiveUser}
          onClose={() => setSelectedClientForCard(null)}
          onGoToBilling={() => {
            if (canAccessBilling) handleSelectTab("billing");
          }}
        />
      )}

      {/* Modal 5: Cobrança Pix & WhatsApp */}
      {selectedInvoiceForPix && (canViewBilling(effectiveUser) || canSettlePayments(effectiveUser)) && (
        <PixBillingModal
          invoice={selectedInvoiceForPix}
          settings={settings}
          planName={
            plans.find(
              (p: Plan) =>
                p.id ===
                clients.find(
                  (c: Client) => c.id === selectedInvoiceForPix.clientId,
                )?.planId,
            )?.name
          }
          canSettle={canSettlePayments(effectiveUser)}
          onClose={() => setSelectedInvoiceForPix(null)}
          onRequestSettlePayment={handleRequestSettlePayment}
        />
      )}

      {/* Modal 6: Impressão / Visualização de Boletos com QR Code Pix */}
      {selectedInvoicesForBoletoPrint && (canViewBilling(effectiveUser) || canGenerateBilling(effectiveUser)) && (
        <BoletoPrintModal
          invoices={selectedInvoicesForBoletoPrint}
          clients={clients}
          plans={plans}
          settings={settings}
          onClose={() => setSelectedInvoicesForBoletoPrint(null)}
        />
      )}

      {/* Modal 7: Criação/Edição de Parceiro Credenciado */}
      {isPartnerModalOpen && hasUserPermission(effectiveUser, 'partnersManage') && (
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
      {isPlanModalOpen && hasUserPermission(effectiveUser, 'plansManage') && (
        <PlanModal
          plan={editingPlan}
          onClose={() => {
            setIsPlanModalOpen(false);
            setEditingPlan(null);
          }}
          onSave={handleSavePlan}
        />
      )}

      {/* Modal Unificado de Confirmação de Baixa / Recebimento */}
      {paymentTargetToSettle && (
        <PaymentSettleModal
          target={paymentTargetToSettle}
          currentUser={liveCurrentUser || currentUser}
          users={users}
          isSubmitting={isSettlingPayment}
          errorMessage={settleErrorMessage}
          onClose={() => {
            if (!isSettlingPayment) {
              setPaymentTargetToSettle(null);
              setSettleErrorMessage(null);
            }
          }}
          onConfirm={handleConfirmUnifiedSettlement}
        />
      )}

      {/* Modal Global de Comprovante / Recibo */}
      {selectedPaymentReceipt && (
        <PaymentReceiptModal
          receipt={selectedPaymentReceipt}
          settings={settings}
          onClose={() => setSelectedPaymentReceipt(null)}
        />
      )}
    </div>
  );
}

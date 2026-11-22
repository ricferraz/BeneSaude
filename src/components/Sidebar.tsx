import React, { useState, useEffect } from 'react';
import { CompanySettings, User } from '../types';
import {
  canViewDashboard,
  canViewClients,
  canCreateGuides,
  canViewGuides,
  canViewBilling,
  canGenerateBilling,
  canViewCards,
  canViewReports,
  canAccessCashClosing,
  canManageUsers,
  canManagePlans,
  canManagePartners,
  canAccessSystemModule,
  getFirstPermittedTab,
} from '../utils/formatters';
import {
  ShieldCheck,
  Settings,
  Stethoscope,
  FileBarChart2,
  Wallet,
  Users,
  Receipt,
  CreditCard,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  ChevronDown,
  FilePlus2,
  Clock,
  FileText,
  Printer,
  FolderKanban,
  UserCog,
  Layers,
  Building2,
} from 'lucide-react';

interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  settings?: CompanySettings;
  currentUser?: User;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SubNavItem {
  tab: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowed: boolean;
}

interface NavItem {
  key: string;
  tab?: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowed: boolean;
  children?: SubNavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  settings,
  currentUser,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
}) => {
  const systemName = settings?.systemName || 'BeneSaúde Card';
  const logoUrl = settings?.logoUrl;
  const homeTab = getFirstPermittedTab(currentUser);

  const items: NavItem[] = [
    {
      key: 'clients',
      tab: 'clients',
      label: 'Clientes & Dependentes',
      icon: Users,
      allowed: canViewClients(currentUser),
    },
    {
      key: 'guides',
      label: 'Guias de Atendimento',
      icon: Stethoscope,
      allowed: canCreateGuides(currentUser) || canViewGuides(currentUser),
      children: [
        {
          tab: 'guides_issue',
          label: 'Emitir Nova Guia',
          icon: FilePlus2,
          allowed: canCreateGuides(currentUser),
        },
        {
          tab: 'guides_history',
          label: 'Histórico Emitido',
          icon: Clock,
          allowed: canViewGuides(currentUser),
        },
      ],
    },
    {
      key: 'billing',
      label: 'Cobranças & Boletos',
      icon: Receipt,
      allowed: canViewBilling(currentUser) || canGenerateBilling(currentUser),
      children: [
        {
          tab: 'billing_invoices',
          label: 'Faturas & Cobranças',
          icon: FileText,
          allowed: canViewBilling(currentUser),
        },
        {
          tab: 'billing_boletos',
          label: 'Emissão de Boletos',
          icon: Printer,
          allowed: canGenerateBilling(currentUser),
        },
      ],
    },
    {
      key: 'cards',
      tab: 'cards',
      label: 'Carteirinhas',
      icon: CreditCard,
      allowed: canViewCards(currentUser),
    },
    {
      key: 'dashboard',
      tab: 'dashboard',
      label: 'Dashboard Gerencial',
      icon: LayoutDashboard,
      allowed: canViewDashboard(currentUser),
    },
    {
      key: 'reports',
      tab: 'reports',
      label: 'Relatórios',
      icon: FileBarChart2,
      allowed: canViewReports(currentUser),
    },
    {
      key: 'cash_closing',
      tab: 'cash_closing',
      label: 'Fechamento de Caixa',
      icon: Wallet,
      allowed: canAccessCashClosing(currentUser),
    },
    {
      key: 'registrations',
      label: 'Cadastros',
      icon: FolderKanban,
      allowed:
        canManageUsers(currentUser) ||
        canManagePlans(currentUser) ||
        canManagePartners(currentUser),
      children: [
        {
          tab: 'registrations_users',
          label: 'Usuários & Acessos',
          icon: UserCog,
          allowed: canManageUsers(currentUser),
        },
        {
          tab: 'registrations_plans',
          label: 'Planos',
          icon: Layers,
          allowed: canManagePlans(currentUser),
        },
        {
          tab: 'registrations_partners',
          label: 'Parceiros',
          icon: Building2,
          allowed: canManagePartners(currentUser),
        },
      ],
    },
    {
      key: 'system',
      tab: 'system',
      label: 'Sistema',
      icon: Settings,
      allowed: canAccessSystemModule(currentUser),
    },
  ];

  // Controla quais menus com subitens estão expandidos na barra lateral
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (currentTab === 'guides_issue' || currentTab === 'guides_history') {
      initial.guides = true;
    } else if (currentTab === 'billing_invoices' || currentTab === 'billing_boletos') {
      initial.billing = true;
    } else if (
      currentTab === 'registrations_users' ||
      currentTab === 'registrations_plans' ||
      currentTab === 'registrations_partners'
    ) {
      initial.registrations = true;
    }
    return initial;
  });

  // Mantém o grupo pai expandido caso o usuário navegue programaticamente (ex.: Dashboard -> Cobranças)
  useEffect(() => {
    if (currentTab === 'guides_issue' || currentTab === 'guides_history') {
      setExpandedGroups((prev) => (prev.guides ? prev : { ...prev, guides: true }));
    } else if (currentTab === 'billing_invoices' || currentTab === 'billing_boletos') {
      setExpandedGroups((prev) => (prev.billing ? prev : { ...prev, billing: true }));
    } else if (
      currentTab === 'registrations_users' ||
      currentTab === 'registrations_plans' ||
      currentTab === 'registrations_partners'
    ) {
      setExpandedGroups((prev) => (prev.registrations ? prev : { ...prev, registrations: true }));
    }
  }, [currentTab]);

  // No desktop respeita o estado recolhido; no drawer móvel sempre exibe rótulos
  const showLabels = (isMobile: boolean) => isMobile || !collapsed;

  const handleToggleGroup = (groupKey: string, isMobile: boolean) => {
    // Se a barra lateral desktop estiver recolhida, expande-a automaticamente e já abre o submenu clicado
    if (!isMobile && collapsed) {
      onToggleCollapsed();
      setExpandedGroups((prev) => ({ ...prev, [groupKey]: true }));
      return;
    }
    setExpandedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  const renderContent = (isMobile: boolean) => {
    const labels = showLabels(isMobile);
    return (
      <>
        <div
          className={`flex items-center h-14 shrink-0 border-b border-sky-500 ${
            labels ? 'justify-between px-4' : 'justify-center px-2'
          }`}
        >
          <div
            onClick={() => {
              if (homeTab) {
                onSelectTab(homeTab);
                onCloseMobile();
              }
            }}
            className={`flex items-center gap-2.5 min-w-0 ${homeTab ? 'cursor-pointer' : 'cursor-default'}`}
            title={systemName}
          >
            {logoUrl ? (
              <div className="w-8 h-8 shrink-0 rounded-lg bg-white p-1 flex items-center justify-center shadow-2xs">
                <img
                  src={logoUrl}
                  alt={systemName}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-8 h-8 shrink-0 rounded-lg bg-white text-sky-700 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
            )}
            {labels && (
              <span className="text-sm font-bold tracking-tight text-white truncate">{systemName}</span>
            )}
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 text-sky-100 hover:text-white rounded-lg hover:bg-sky-700 cursor-pointer"
              aria-label="Fechar menu"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5" aria-label="Navegação principal">
          {items
            .filter((item) => item.allowed)
            .map((item) => {
              const Icon = item.icon;
              const allowedChildren = item.children?.filter((child) => child.allowed) || [];
              const hasSubmenu = allowedChildren.length > 0;

              if (hasSubmenu) {
                const isExpanded = Boolean(expandedGroups[item.key]);
                const hasActiveChild = allowedChildren.some((child) => child.tab === currentTab);

                return (
                  <div key={item.key} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => handleToggleGroup(item.key, isMobile)}
                      title={item.label}
                      aria-expanded={labels ? isExpanded : false}
                      className={`w-full flex items-center gap-3 rounded-lg text-[13px] cursor-pointer transition-colors ${
                        labels ? 'px-3 py-2 justify-between' : 'justify-center px-0 py-2.5'
                      } ${
                        hasActiveChild
                          ? 'bg-sky-700/80 text-white font-semibold'
                          : 'text-sky-50 hover:bg-sky-700 hover:text-white font-medium'
                      }`}
                    >
                      <span className={`flex items-center gap-3 min-w-0 ${labels ? '' : 'justify-center'}`}>
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 ${
                            hasActiveChild ? 'text-white' : 'text-sky-200'
                          }`}
                        />
                        {labels && <span className="truncate text-left">{item.label}</span>}
                      </span>
                      {labels && (
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 text-sky-200 transition-transform duration-200 ${
                            isExpanded ? 'rotate-0' : '-rotate-90'
                          }`}
                        />
                      )}
                    </button>

                    {labels && isExpanded && (
                      <div className="ml-4 pl-2.5 pt-0.5 pb-1 space-y-0.5 border-l border-sky-400/50">
                        {allowedChildren.map((child) => {
                          const childActive = currentTab === child.tab;
                          const ChildIcon = child.icon;
                          return (
                            <button
                              key={child.tab}
                              type="button"
                              onClick={() => {
                                onSelectTab(child.tab);
                                onCloseMobile();
                              }}
                              title={child.label}
                              aria-current={childActive ? 'page' : undefined}
                              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] cursor-pointer transition-colors ${
                                childActive
                                  ? 'bg-white text-sky-800 font-semibold shadow-2xs'
                                  : 'text-sky-100 hover:bg-sky-700/80 hover:text-white font-medium'
                              }`}
                            >
                              <ChildIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  childActive ? 'text-sky-700' : 'text-sky-200'
                                }`}
                              />
                              <span className="truncate text-left">{child.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              const active = currentTab === item.tab;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.tab) {
                      onSelectTab(item.tab);
                      onCloseMobile();
                    }
                  }}
                  title={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 rounded-lg text-[13px] cursor-pointer transition-colors ${
                    labels ? 'px-3 py-2' : 'justify-center px-0 py-2.5'
                  } ${
                    active
                      ? 'bg-white text-sky-800 font-semibold'
                      : 'text-sky-50 hover:bg-sky-700 hover:text-white font-medium'
                  }`}
                >
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-sky-700' : 'text-sky-200'}`} />
                  {labels && <span className="truncate text-left">{item.label}</span>}
                </button>
              );
            })}
        </nav>

        {!isMobile && (
          <div className="shrink-0 border-t border-sky-500 p-2">
            <button
              type="button"
              onClick={onToggleCollapsed}
              title={collapsed ? 'Expandir menu' : 'Recolher menu'}
              aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
              className={`w-full flex items-center gap-3 rounded-lg py-2 text-xs font-medium text-sky-100 hover:bg-sky-700 hover:text-white cursor-pointer transition-colors ${
                collapsed ? 'justify-center px-0' : 'px-3'
              }`}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-[18px] h-[18px]" />
              ) : (
                <>
                  <PanelLeftClose className="w-[18px] h-[18px]" />
                  <span>Recolher menu</span>
                </>
              )}
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <>
      {/* Desktop: fixo e recolhível */}
      <aside
        className={`hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col bg-sky-600 border-r border-sky-700 transition-[width] duration-200 print:hidden ${
          collapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile: drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 print:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/50" onClick={onCloseMobile} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] flex flex-col bg-sky-600 border-r border-sky-700">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};

import React from 'react';
import { CompanySettings, User } from '../types';
import {
  canViewDashboard,
  canViewClients,
  canAccessGuidesModule,
  canAccessBillingModule,
  canViewCards,
  canViewReports,
  canAccessCashClosing,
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

interface NavItem {
  tab: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowed: boolean;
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

  // Mesmos critérios de permissão do menu anterior
  const items: NavItem[] = [
    { tab: 'clients', label: 'Clientes & Dependentes', icon: Users, allowed: canViewClients(currentUser) },
    { tab: 'guides', label: 'Guias de Atendimento', icon: Stethoscope, allowed: canAccessGuidesModule(currentUser) },
    { tab: 'billing', label: 'Cobranças & Boletos', icon: Receipt, allowed: canAccessBillingModule(currentUser) },
    { tab: 'cards', label: 'Carteirinhas', icon: CreditCard, allowed: canViewCards(currentUser) },
    { tab: 'dashboard', label: 'Dashboard Gerencial', icon: LayoutDashboard, allowed: canViewDashboard(currentUser) },
    { tab: 'reports', label: 'Relatórios', icon: FileBarChart2, allowed: canViewReports(currentUser) },
    { tab: 'cash_closing', label: 'Fechamento de Caixa', icon: Wallet, allowed: canAccessCashClosing(currentUser) },
    { tab: 'cadastros', label: 'Sistema', icon: Settings, allowed: canAccessSystemModule(currentUser) },
  ];

  // No desktop respeita o estado recolhido; no drawer móvel sempre exibe rótulos
  const showLabels = (isMobile: boolean) => isMobile || !collapsed;

  const renderContent = (isMobile: boolean) => {
    const labels = showLabels(isMobile);
    return (
      <>
        <div
          className={`flex items-center h-14 shrink-0 border-b border-sky-300 ${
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
              <img
                src={logoUrl}
                alt={systemName}
                className={`h-8 object-contain rounded-md ${labels ? 'max-w-[130px]' : 'max-w-[36px]'}`}
              />
            ) : (
              <div className="w-8 h-8 shrink-0 rounded-lg bg-sky-700 text-white flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
            )}
            {labels && !logoUrl && (
              <span className="text-sm font-bold tracking-tight text-slate-900 truncate">{systemName}</span>
            )}
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-sky-200 cursor-pointer"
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
              const active = currentTab === item.tab;
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.tab);
                    onCloseMobile();
                  }}
                  title={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 rounded-lg text-[13px] cursor-pointer transition-colors ${
                    labels ? 'px-3 py-2' : 'justify-center px-0 py-2.5'
                  } ${
                    active
                      ? 'bg-white text-sky-800 font-semibold ring-1 ring-sky-300'
                      : 'text-slate-600 hover:bg-sky-200 hover:text-slate-900 font-medium'
                  }`}
                >
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-sky-700' : 'text-slate-400'}`} />
                  {labels && <span className="truncate text-left">{item.label}</span>}
                </button>
              );
            })}
        </nav>

        {!isMobile && (
          <div className="shrink-0 border-t border-sky-300 p-2">
            <button
              type="button"
              onClick={onToggleCollapsed}
              title={collapsed ? 'Expandir menu' : 'Recolher menu'}
              aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
              className={`w-full flex items-center gap-3 rounded-lg py-2 text-xs font-medium text-slate-500 hover:bg-sky-200 hover:text-slate-900 cursor-pointer transition-colors ${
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
        className={`hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col bg-sky-100 border-r border-sky-300 transition-[width] duration-200 print:hidden ${
          collapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile: drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 print:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/50" onClick={onCloseMobile} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] flex flex-col bg-sky-100 border-r border-sky-300">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};

import React, { useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  ChartNoAxesCombined,
  ChevronLeft,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Stethoscope,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { CompanySettings, User } from "../../types";
import {
  canViewDashboard,
  canViewClients,
  canAccessGuidesModule,
  canAccessBillingModule,
  canViewCards,
  canViewReports,
  canAccessSystemModule,
  getFirstPermittedTab,
} from "../../utils/formatters";
import { PWAInstallButton } from "../PWAInstallButton";

interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  settings?: CompanySettings;
  currentUser?: User;
  onSwitchUser?: () => void;
  onLogout?: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  settings,
  currentUser,
  onSwitchUser,
  onLogout,
  collapsed,
  onToggleCollapsed,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const systemName = settings?.systemName || "BeneSaúde";
  const homeTab = getFirstPermittedTab(currentUser);

  const items = [
    { tab: "dashboard", label: "Dashboard", icon: LayoutDashboard, allowed: canViewDashboard(currentUser) },
    { tab: "clients", label: "Clientes e Dependentes", icon: UsersRound, allowed: canViewClients(currentUser) },
    { tab: "guides", label: "Guias de Atendimento", icon: Stethoscope, allowed: canAccessGuidesModule(currentUser) },
    { tab: "billing", label: "Cobranças e Boletos", icon: Wallet, allowed: canAccessBillingModule(currentUser) },
    { tab: "cards", label: "Carteirinhas", icon: CreditCard, allowed: canViewCards(currentUser) },
    { tab: "reports", label: "Relatórios", icon: ChartNoAxesCombined, allowed: canViewReports(currentUser) },
    { tab: "cadastros", label: "Sistema", icon: Settings, allowed: canAccessSystemModule(currentUser) },
  ].filter((item) => item.allowed);

  const select = (tab: string) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="bs-mobile-menu-button"
        onClick={() => setMobileOpen(true)}
        aria-label="Abrir menu"
        title="Abrir menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {mobileOpen && (
        <button
          type="button"
          className="bs-sidebar-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-label="Fechar menu"
        />
      )}

      <aside
        className={`bs-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}
        style={{ width: collapsed ? "var(--bs-sidebar-collapsed-width)" : "var(--bs-sidebar-width)" }}
      >
        <div className="flex h-[68px] shrink-0 items-center gap-3 border-b border-white/10 px-4">
          <button
            type="button"
            onClick={() => homeTab && select(homeTab)}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
            title={systemName}
          >
            {settings?.logoUrl ? (
              <img src={settings.logoUrl} alt={systemName} className="h-9 w-9 shrink-0 rounded-md bg-white object-contain p-1" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/10 text-white">
                <ShieldCheck className="h-5 w-5" />
              </span>
            )}
            {!collapsed && <span className="truncate text-[15px] font-semibold tracking-tight text-white">{systemName}</span>}
          </button>
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white md:flex"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white md:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-5" aria-label="Navegação principal">
          {!collapsed && <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Menu principal</p>}
          <div className="space-y-1">
            {items.map(({ tab, label, icon: Icon }) => {
              const active = currentTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => select(tab)}
                  title={collapsed ? label : undefined}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-[13px] transition-colors ${active ? "bg-white/14 font-semibold text-white shadow-sm" : "text-slate-300 hover:bg-white/8 hover:text-white"} ${collapsed ? "justify-center px-2" : ""}`}
                >
                  <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
                  {!collapsed && <span className="truncate">{label}</span>}
                  {!collapsed && active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white" />}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="shrink-0 border-t border-white/10 p-3">
          <div className={`mb-3 flex items-center ${collapsed ? "justify-center" : "justify-between"}`}>
            <PWAInstallButton />
          </div>
          {currentUser && (
            <div className={`flex items-center gap-2 rounded-md bg-white/8 p-2 ${collapsed ? "justify-center" : ""}`}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-semibold text-white">
                {currentUser.name.charAt(0).toUpperCase()}
              </span>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">{currentUser.name}</p>
                  <p className="truncate text-[10px] capitalize text-slate-400">{currentUser.role === "developer" ? "Programador" : currentUser.role}</p>
                </div>
              )}
            </div>
          )}
          <div className={`mt-2 flex gap-1 ${collapsed ? "flex-col" : ""}`}>
            <button
              type="button"
              onClick={onSwitchUser}
              title="Alternar operador"
              className="flex min-h-9 flex-1 items-center justify-center gap-2 rounded-md px-2 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <ArrowLeftRight className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Alternar operador</span>}
            </button>
            <button
              type="button"
              onClick={onLogout}
              title="Bloquear sessão / Sair"
              className="flex min-h-9 items-center justify-center gap-2 rounded-md px-2 text-xs text-slate-300 hover:bg-rose-500/15 hover:text-rose-200"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Sair</span>}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

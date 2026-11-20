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
import { ShieldCheck, Settings, Stethoscope, LogOut, ArrowRightLeft, FileBarChart2, Wallet } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  overdueCount: number;
  guidesCount?: number;
  settings?: CompanySettings;
  dbConnected?: boolean;
  currentUser?: User;
  onSwitchUser?: () => void;
  onLogout?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentTab,
  onSelectTab,
  settings,
  currentUser,
  onSwitchUser,
  onLogout,
}) => {
  const systemName = settings?.systemName || 'BeneSaúde Card';
  const logoUrl = settings?.logoUrl;

  const canAccessDashboard = canViewDashboard(currentUser);
  const canAccessClients = canViewClients(currentUser);
  const canAccessGuides = canAccessGuidesModule(currentUser);
  const canAccessBilling = canAccessBillingModule(currentUser);
  const canAccessCards = canViewCards(currentUser);
  const canAccessReports = canViewReports(currentUser);
  const canAccessCashClosingMenu = canAccessCashClosing(currentUser);
  const canAccessSystem = canAccessSystemModule(currentUser);
  const homeTab = getFirstPermittedTab(currentUser);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-4 xl:px-6 py-2.5 bg-white border-b border-slate-200">
      {/* Zone 1: Brand Wordmark com Logotipo Customizável */}
      <div
        onClick={() => {
          if (homeTab) onSelectTab(homeTab);
        }}
        className={`flex items-center gap-2.5 whitespace-nowrap shrink-0 group ${homeTab ? 'cursor-pointer' : 'cursor-default'}`}
      >
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={systemName}
            className="h-8 max-w-[130px] object-contain rounded-md"
          />
        ) : (
          <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shadow-xs group-hover:bg-sky-700 transition-colors">
            <ShieldCheck className="w-4 h-4" />
          </div>
        )}
        <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900">
          {systemName}
        </span>
      </div>

      {/* Zone 2: Menus agrupados e filtrados 100% por permissões granulares */}
      <nav className="hidden lg:flex items-center gap-3.5 xl:gap-5 2xl:gap-6 text-xs font-medium text-slate-600 min-w-0 overflow-x-auto">
        {canAccessClients && (
          <button
            onClick={() => onSelectTab('clients')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
              currentTab === 'clients'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            Clientes & Dependentes
          </button>
        )}

        {canAccessGuides && (
          <button
            onClick={() => onSelectTab('guides')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 flex items-center gap-1.5 ${
              currentTab === 'guides'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5 text-sky-600" />
            <span>Guias de Atendimento</span>
          </button>
        )}

        {canAccessBilling && (
          <button
            onClick={() => onSelectTab('billing')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 relative ${
              currentTab === 'billing'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            <span>Cobranças & Boletos</span>
          </button>
        )}

        {canAccessCards && (
          <button
            onClick={() => onSelectTab('cards')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
              currentTab === 'cards'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            Carteirinhas
          </button>
        )}

        {canAccessDashboard && (
          <button
            onClick={() => onSelectTab('dashboard')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
              currentTab === 'dashboard'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            Dashboard Gerencial
          </button>
        )}

        {canAccessReports && (
          <button
            onClick={() => onSelectTab('reports')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 flex items-center gap-1.5 ${
              currentTab === 'reports'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            <FileBarChart2 className="w-3.5 h-3.5 text-slate-400" />
            <span>Relatórios</span>
          </button>
        )}

        {canAccessCashClosingMenu && (
          <button
            onClick={() => onSelectTab('cash_closing')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 flex items-center gap-1.5 ${
              currentTab === 'cash_closing'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            <Wallet
              className={`w-3.5 h-3.5 ${
                currentTab === 'cash_closing' ? 'text-sky-600' : 'text-slate-400'
              }`}
            />
            <span>Fechamento de Caixa</span>
          </button>
        )}

        {canAccessSystem && (
          <button
            onClick={() => onSelectTab('cadastros')}
            className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 flex items-center gap-1.5 ${
              currentTab === 'cadastros'
                ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5 text-slate-400" />
            <span>Sistema</span>
          </button>
        )}
      </nav>

      {/* Zone 3: Controle do Operador */}
      <div className="flex items-center gap-2.5 shrink-0">
        <PWAInstallButton />

        {/* Badge do Usuário / Operador Logado */}
        {currentUser && (
          <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
            <div
              onClick={onSwitchUser}
              className="flex items-center gap-2 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors"
              title="Clique para alternar operador"
            >
              <div className="w-6 h-6 rounded-md bg-sky-600 text-white flex items-center justify-center text-[10px] font-bold">
                {currentUser.name.charAt(0).toUpperCase()}
              </div>
              <div className="text-left hidden md:block">
                <span className="text-[11px] font-bold text-slate-800 block leading-tight truncate max-w-[100px]">
                  {currentUser.name.split(' ')[0]}
                </span>
                <span className="text-[9px] text-slate-500 font-semibold uppercase leading-tight">
                  {currentUser.role === 'developer' ? 'Dev' : currentUser.role}
                </span>
              </div>
              <ArrowRightLeft className="w-3 h-3 text-slate-400" />
            </div>

            <button
              onClick={onLogout}
              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
              title="Bloquear sessão / Sair"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};

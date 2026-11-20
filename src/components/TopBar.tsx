import React from 'react';
import { CompanySettings, User } from '../types';
import { getFirstPermittedTab } from '../utils/formatters';
import { ShieldCheck, LogOut, ArrowRightLeft, Menu } from 'lucide-react';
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
  onOpenMenu?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onSelectTab,
  settings,
  currentUser,
  onSwitchUser,
  onLogout,
  onOpenMenu,
}) => {
  const systemName = settings?.systemName || 'BeneSaúde Card';
  const logoUrl = settings?.logoUrl;

  const homeTab = getFirstPermittedTab(currentUser);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 h-14 px-4 xl:px-6 bg-white border-b border-slate-200 print:hidden">
      {/* Mobile: botão do menu + marca (no desktop a marca fica no menu lateral) */}
      <div className="flex items-center gap-2.5 min-w-0 lg:invisible">
        <button
          type="button"
          onClick={onOpenMenu}
          className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          aria-label="Abrir menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div
          onClick={() => {
            if (homeTab) onSelectTab(homeTab);
          }}
          className={`lg:hidden flex items-center gap-2 whitespace-nowrap min-w-0 ${homeTab ? 'cursor-pointer' : 'cursor-default'}`}
        >
          {logoUrl ? (
            <img src={logoUrl} alt={systemName} className="h-7 max-w-[110px] object-contain rounded-md" />
          ) : (
            <div className="w-7 h-7 rounded-lg bg-sky-700 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          )}
          <span className="text-sm font-bold tracking-tight text-slate-900 truncate">{systemName}</span>
        </div>
      </div>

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

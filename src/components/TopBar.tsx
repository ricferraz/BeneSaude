import React from 'react';
import { CompanySettings, User } from '../types';
import { ShieldCheck, Plus, AlertCircle, Settings, Database, Stethoscope, UserCheck, LogOut, ArrowRightLeft } from 'lucide-react';

interface TopBarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  onOpenNewClient: () => void;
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
  onOpenNewClient,
  overdueCount,
  guidesCount = 0,
  settings,
  dbConnected = false,
  currentUser,
  onSwitchUser,
  onLogout,
}) => {
  const systemName = settings?.systemName || 'BeneSaúde Card';
  const logoUrl = settings?.logoUrl;

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-6 px-6 py-2.5 bg-white border-b border-slate-200">
      {/* Zone 1: Brand Wordmark com Logotipo Customizável */}
      <div 
        onClick={() => onSelectTab('dashboard')} 
        className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0 group"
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

      {/* Zone 2: Menus agrupados e limpos */}
      <nav className="hidden lg:flex items-center gap-6 text-xs font-medium text-slate-600">
        <button
          onClick={() => onSelectTab('dashboard')}
          className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
            currentTab === 'dashboard'
              ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
              : 'hover:text-slate-900'
          }`}
        >
          Painel Geral
        </button>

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

        {/* Novo Menu: Guias de Atendimento */}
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

        <button
          onClick={() => onSelectTab('billing')}
          className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 relative ${
            currentTab === 'billing'
              ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
              : 'hover:text-slate-900'
          }`}
        >
          <span>Cobranças & Boletos</span>
          {overdueCount > 0 && (
            <span className="ml-1.5 inline-flex items-center text-xs font-semibold text-rose-600">
              ({overdueCount})
            </span>
          )}
        </button>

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

        <button
          onClick={() => onSelectTab('usages')}
          className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
            currentTab === 'usages'
              ? 'text-sky-600 border-b-2 border-sky-600 font-semibold'
              : 'hover:text-slate-900'
          }`}
        >
          Extrato de Uso
        </button>
      </nav>

      {/* Zone 3: Ação Primária, Status DB & Controle do Operador */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('cadastros')}
          className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
            dbConnected
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
          }`}
          title={dbConnected ? 'PostgreSQL conectado e ativo' : 'Operando em modo local. Clique para ver instruções.'}
        >
          <Database className={`w-3.5 h-3.5 ${dbConnected ? 'text-emerald-600' : 'text-amber-600'}`} />
          <span>{dbConnected ? 'PostgreSQL Ativo' : 'Modo Local'}</span>
        </button>

        {overdueCount > 0 && (
          <button
            onClick={() => onSelectTab('billing')}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Ver mensalidades em atraso para cobrança imediata"
          >
            <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>{overdueCount} em Atraso</span>
          </button>
        )}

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
                  {currentUser.role}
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

        <button
          onClick={onOpenNewClient}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 active:scale-98 transition-all shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Novo Cliente</span>
        </button>
      </div>
    </header>
  );
};

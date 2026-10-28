import React, { useState } from 'react';
import { Plan, Partner, Client, CompanySettings, User } from '../types';
import { PlansView } from './PlansView';
import { PartnersView } from './PartnersView';
import { CompanySettingsView } from './CompanySettingsView';
import { UsersManagementView } from './UsersManagementView';
import { Layers, Building2, Settings, Users } from 'lucide-react';
import { DatabaseStatus } from '../services/api';

interface CadastrosViewProps {
  plans: Plan[];
  partners: Partner[];
  clients: Client[];
  settings: CompanySettings;
  users: User[];
  currentUser: User;
  onUpdateUsers: (updatedUsers: User[]) => void;
  showToast: (msg: string) => void;
  onSaveSettings: (updated: CompanySettings) => void;
  onResetSettings?: () => void;
  onOpenNewPlan: () => void;
  onEditPlan: (plan: Plan) => void;
  onDeletePlan: (planId: string) => void;
  onOpenNewPartner: () => void;
  onEditPartner: (partner: Partner) => void;
  onDeletePartner: (partnerId: string) => void;
  dbStatus?: DatabaseStatus | null;
  onRefreshDbStatus?: () => void;
}

export const CadastrosView: React.FC<CadastrosViewProps> = ({
  plans,
  partners,
  clients,
  settings,
  users,
  currentUser,
  onUpdateUsers,
  showToast,
  onSaveSettings,
  onResetSettings,
  onOpenNewPlan,
  onEditPlan,
  onDeletePlan,
  onOpenNewPartner,
  onEditPartner,
  onDeletePartner,
  dbStatus,
  onRefreshDbStatus,
}) => {
  const [activeTab, setActiveTab] = useState<'settings' | 'plans' | 'partners' | 'users'>('settings');

  return (
    <div className="space-y-6">
      {/* Top Header com Seletor Agrupado do Sistema */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <span>Gestão do Sistema</span>
            <span className="text-xs font-normal text-slate-400">· {settings.systemName}</span>
          </h2>
          <p className="text-xs text-slate-500">
            Gerenciamento administrativo da empresa, controle de usuários (RBAC), planos e parceiros credenciados.
          </p>
        </div>

        {/* Segmented Control das Sub-Abas do Sistema */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl flex-wrap">
          <button
            onClick={() => setActiveTab('settings')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-white text-sky-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Configurações</span>
          </button>

          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'users'
                ? 'bg-white text-sky-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Usuários & Acessos ({users.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('plans')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'plans'
                ? 'bg-white text-sky-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Planos ({plans.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('partners')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'partners'
                ? 'bg-white text-sky-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Parceiros Credenciados ({partners.length})</span>
          </button>
        </div>
      </div>

      {/* Renderização do Conteúdo Selecionado */}
      {activeTab === 'settings' && (
        <CompanySettingsView
          settings={settings}
          onSaveSettings={onSaveSettings}
          onResetDefaults={onResetSettings}
          dbStatus={dbStatus}
          onRefreshDbStatus={onRefreshDbStatus}
        />
      )}

      {activeTab === 'users' && (
        <UsersManagementView
          users={users}
          currentUser={currentUser}
          onUpdateUsers={onUpdateUsers}
          showToast={showToast}
        />
      )}

      {activeTab === 'plans' && (
        <PlansView
          plans={plans}
          clients={clients}
          onOpenNewPlan={onOpenNewPlan}
          onEditPlan={onEditPlan}
          onDeletePlan={onDeletePlan}
        />
      )}

      {activeTab === 'partners' && (
        <PartnersView
          partners={partners}
          onOpenNewPartner={onOpenNewPartner}
          onEditPartner={onEditPartner}
          onDeletePartner={onDeletePartner}
        />
      )}
    </div>
  );
};

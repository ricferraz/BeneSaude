import React, { useState } from 'react';
import { Plan, Partner, Client, CompanySettings, User, Invoice, MedicalGuide, BenefitUsage } from '../types';
import { PlansView } from './PlansView';
import { PartnersView } from './PartnersView';
import { CompanySettingsView } from './CompanySettingsView';
import { UsersManagementView } from './UsersManagementView';
import { DatabaseSettingsView } from './DatabaseSettingsView';
import { AuditLogsView } from './AuditLogsView';
import { canViewAuditLogs } from '../utils/formatters';
import { Layers, Building2, Settings, Users, ShieldAlert, Database, History } from 'lucide-react';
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
  invoices?: Invoice[];
  guides?: MedicalGuide[];
  usages?: BenefitUsage[];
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
  invoices,
  guides,
  usages,
}) => {
  const isDeveloper = currentUser?.role === 'developer';
  const canSettings = Boolean(isDeveloper || currentUser?.permissions?.systemSettings);
  const canUsers = Boolean(isDeveloper || currentUser?.permissions?.usersManage);
  const canPlans = Boolean(isDeveloper || currentUser?.permissions?.plansManage);
  const canPartners = Boolean(isDeveloper || currentUser?.permissions?.partnersManage);
  const canAuditLogs = canViewAuditLogs(currentUser);

  const getInitialTab = (): 'settings' | 'plans' | 'partners' | 'users' | 'audit' | 'database' => {
    if (canSettings) return 'settings';
    if (canUsers) return 'users';
    if (canPlans) return 'plans';
    if (canPartners) return 'partners';
    if (canAuditLogs) return 'audit';
    if (isDeveloper) return 'database';
    return 'settings';
  };

  const [activeTab, setActiveTab] = useState<'settings' | 'plans' | 'partners' | 'users' | 'audit' | 'database'>(getInitialTab);

  const hasAnyPermission = canSettings || canUsers || canPlans || canPartners || canAuditLogs || isDeveloper;

  if (!hasAnyPermission) {
    return (
      <div className="my-12 max-w-md mx-auto rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h3 className="mb-1 text-base font-bold text-slate-900">Acesso Restrito ao Sistema</h3>
        <p className="text-xs leading-relaxed text-slate-500">
          Seu perfil não possui permissões administrativas para visualizar ou editar nenhum módulo do sistema.
        </p>
      </div>
    );
  }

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
            Gerenciamento administrativo da empresa, controle de usuários (RBAC), auditoria, planos e parceiros credenciados.
          </p>
        </div>

        {/* Segmented Control das Sub-Abas do Sistema filtradas por Permissão */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl flex-wrap">
          {canSettings && (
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
          )}

          {canUsers && (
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
          )}

          {canPlans && (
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
          )}

          {canPartners && (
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
          )}

          {canAuditLogs && (
            <button
              onClick={() => setActiveTab('audit')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                activeTab === 'audit'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Log de Auditoria</span>
            </button>
          )}

          {isDeveloper && (
            <button
              onClick={() => setActiveTab('database')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                activeTab === 'database'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 hover:text-emerald-950 hover:bg-emerald-50'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Banco de Dados</span>
              <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 bg-emerald-900/20 rounded text-emerald-800">
                Dev
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Renderização do Conteúdo Selecionado com Proteção Individual */}
      {activeTab === 'settings' && canSettings && (
        <CompanySettingsView
          settings={settings}
          onSaveSettings={onSaveSettings}
          onResetDefaults={onResetSettings}
        />
      )}

      {activeTab === 'users' && canUsers && (
        <UsersManagementView
          users={users}
          currentUser={currentUser}
          onUpdateUsers={onUpdateUsers}
          showToast={showToast}
        />
      )}

      {activeTab === 'plans' && canPlans && (
        <PlansView
          plans={plans}
          clients={clients}
          onOpenNewPlan={onOpenNewPlan}
          onEditPlan={onEditPlan}
          onDeletePlan={onDeletePlan}
        />
      )}

      {activeTab === 'partners' && canPartners && (
        <PartnersView
          partners={partners}
          onOpenNewPartner={onOpenNewPartner}
          onEditPartner={onEditPartner}
          onDeletePartner={onDeletePartner}
        />
      )}

      {activeTab === 'audit' && canAuditLogs && (
        <AuditLogsView
          currentUser={currentUser}
          users={users}
          settings={settings}
          variant="system"
          showToast={showToast}
        />
      )}

      {activeTab === 'database' && isDeveloper && (
        <DatabaseSettingsView
          dbStatus={dbStatus}
          onRefreshDbStatus={onRefreshDbStatus}
          showToast={showToast}
          fallbackData={{
            settings,
            plans,
            partners,
            clients,
            invoices: invoices || [],
            guides: guides || [],
            users,
            usages: usages || [],
          }}
        />
      )}
    </div>
  );
};

import React, { useMemo } from 'react';
import { Client, Invoice, Plan, CompanySettings, Dependent, User } from '../types';
import {
  formatCurrency,
  calculateDependentAgeStatus,
  calculateOverdueSummary,
  getEffectiveClientStatus,
  isInvoiceOverdue,
  canViewDashboardAdhesionsChurnWidget,
  canCreateEditClients,
  canViewClients,
  canAccessBillingModule,
  canViewReports,
} from '../utils/formatters';
import { AdhesionsChurnWidget } from './AdhesionsChurnWidget';
import { MonthlyRevenueChartWidget } from './MonthlyRevenueChartWidget';
import {
  Users, TrendingUp, AlertCircle, ArrowRight, Clock, Sparkles, ShieldAlert
} from 'lucide-react';

interface DashboardViewProps {
  clients: Client[];
  invoices: Invoice[];
  plans: Plan[];
  onSelectTab: (tab: string) => void;
  onSelectClient: (client: Client) => void;
  onOpenPixModal: (invoice: Invoice) => void;
  onPromoteDependent?: (dependent: Dependent, titularClient: Client) => void;
  settings?: CompanySettings;
  currentUser?: User | null;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  clients,
  invoices,
  plans,
  onSelectTab,
  onSelectClient,
  onOpenPixModal,
  onPromoteDependent,
  settings,
  currentUser,
}) => {
  const canViewAdhesionsChurnWidget = canViewDashboardAdhesionsChurnWidget(currentUser);
  const canCreateClient = canCreateEditClients(currentUser);
  const canAccessClients = canViewClients(currentUser);
  const canAccessBilling = canAccessBillingModule(currentUser);
  const canAccessReports = canViewReports(currentUser);
  // Cálculos de métricas considerando clientes com contrato vigente (não cancelados)
  const activeClients = clients.filter((c) => c.status !== 'cancelled');
  const totalTitulares = activeClients.length;
  const totalDependentes = activeClients.reduce((acc, c) => acc + c.dependents.length, 0);
  const totalCartoesEmitidos = totalTitulares + totalDependentes;

  // Faturas e Inadimplência (Fonte Única da Verdade - exclui clientes cancelados)
  const {
    overdueInvoices,
    overdueCount,
    totalOverdueAmount,
    distinctClientsCount,
  } = calculateOverdueSummary(clients, invoices);

  // Receita mensal projetada (dependentes são 100% isentos)
  const totalMonthlyProjected = activeClients.reduce((acc, c) => {
    const plan = plans.find((p) => p.id === c.planId) || plans[0];
    return acc + (plan?.basePrice || 0);
  }, 0);

  // Dependentes Filho(a) não-PCD que atingiram 21 anos ou estão a menos de 90 dias do limite
  const dependentAgeAlerts = useMemo(() => {
    const list: Array<{
      dep: Dependent;
      titular: Client;
      status: ReturnType<typeof calculateDependentAgeStatus>;
    }> = [];

    activeClients.forEach((client) => {
      client.dependents.forEach((dep) => {
        const ageStatus = calculateDependentAgeStatus(dep.birthDate, dep.isPcd, dep.relationship);
        if (ageStatus.status === 'expired' || ageStatus.status === 'warning_90') {
          list.push({ dep, titular: client, status: ageStatus });
        }
      });
    });

    return list.sort((a, b) => a.status.daysRemaining - b.status.daysRemaining);
  }, [activeClients]);

  const expiredCount = dependentAgeAlerts.filter((item) => item.status.status === 'expired').length;
  const warningCount = dependentAgeAlerts.filter((item) => item.status.status === 'warning_90').length;

  return (
    <div className="space-y-6">
      {/* Banner de Alerta de Dependentes Próximos ou com 21 Anos Completos */}
      {dependentAgeAlerts.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-50 via-amber-100/50 to-white border border-amber-300 shadow-xs">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-amber-950">
                    Alerta de Limite de Idade de Dependentes (21 Anos): {dependentAgeAlerts.length} caso(s)
                  </h3>
                  {expiredCount > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                      {expiredCount} Expirado(s)
                    </span>
                  )}
                  {warningCount > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 border border-amber-300">
                      {warningCount} &lt; 90 dias
                    </span>
                  )}
                </div>
                <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                  Por regra de negócio, dependentes com parentesco <strong>Filho(a)</strong> não-PCD são isentos até completarem 21 anos (demais parentescos possuem isenção irrestrita). Casos que atingiram ou estão a menos de 90 dias do limite devem ser transferidos para um plano individual.
                </p>
                {dependentAgeAlerts[0] && (
                  <div className="mt-2 text-[11px] text-amber-950 bg-white/70 px-2.5 py-1 rounded-lg border border-amber-200 inline-block">
                    Mais urgente:{' '}
                    <strong>{dependentAgeAlerts[0].dep.name}</strong> (Titular: {dependentAgeAlerts[0].titular.name}) ·{' '}
                    <span className="font-semibold text-rose-700">
                      {dependentAgeAlerts[0].status.status === 'expired'
                        ? `Atingiu 21 anos em ${dependentAgeAlerts[0].status.limitDate}`
                        : `Faltam ${dependentAgeAlerts[0].status.daysRemaining} dias (${dependentAgeAlerts[0].status.limitDate})`}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto shrink-0 flex-wrap">
              {canCreateClient && dependentAgeAlerts[0] && onPromoteDependent && (
                <button
                  type="button"
                  onClick={() => onPromoteDependent(dependentAgeAlerts[0].dep, dependentAgeAlerts[0].titular)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs transition-colors cursor-pointer"
                  title="Abrir formulário de cadastro preenchido para novo titular"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Contratar Plano Individual</span>
                </button>
              )}

              {canAccessReports && (
                <button
                  type="button"
                  onClick={() => onSelectTab('reports')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-amber-950 bg-amber-200 hover:bg-amber-300 border border-amber-300 rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <span>Ver Relatório de Limites</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Banner Prioritário de Alerta de Mensalidades em Atraso */}
      {overdueCount > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-rose-50 via-rose-100/60 to-white border border-rose-200 shadow-xs">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-rose-950">
                    Alerta de Inadimplência: {overdueCount} mensalidade(s) em atraso ({distinctClientsCount} {distinctClientsCount === 1 ? 'cliente' : 'clientes'})
                  </h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-200 text-rose-900">
                    Cartões Suspensos
                  </span>
                </div>
                <p className="text-xs text-rose-800 mt-0.5">
                  Total de <span className="font-mono font-bold">{formatCurrency(totalOverdueAmount)}</span> pendente de recebimento. Envie cobrança via WhatsApp ou gere o código Pix para desbloquear o benefício dos clientes.
                </p>
              </div>
            </div>

            {canAccessBilling && (
              <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0">
                <button
                  onClick={() => onSelectTab('billing')}
                  className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <span>Acessar Cobranças & Mensalidades</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Grid de KPIs Financeiros e Operacionais (3 Colunas Balanceadas) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Clientes & Dependentes */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Base de Beneficiários</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {totalCartoesEmitidos}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5">
            <span className="font-semibold text-slate-700">{totalTitulares} titulares</span>
            <span>·</span>
            <span>{totalDependentes} dependentes</span>
          </div>
        </div>

        {/* Card 2: Receita Mensal Recorrente */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Receita Mensal Prevista</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {formatCurrency(totalMonthlyProjected)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Recorrência média de mensalidades ativas
          </div>
        </div>

        {/* Card 3: Total em Atraso */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Inadimplência em Aberto</span>
            <AlertCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className={`text-2xl font-bold font-mono tabular-nums ${overdueCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {formatCurrency(totalOverdueAmount)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {overdueCount > 0
              ? `${overdueCount} fatura(s) vencida(s) · ${distinctClientsCount} cliente(s)`
              : '0 fatura(s) vencida(s) no momento'}
          </div>
        </div>
      </div>

      {/* Gráfico de Barras Comparativo: Receitas Recebidas nos Últimos 6 Meses (Mensalidades vs. Guias) */}
      <MonthlyRevenueChartWidget invoices={invoices} />

      {/* Widget Combinado: Evolução Mensal de Adesões & Churn Rate (Controlado por Permissão Granular) */}
      {canViewAdhesionsChurnWidget && (
        <AdhesionsChurnWidget clients={clients} />
      )}

      {/* Seção de Clientes Recentes em Largura Total */}
      <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Clientes Recentes & Status da Assinatura
            </h4>
            <p className="text-[11px] text-slate-500">
              Acesse o perfil, carteirinhas da família e histórico financeiro
            </p>
          </div>
          {canAccessClients && (
            <button
              onClick={() => onSelectTab('clients')}
              className="text-xs font-semibold text-sky-600 hover:text-sky-700 flex items-center gap-1 cursor-pointer"
            >
              <span>Ver Todos ({activeClients.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Titular</th>
                  <th className="px-3.5 py-2.5 font-semibold">Dependentes</th>
                  <th className="px-3.5 py-2.5 font-semibold">Vencimento</th>
                  <th className="px-3.5 py-2.5 font-semibold">Status</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeClients.slice(0, 4).map((client) => {
                  const effectiveStatus = getEffectiveClientStatus(client, invoices);
                  const clientOverdueCount = invoices.filter(
                    (inv) => inv.clientId === client.id && isInvoiceOverdue(inv)
                  ).length;
                  const isBlocked = effectiveStatus === 'overdue' || effectiveStatus === 'blocked';
                  return (
                    <tr
                      key={client.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-900">{client.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          CPF: {client.cpf}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {client.dependents.length > 0 ? (
                          <span>{client.dependents.length} pessoa(s)</span>
                        ) : (
                          <span className="text-slate-400">Individual</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-600">
                        Dia {client.dueDay}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                          isBlocked
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {isBlocked
                            ? clientOverdueCount > 0
                              ? `Em Atraso (${clientOverdueCount})`
                              : 'Em Atraso'
                            : 'Em Dia'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {canAccessClients && (
                          <button
                            onClick={() => onSelectClient(client)}
                            className="px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-md transition-colors cursor-pointer"
                          >
                            Ver Perfil
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
    </div>
  );
};

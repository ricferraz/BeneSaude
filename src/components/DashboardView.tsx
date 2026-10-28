import React from 'react';
import { Client, Invoice, BenefitUsage, Plan, CompanySettings } from '../types';
import { formatCurrency, formatDateBR, calculateDependentsBilling } from '../utils/formatters';
import {
  Users, UserCheck, CreditCard, AlertCircle, TrendingUp, PiggyBank,
  ArrowRight, Smartphone, CheckCircle, Activity, Plus
} from 'lucide-react';

interface DashboardViewProps {
  clients: Client[];
  invoices: Invoice[];
  usages: BenefitUsage[];
  plans: Plan[];
  onSelectTab: (tab: string) => void;
  onOpenNewClient: () => void;
  onOpenNewUsage: () => void;
  onSelectClient: (client: Client) => void;
  onOpenPixModal: (invoice: Invoice) => void;
  settings?: CompanySettings;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  clients,
  invoices,
  usages,
  plans,
  onSelectTab,
  onOpenNewClient,
  onOpenNewUsage,
  onSelectClient,
  onOpenPixModal,
  settings,
}) => {
  // Cálculos de métricas considerando clientes com contrato vigente (não cancelados)
  const activeClients = clients.filter((c) => c.status !== 'cancelled');
  const totalTitulares = activeClients.length;
  const totalDependentes = activeClients.reduce((acc, c) => acc + c.dependents.length, 0);
  const totalCartoesEmitidos = totalTitulares + totalDependentes;

  // Faturas e Inadimplência
  const overdueInvoices = invoices.filter((inv) => inv.status === 'overdue');
  const totalOverdueAmount = overdueInvoices.reduce((acc, inv) => acc + inv.totalAmount, 0);

  const totalMonthlyProjected = activeClients.reduce((acc, c) => {
    const plan = plans.find((p) => p.id === c.planId) || plans[0];
    const billing = calculateDependentsBilling(c.dependents, plan);
    return acc + plan.basePrice + billing.totalDependentsAmount;
  }, 0);

  const totalEconomiaClientes = usages.reduce((acc, u) => acc + u.savings, 0);

  // Categorias de uso
  const usageCategories = [
    { key: 'consultation', label: 'Consultas Médicas', count: usages.filter((u) => u.category === 'consultation').length },
    { key: 'exam', label: 'Exames Laboratoriais', count: usages.filter((u) => u.category === 'exam').length },
    { key: 'pharmacy', label: 'Descontos Farmácia', count: usages.filter((u) => u.category === 'pharmacy').length },
    { key: 'dental', label: 'Odontologia', count: usages.filter((u) => u.category === 'dental').length },
  ];

  return (
    <div className="space-y-6">
      {/* Banner Prioritário de Alerta de Mensalidades em Atraso */}
      {overdueInvoices.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-rose-50 via-rose-100/60 to-white border border-rose-200 shadow-xs">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-rose-950">
                    Alerta de Inadimplência: {overdueInvoices.length} mensalidade(s) em atraso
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

            <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0">
              <button
                onClick={() => onSelectTab('billing')}
                className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <span>Acessar Cobranças & Mensalidades</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grid de KPIs Financeiros e Operacionais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
          <div className={`text-2xl font-bold font-mono tabular-nums ${overdueInvoices.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {formatCurrency(totalOverdueAmount)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {overdueInvoices.length} fatura(s) vencida(s) no momento
          </div>
        </div>

        {/* Card 4: Economia Gerada aos Clientes */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Economia Entregue</span>
            <PiggyBank className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-700 tabular-nums">
            {formatCurrency(totalEconomiaClientes)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Descontos reais gerados na rede credenciada
          </div>
        </div>
      </div>

      {/* Seção Central: Ações Rápidas + Distribuição de Usos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Painel Esquerdo: Distribuição dos Benefícios Utilizados */}
        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Utilização da Rede por Categoria
              </h4>
              <p className="text-[11px] text-slate-500">
                Volume de atendimentos com desconto realizados
              </p>
            </div>
            <Activity className="w-4 h-4 text-slate-400" />
          </div>

          <div className="space-y-3.5">
            {usageCategories.map((cat) => {
              const totalUsagesCount = usages.length || 1;
              const pct = Math.round((cat.count / totalUsagesCount) * 100);
              return (
                <div key={cat.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-700 font-medium">{cat.label}</span>
                    <span className="font-mono text-slate-900 tabular-nums font-bold">
                      {cat.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-600 rounded-full transition-all duration-500"
                      style={{ width: `${Math.max(8, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex justify-between items-center">
            <span className="text-xs text-slate-500">Deseja cadastrar novo atendimento?</span>
            <button
              onClick={onOpenNewUsage}
              className="text-xs font-semibold text-sky-600 hover:text-sky-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Registrar Uso</span>
            </button>
          </div>
        </div>

        {/* Painel Direito: Clientes Recentes & Atalhos Operacionais */}
        <div className="lg:col-span-2 p-5 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Clientes Recentes & Status da Assinatura
              </h4>
              <p className="text-[11px] text-slate-500">
                Acesse o perfil, carteirinhas da família e histórico
              </p>
            </div>
            <button
              onClick={() => onSelectTab('clients')}
              className="text-xs font-semibold text-sky-600 hover:text-sky-700 flex items-center gap-1 cursor-pointer"
            >
              <span>Ver Todos ({activeClients.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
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
                  const isBlocked = client.status === 'overdue' || client.status === 'blocked';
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
                          {isBlocked ? 'Em Atraso' : 'Em Dia'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          onClick={() => onSelectClient(client)}
                          className="px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-md transition-colors cursor-pointer"
                        >
                          Ver Perfil
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useMemo } from 'react';
import { Client, Plan, Invoice, User as UserType } from '../types';
import {
  formatCurrency,
  formatDateBR,
  calculateDependentsBilling,
  getClientCode,
  getEffectiveClientStatus,
  isInvoiceOverdue,
  canCreateEditClients,
  canViewCards,
  canViewBilling,
  canSettlePayments,
} from '../utils/formatters';
import {
  Search, Plus, Users, CreditCard, ChevronRight,
  Smartphone
} from 'lucide-react';

interface ClientsListViewProps {
  clients: Client[];
  plans: Plan[];
  invoices: Invoice[];
  currentUser?: UserType | null;
  onOpenNewClient: () => void;
  onSelectClient: (client: Client) => void;
  onOpenCardModal: (client: Client) => void;
  onOpenPixModal: (invoice: Invoice) => void;
}

export const ClientsListView: React.FC<ClientsListViewProps> = ({
  clients,
  plans,
  invoices,
  currentUser,
  onOpenNewClient,
  onSelectClient,
  onOpenCardModal,
  onOpenPixModal,
}) => {
  const canCreateClient = canCreateEditClients(currentUser);
  const canAccessCards = canViewCards(currentUser);
  const canAccessBilling = canViewBilling(currentUser) || canSettlePayments(currentUser);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'overdue' | 'cancelled'>('all');
  const [clientTypeFilter, setClientTypeFilter] = useState<'all' | 'conveniado' | 'particular'>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');

  // Contadores baseados no status efetivo (sincronizado com faturas vencidas)
  const cancelledCount = clients.filter((c) => getEffectiveClientStatus(c, invoices) === 'cancelled').length;
  const overdueCount = clients.filter((c) => {
    const s = getEffectiveClientStatus(c, invoices);
    return s === 'overdue' || s === 'blocked';
  }).length;
  const activeCount = clients.filter((c) => getEffectiveClientStatus(c, invoices) === 'active').length;
  const totalNonCancelled = clients.length - cancelledCount;
  const conveniadoCount = clients.filter((c) => c.clientType !== 'particular').length;
  const particularCount = clients.filter((c) => c.clientType === 'particular').length;

  // Filtragem em tempo real (oculta cancelados por padrão na aba "all")
  const filteredClients = useMemo(() => {
    const cleanSearch = searchTerm.trim().toLowerCase();
    return clients.filter((client) => {
      const effectiveStatus = getEffectiveClientStatus(client, invoices);
      // Busca por nome do titular, dependente, CPF, cartão, código do cliente ou identificador do boleto
      const matchSearch =
        client.name.toLowerCase().includes(cleanSearch) ||
        client.cpf.includes(searchTerm) ||
        client.cardNumber.includes(searchTerm) ||
        (client.clientCode && client.clientCode.includes(searchTerm.trim())) ||
        (cleanSearch.startsWith('bol') && (
          (client.clientCode && cleanSearch.includes(client.clientCode.toLowerCase())) ||
          invoices.some((inv) => inv.clientId === client.id && inv.boletoCode && inv.boletoCode.toLowerCase().includes(cleanSearch))
        )) ||
        client.dependents.some((d) =>
          d.name.toLowerCase().includes(cleanSearch) || d.cpf.includes(searchTerm)
        );

      // Filtro de modalidade (Conveniado ou Particular)
      const matchClientType =
        clientTypeFilter === 'all'
          ? true
          : clientTypeFilter === 'particular'
          ? client.clientType === 'particular'
          : client.clientType !== 'particular';

      // Filtro de status (regra confirmada: cancelados ocultos por padrão)
      const matchStatus =
        statusFilter === 'all'
          ? effectiveStatus !== 'cancelled'
          : statusFilter === 'active'
          ? effectiveStatus === 'active'
          : statusFilter === 'overdue'
          ? (effectiveStatus === 'overdue' || effectiveStatus === 'blocked')
          : effectiveStatus === 'cancelled';

      // Filtro de plano
      const matchPlan = planFilter === 'all' || client.planId === planFilter;

      return matchSearch && matchClientType && matchStatus && matchPlan;
    });
  }, [clients, invoices, searchTerm, statusFilter, clientTypeFilter, planFilter]);

  return (
    <div className="space-y-5">
      {/* Top Header & Ações */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Clientes Titulares & Dependentes
          </h2>
          <p className="text-xs text-slate-500">
            Gerenciamento de contratos, vínculos familiares e emissão de cartões de benefícios.
          </p>
        </div>

        {canCreateClient && (
          <button
            onClick={onOpenNewClient}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Cadastrar Novo Cliente</span>
          </button>
        )}
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Campo de Busca Principal */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nome do cliente, dependente, CPF ou número do cartão..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
              >
                Limpar
              </button>
            )}
          </div>

          {/* Filtro por Plano */}
          <div className="w-full md:w-56">
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
            >
              <option value="all">Todos os Planos</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filtros Segmentados de Modalidade e Status */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            {/* Modalidade */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                onClick={() => setClientTypeFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  clientTypeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos ({clients.length})
              </button>
              <button
                onClick={() => setClientTypeFilter('conveniado')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  clientTypeFilter === 'conveniado'
                    ? 'bg-white text-sky-800 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Conveniados ({conveniadoCount})
              </button>
              <button
                onClick={() => setClientTypeFilter('particular')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  clientTypeFilter === 'particular'
                    ? 'bg-white text-amber-800 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Particulares ({particularCount})
              </button>
            </div>

            {/* Status (oculta cancelados por padrão na aba Ativos) */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                onClick={() => setStatusFilter('all')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ativos ({totalNonCancelled})
              </button>
              <button
                onClick={() => setStatusFilter('active')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  statusFilter === 'active'
                    ? 'bg-white text-emerald-800 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Em Dia ({activeCount})
              </button>
              <button
                onClick={() => setStatusFilter('overdue')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  statusFilter === 'overdue'
                    ? 'bg-white text-rose-700 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Em Atraso ({overdueCount})
              </button>
              <button
                onClick={() => setStatusFilter('cancelled')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  statusFilter === 'cancelled'
                    ? 'bg-white text-slate-800 shadow-xs font-semibold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Cancelados ({cancelledCount})
              </button>
            </div>
          </div>

          <div className="text-xs text-slate-500">
            Exibindo <span className="font-bold text-slate-800">{filteredClients.length}</span> cliente(s)
          </div>
        </div>
      </div>

      {/* Tabela de Clientes */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredClients.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            Nenhum cliente encontrado para os critérios de busca especificados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold">Cliente Titular</th>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold">Modalidade</th>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold">Dependentes</th>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold">Plano / Vínculo</th>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold">Mensalidade Total</th>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold">Vencimento</th>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-[11px] uppercase tracking-wide font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredClients.map((client) => {
                  const isParticular = client.clientType === 'particular';
                  const plan = plans.find((p) => p.id === client.planId) || plans[0];
                  const billing = calculateDependentsBilling(client.dependents, plan);
                  const totalMonthly = isParticular ? 0 : plan.basePrice + billing.totalDependentsAmount;
                  const effectiveStatus = getEffectiveClientStatus(client, invoices);
                  const isOverdue = effectiveStatus === 'overdue' || effectiveStatus === 'blocked';

                  // Fatura em atraso deste cliente, se houver
                  const overdueInv = invoices.find(
                    (inv) => inv.clientId === client.id && isInvoiceOverdue(inv)
                  );

                  return (
                    <tr
                      key={client.id}
                      className="hover:bg-slate-50/80 transition-colors group"
                    >
                      {/* Titular */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                            isParticular ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-700'
                          }`}>
                            {client.name.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                onClick={() => onSelectClient(client)}
                                className="font-bold text-slate-900 hover:text-sky-700 cursor-pointer transition-colors"
                              >
                                {client.name}
                              </span>
                              <span
                                className={`font-mono text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                                  isParticular
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-sky-50 text-sky-800 border-sky-200'
                                }`}
                                title="Código Único de Identificação"
                              >
                                Cód. {client.clientCode || getClientCode(client)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              CPF: {client.cpf}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Modalidade & Data de Adesão */}
                      <td className="px-4 py-3">
                        {isParticular ? (
                          <div className="space-y-0.5">
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                              Particular
                            </span>
                            <div className="text-[10px] text-slate-400">Atendimento avulso</div>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 border border-sky-200">
                              Conveniado
                            </span>
                            {client.membershipDate && (
                              <div className="text-[10px] text-slate-500">
                                Adesão: {formatDateBR(client.membershipDate)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Dependentes */}
                      <td className="px-4 py-3">
                        {client.dependents.length > 0 ? (
                          <div
                            onClick={() => onSelectClient(client)}
                            className="inline-flex items-center gap-1.5 px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded-md text-slate-700 cursor-pointer transition-colors"
                          >
                            <Users className="w-3.5 h-3.5 text-sky-600" />
                            <span className="font-semibold">{client.dependents.length}</span>
                            <span className="text-[11px] text-slate-500">familiar(es)</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">Sem dependentes</span>
                        )}
                      </td>

                      {/* Plano */}
                      <td className="px-4 py-3">
                        {isParticular ? (
                          <div>
                            <div className="font-medium text-slate-700">Avulso (Sem Plano)</div>
                            <div className="text-[11px] text-slate-400">Sem carteirinha</div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-800">{plan.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              Nº {client.cardNumber}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Mensalidade */}
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {isParticular ? (
                          <div>
                            <div className="font-semibold text-slate-400">R$ 0,00</div>
                            <div className="text-[10px] text-slate-400 font-sans">Sem mensalidade</div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-bold text-slate-900">
                              {formatCurrency(totalMonthly)}
                            </div>
                            {client.dependents.length > 0 && (
                              <div className="text-[10px] text-slate-400">
                                {billing.exemptCount > 0 ? `${billing.exemptCount} isento(s) · ` : ''}
                                {billing.chargeableCount > 0 ? `${billing.chargeableCount} cobrado(s)` : 'Sem adicionais'}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Vencimento */}
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {isParticular ? (
                          <span className="text-slate-400 font-sans">-</span>
                        ) : (
                          `Todo dia ${client.dueDay}`
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3">
                        {isParticular ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase bg-emerald-100 text-emerald-700">
                            Ativo
                          </span>
                        ) : (
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                            client.status === 'cancelled'
                              ? 'bg-slate-200 text-slate-700'
                              : isOverdue
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {client.status === 'cancelled'
                              ? 'Cancelado'
                              : isOverdue
                              ? 'Em Atraso'
                              : 'Em Dia'}
                          </span>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {canAccessBilling && !isParticular && isOverdue && overdueInv && (
                            <button
                              onClick={() => onOpenPixModal(overdueInv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md transition-colors cursor-pointer"
                              title="Cobrança via Pix ou WhatsApp"
                            >
                              <Smartphone className="w-3.5 h-3.5 text-rose-600" />
                              <span>Cobrar</span>
                            </button>
                          )}

                          {canAccessCards && !isParticular && (
                            <button
                              onClick={() => onOpenCardModal(client)}
                              className="p-1.5 text-slate-600 hover:text-sky-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                              title="Ver Carteirinha Digital"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            onClick={() => onSelectClient(client)}
                            className="p-1.5 text-slate-600 hover:text-sky-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            title="Ver Perfil Completo"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

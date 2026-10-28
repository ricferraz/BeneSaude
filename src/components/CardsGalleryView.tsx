import React, { useState, useMemo } from 'react';
import { Client, Plan, CompanySettings } from '../types';
import { DigitalCardItem } from './DigitalCardItem';
import { Search, CreditCard, Filter, ShieldCheck, AlertTriangle } from 'lucide-react';

interface CardsGalleryViewProps {
  clients: Client[];
  plans: Plan[];
  settings?: CompanySettings;
  onOpenCardModal: (client: Client) => void;
}

export const CardsGalleryView: React.FC<CardsGalleryViewProps> = ({
  clients,
  plans,
  settings,
  onOpenCardModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'titular' | 'dependent' | 'overdue'>('all');

  // Planificar todos os cartões (titulares + dependentes)
  const allCards = useMemo(() => {
    const list: Array<{
      client: Client;
      patientName: string;
      role: 'Titular' | 'Dependente';
      relationshipLabel?: string;
      cardNumber: string;
      cpf: string;
      plan: Plan;
      status: Client['status'];
    }> = [];

    const relationshipMap: Record<string, string> = {
      spouse: 'Cônjuge',
      child: 'Filho(a)',
      parent: 'Pai/Mãe',
      other: 'Dependente',
    };

    // Apenas clientes conveniados possuem carteirinha de convênio
    clients
      .filter((c) => c.clientType !== 'particular')
      .forEach((client) => {
        const plan = plans.find((p) => p.id === client.planId) || plans[0];

      // Cartão do Titular
      list.push({
        client,
        patientName: client.name,
        role: 'Titular',
        cardNumber: client.cardNumber,
        cpf: client.cpf,
        plan,
        status: client.status,
      });

      // Cartões dos Dependentes
      client.dependents.forEach((dep) => {
        list.push({
          client,
          patientName: dep.name,
          role: 'Dependente',
          relationshipLabel: relationshipMap[dep.relationship],
          cardNumber: dep.cardNumber,
          cpf: dep.cpf,
          plan,
          status: client.status,
        });
      });
    });

    return list;
  }, [clients, plans]);

  const filteredCards = useMemo(() => {
    return allCards.filter((card) => {
      const matchSearch =
        card.patientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        card.cardNumber.includes(searchTerm) ||
        card.cpf.includes(searchTerm) ||
        card.client.name.toLowerCase().includes(searchTerm.toLowerCase());

      const isBlocked = card.status === 'overdue' || card.status === 'blocked';

      if (filterType === 'titular') return matchSearch && card.role === 'Titular';
      if (filterType === 'dependent') return matchSearch && card.role === 'Dependente';
      if (filterType === 'overdue') return matchSearch && isBlocked;

      return matchSearch;
    });
  }, [allCards, searchTerm, filterType]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Galeria de Carteirinhas Digitais
        </h2>
        <p className="text-xs text-slate-500">
          Visualize, imprima e simule validação das credenciais emitidas para titulares e dependentes.
        </p>
      </div>

      {/* Busca e Filtros */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar carteirinha por nome do paciente, número do cartão ou CPF..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filterType === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos ({allCards.length})
            </button>
            <button
              onClick={() => setFilterType('titular')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filterType === 'titular'
                  ? 'bg-white text-sky-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Titulares
            </button>
            <button
              onClick={() => setFilterType('dependent')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filterType === 'dependent'
                  ? 'bg-white text-sky-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dependentes
            </button>
            <button
              onClick={() => setFilterType('overdue')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filterType === 'overdue'
                  ? 'bg-white text-rose-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Suspensos
            </button>
          </div>
        </div>
      </div>

      {/* Grid de Cartões */}
      {filteredCards.length === 0 ? (
        <div className="p-12 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Nenhuma carteirinha encontrada com os filtros selecionados.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredCards.map((card, idx) => (
            <div
              key={`${card.cardNumber}-${idx}`}
              className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-all"
            >
              <DigitalCardItem
                clientName={card.client.name}
                patientName={card.patientName}
                role={card.role}
                relationshipLabel={card.relationshipLabel}
                cardNumber={card.cardNumber}
                cpf={card.cpf}
                planName={card.plan.name}
                status={card.status}
                settings={settings}
              />

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {card.role === 'Titular' ? 'Titular do Contrato' : `Vínculo: ${card.client.name}`}
                </span>
                <button
                  onClick={() => onOpenCardModal(card.client)}
                  className="font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                >
                  Abrir Carteira Completa
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

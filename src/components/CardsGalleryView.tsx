import React, { useState, useMemo } from 'react';
import { Client, Plan, CompanySettings } from '../types';
import { DigitalCardItem } from './DigitalCardItem';
import { Search, CreditCard, X } from 'lucide-react';

interface CardsGalleryViewProps {
  clients: Client[];
  plans: Plan[];
  settings?: CompanySettings;
  onOpenCardModal: (client: Client) => void;
}

const MIN_SEARCH_CHARS = 3;

export const CardsGalleryView: React.FC<CardsGalleryViewProps> = ({
  clients,
  plans,
  settings,
  onOpenCardModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'titular' | 'dependent' | 'overdue'>('all');

  // Planificar metadados textuais de todos os cartões (titulares + dependentes) sem montar componentes visuais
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

  const cardStats = useMemo(() => {
    let titulares = 0;
    let dependentes = 0;
    let suspensos = 0;
    allCards.forEach((c) => {
      if (c.role === 'Titular') titulares += 1;
      else dependentes += 1;
      if (c.status === 'overdue' || c.status === 'blocked') suspensos += 1;
    });
    return {
      total: allCards.length,
      titulares,
      dependentes,
      suspensos,
    };
  }, [allCards]);

  const trimmedSearch = searchTerm.trim();
  const hasActiveSearch = trimmedSearch.length >= MIN_SEARCH_CHARS;
  const remainingChars = Math.max(0, MIN_SEARCH_CHARS - trimmedSearch.length);

  // Etapa 1: Filtra cartões que correspondem ao texto pesquisado (>= 3 caracteres)
  const searchMatchedCards = useMemo(() => {
    if (!hasActiveSearch) return [];

    const lowerQuery = trimmedSearch.toLowerCase();
    const digitsQuery = trimmedSearch.replace(/\D/g, '');

    return allCards.filter((card) => {
      const cardCpfDigits = (card.cpf || '').replace(/\D/g, '');
      const cardNumDigits = (card.cardNumber || '').replace(/\D/g, '');

      const matchText =
        card.patientName.toLowerCase().includes(lowerQuery) ||
        card.cardNumber.toLowerCase().includes(lowerQuery) ||
        card.cpf.includes(trimmedSearch) ||
        card.client.name.toLowerCase().includes(lowerQuery);

      const matchDigits =
        digitsQuery.length >= MIN_SEARCH_CHARS &&
        (cardCpfDigits.includes(digitsQuery) || cardNumDigits.includes(digitsQuery));

      return matchText || matchDigits;
    });
  }, [allCards, trimmedSearch, hasActiveSearch]);

  // Contadores dinâmicos dos botões de filtro refletem exclusivamente o resultado da busca (0 antes de 3 caracteres)
  const searchFilterStats = useMemo(() => {
    let titulares = 0;
    let dependentes = 0;
    let suspensos = 0;
    searchMatchedCards.forEach((c) => {
      if (c.role === 'Titular') titulares += 1;
      else dependentes += 1;
      if (c.status === 'overdue' || c.status === 'blocked') suspensos += 1;
    });
    return {
      total: searchMatchedCards.length,
      titulares,
      dependentes,
      suspensos,
    };
  }, [searchMatchedCards]);

  // Etapa 2: Aplica o filtro selecionado (Todos, Titulares, Dependentes, Suspensos)
  const filteredCards = useMemo(() => {
    if (!hasActiveSearch) return [];

    return searchMatchedCards.filter((card) => {
      const isBlocked = card.status === 'overdue' || card.status === 'blocked';
      if (filterType === 'titular') return card.role === 'Titular';
      if (filterType === 'dependent') return card.role === 'Dependente';
      if (filterType === 'overdue') return isBlocked;

      return true;
    });
  }, [searchMatchedCards, hasActiveSearch, filterType]);

  const handleClearSearch = () => {
    setSearchTerm('');
    setFilterType('all');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Galeria de Carteirinhas Digitais
        </h2>
        <p className="text-xs text-slate-500">
          Consulte credenciais de titulares e dependentes sob demanda a partir de nome, número do cartão ou CPF.
        </p>
      </div>

      {/* Contadores Resumidos em Algarismos Tabulares */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-white border border-slate-200">
          <div className="text-[11px] font-medium text-slate-500">Total de Carteirinhas</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {cardStats.total}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-slate-200">
          <div className="text-[11px] font-medium text-slate-500">Titulares</div>
          <div className="text-xl font-bold font-mono tabular-nums text-sky-700 mt-0.5">
            {cardStats.titulares}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-slate-200">
          <div className="text-[11px] font-medium text-slate-500">Dependentes</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
            {cardStats.dependentes}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-slate-200">
          <div className="text-[11px] font-medium text-slate-500">Suspensos / Bloqueadas</div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">
            {cardStats.suspensos}
          </div>
        </div>
      </div>

      {/* Busca e Filtros */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-sky-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Digite ao menos 3 caracteres: nome do beneficiário, número do cartão ou CPF..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-9 py-2.5 text-xs bg-slate-50 border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white transition-colors"
            />
            {searchTerm.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                title="Limpar texto da pesquisa"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterType === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos ({searchFilterStats.total})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('titular')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterType === 'titular'
                  ? 'bg-white text-sky-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Titulares ({searchFilterStats.titulares})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('dependent')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterType === 'dependent'
                  ? 'bg-white text-sky-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dependentes ({searchFilterStats.dependentes})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('overdue')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterType === 'overdue'
                  ? 'bg-white text-rose-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Suspensos ({searchFilterStats.suspensos})
            </button>
          </div>
        </div>
      </div>

      {/* Conteúdo Condicional Sob Demanda */}
      {!hasActiveSearch ? (
        <div className="p-10 text-center bg-white rounded-2xl border border-slate-200 space-y-2.5">
          <div className="w-12 h-12 rounded-xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center mx-auto">
            <CreditCard className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            {trimmedSearch.length > 0
              ? 'Continue digitando para carregar as carteirinhas'
              : 'Pesquise para visualizar as carteirinhas digitais'}
          </h3>
          <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
            Para otimizar o carregamento da tela, os cartões e QR Codes são gerados somente após digitar pelo menos{' '}
            <span className="font-semibold text-slate-700">3 caracteres</span> com o nome do titular/dependente, número do cartão ou CPF.
          </p>
          {trimmedSearch.length > 0 && (
            <div className="text-[11px] font-mono tabular-nums text-sky-700 pt-1">
              Falta{remainingChars === 1 ? '' : 'm'} {remainingChars} caractere{remainingChars === 1 ? '' : 's'} para exibir os resultados.
            </div>
          )}
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200 space-y-3">
          <div>
            Nenhuma carteirinha encontrada para <strong className="text-slate-800">"{trimmedSearch}"</strong>
            {filterType !== 'all' ? ' no filtro selecionado.' : '.'}
          </div>
          <button
            type="button"
            onClick={handleClearSearch}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Limpar Pesquisa</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>
              Exibindo <strong className="font-mono tabular-nums text-slate-900">{filteredCards.length}</strong>{' '}
              carteirinha{filteredCards.length === 1 ? '' : 's'} para "{trimmedSearch}"
            </span>
            <button
              type="button"
              onClick={handleClearSearch}
              className="text-xs font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
            >
              Limpar pesquisa
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredCards.map((card, idx) => (
              <div
                key={`${card.cardNumber}-${idx}`}
                className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col justify-between hover:border-slate-300 transition-colors"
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
                  <span className="text-slate-500 truncate pr-2">
                    {card.role === 'Titular' ? 'Titular do Contrato' : `Vínculo: ${card.client.name}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenCardModal(card.client)}
                    className="font-semibold text-sky-600 hover:text-sky-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Abrir Carteira Completa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

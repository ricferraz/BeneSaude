import React, { useState, useMemo } from 'react';
import { Partner, BenefitCategory } from '../types';
import {
  Search, Plus, Building2, Edit2, Trash2, MapPin, Phone, Mail,
  Stethoscope, Activity, Pill, Sparkles, Percent, KeyRound, ExternalLink
} from 'lucide-react';

interface PartnersViewProps {
  partners: Partner[];
  onOpenNewPartner: () => void;
  onEditPartner: (partner: Partner) => void;
  onDeletePartner: (partnerId: string) => void;
}

export const PartnersView: React.FC<PartnersViewProps> = ({
  partners,
  onOpenNewPartner,
  onEditPartner,
  onDeletePartner,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const filteredPartners = useMemo(() => {
    return partners.filter((p) => {
      const matchSearch =
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.city.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.address.toLowerCase().includes(searchTerm.toLowerCase());

      const matchCategory = categoryFilter === 'all' || p.category === categoryFilter;

      return matchSearch && matchCategory;
    });
  }, [partners, searchTerm, categoryFilter]);

  const categoryIcons: Record<BenefitCategory, React.ReactNode> = {
    consultation: <Stethoscope className="w-4 h-4 text-sky-600" />,
    exam: <Activity className="w-4 h-4 text-indigo-600" />,
    pharmacy: <Pill className="w-4 h-4 text-emerald-600" />,
    dental: <Sparkles className="w-4 h-4 text-amber-600" />,
  };

  const categoryLabels: Record<BenefitCategory, string> = {
    consultation: 'Consulta Médica',
    exam: 'Exame Diagnóstico',
    pharmacy: 'Farmácia & Medicamentos',
    dental: 'Odontologia',
  };

  const activePartnersCount = partners.filter((p) => p.active !== false).length;
  const avgDiscount = partners.length > 0
    ? Math.round(partners.reduce((acc, p) => acc + p.discountPercentage, 0) / partners.length)
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Parceiros
          </h2>
          <p className="text-xs text-slate-500">
            Gestão das clínicas, hospitais, laboratórios e farmácias que oferecem descontos aos clientes BeneSaúde.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/consulta"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
            <span>Portal de Consulta (/consulta)</span>
          </a>
          <button
            onClick={onOpenNewPartner}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Cadastrar Parceiro</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Rápidos */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white border border-slate-200">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Parceiros Cadastrados</span>
            <Building2 className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {partners.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {activePartnersCount} ativos na rede de atendimento
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Desconto Médio Oferecido</span>
            <Percent className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-700 tabular-nums">
            {avgDiscount}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Economia garantida aos beneficiários do cartão
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Categorias Cobertas</span>
            <Activity className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
            4 Áreas
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Consultas, Exames, Farmácia e Odonto
          </div>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar parceiro por nome, endereço ou cidade..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos ({partners.length})
            </button>
            <button
              onClick={() => setCategoryFilter('consultation')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                categoryFilter === 'consultation'
                  ? 'bg-white text-sky-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Consultas
            </button>
            <button
              onClick={() => setCategoryFilter('exam')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                categoryFilter === 'exam'
                  ? 'bg-white text-indigo-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Exames
            </button>
            <button
              onClick={() => setCategoryFilter('pharmacy')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                categoryFilter === 'pharmacy'
                  ? 'bg-white text-emerald-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Farmácias
            </button>
            <button
              onClick={() => setCategoryFilter('dental')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                categoryFilter === 'dental'
                  ? 'bg-white text-amber-800 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Odonto
            </button>
          </div>
        </div>
      </div>

      {/* Grid de Cards dos Parceiros */}
      {filteredPartners.length === 0 ? (
        <div className="p-12 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Nenhum parceiro encontrado com os critérios de busca.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPartners.map((partner) => {
            const isActive = partner.active !== false;

            return (
              <div
                key={partner.id}
                className="p-5 rounded-2xl bg-white border border-slate-200 hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      {categoryIcons[partner.category]}
                      <span>{categoryLabels[partner.category]}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
                        {partner.discountPercentage}% OFF
                      </span>
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 mb-1">
                    {partner.name}
                  </h3>

                  <div className="space-y-1 text-xs text-slate-500 mb-3">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{partner.address} · {partner.city}</span>
                    </div>
                    {partner.phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{partner.phone}</span>
                      </div>
                    )}
                    {partner.email && (
                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{partner.email}</span>
                      </div>
                    )}
                    {partner.portalAccessEnabled && partner.portalUsername && (
                      <div className="flex items-center gap-1.5 text-sky-700 pt-0.5">
                        <KeyRound className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span className="truncate font-medium">
                          Portal: <span className="font-mono">{partner.portalUsername}</span>
                        </span>
                      </div>
                    )}
                  </div>

                    {partner.specialties && partner.specialties.length > 0 && (
                      <div className="mb-3 pt-2 border-t border-slate-100 space-y-1.5">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          Tabela de Especialidades ({partner.specialties.length})
                        </span>
                        <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                          {partner.specialties.map((spec) => (
                            <div
                              key={spec.id}
                              className="p-1.5 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] flex items-center justify-between"
                            >
                              <span className="font-semibold text-slate-800 truncate max-w-[140px]">
                                {spec.name}
                              </span>
                              <div className="text-right text-[10px] space-x-1 shrink-0">
                                <span className="text-slate-400" title="Custo repasse">
                                  C: R$ {spec.costPrice.toFixed(0)}
                                </span>
                                <span className="text-slate-600 font-medium" title="Particular">
                                  P: R$ {spec.privatePrice.toFixed(0)}
                                </span>
                                <span className="text-emerald-700 font-bold bg-emerald-50 px-1 py-0.5 rounded border border-emerald-200" title="Conveniado">
                                  Conv: R$ {spec.memberPrice.toFixed(0)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {partner.notes && (
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 mb-3">
                        <span className="font-semibold text-slate-700">Instruções: </span>
                        {partner.notes}
                      </div>
                    )}
                  </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                    <span className={isActive ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                      {isActive ? 'Credenciado Ativo' : 'Inativo'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onEditPartner(partner)}
                      className="p-1.5 text-slate-600 hover:text-sky-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                      title="Editar parceiro"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`Deseja remover o credenciado ${partner.name}?`)) {
                          onDeletePartner(partner.id);
                        }
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                      title="Remover parceiro"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

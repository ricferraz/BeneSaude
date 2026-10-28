import React, { useState, useMemo } from 'react';
import { BenefitUsage, Partner, BenefitCategory } from '../types';
import { formatCurrency, formatDateBR } from '../utils/formatters';
import { Search, Plus, PiggyBank, Activity, Stethoscope, Pill, Sparkles, Building2 } from 'lucide-react';

interface UsageHistoryViewProps {
  usages: BenefitUsage[];
  partners: Partner[];
  onOpenNewUsage: () => void;
}

export const UsageHistoryView: React.FC<UsageHistoryViewProps> = ({
  usages,
  partners,
  onOpenNewUsage,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const totalSavings = usages.reduce((acc, curr) => acc + curr.savings, 0);

  const filteredUsages = useMemo(() => {
    return usages.filter((usage) => {
      const matchSearch =
        usage.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        usage.patientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        usage.serviceName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        usage.partnerName.toLowerCase().includes(searchTerm.toLowerCase());

      const matchCategory = categoryFilter === 'all' || usage.category === categoryFilter;

      return matchSearch && matchCategory;
    });
  }, [usages, searchTerm, categoryFilter]);

  const categoryIcons: Record<BenefitCategory, React.ReactNode> = {
    consultation: <Stethoscope className="w-3.5 h-3.5 text-sky-600" />,
    exam: <Activity className="w-3.5 h-3.5 text-indigo-600" />,
    pharmacy: <Pill className="w-3.5 h-3.5 text-emerald-600" />,
    dental: <Sparkles className="w-3.5 h-3.5 text-amber-600" />,
  };

  const categoryLabels: Record<BenefitCategory, string> = {
    consultation: 'Consulta',
    exam: 'Exame',
    pharmacy: 'Farmácia',
    dental: 'Odontologia',
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Histórico de Uso de Benefícios & Rede Credenciada
          </h2>
          <p className="text-xs text-slate-500">
            Registro detalhado de atendimentos, consultas, exames e descontos concedidos aos beneficiários.
          </p>
        </div>

        <button
          onClick={onOpenNewUsage}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Registrar Atendimento</span>
        </button>
      </div>

      {/* Card Destaque: Economia Total da Base */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-100 flex items-center gap-1.5">
            <PiggyBank className="w-4 h-4" />
            <span>Impacto do Cartão na Saúde Financeira das Famílias</span>
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums mt-1">
            {formatCurrency(totalSavings)}
          </div>
          <p className="text-xs text-emerald-100/90 mt-1">
            Total real economizado pelos clientes comparado a atendimentos particulares.
          </p>
        </div>

        <div className="p-3 bg-white/10 backdrop-blur-xs rounded-xl border border-white/20 text-xs">
          <div className="font-semibold text-white">Rede Credenciada Ativa</div>
          <div className="text-emerald-100 mt-0.5">
            {partners.length} clínicas, laboratórios e farmácias parceiras
          </div>
        </div>
      </div>

      {/* Busca & Filtros */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por paciente, titular, procedimento (ex: cardiologia) ou clínica..."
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
              Todos ({usages.length})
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
              Farmácia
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

      {/* Tabela de Usos */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        {filteredUsages.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            Nenhum atendimento encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Data</th>
                  <th className="px-4 py-3 font-semibold">Beneficiário Atendido</th>
                  <th className="px-4 py-3 font-semibold">Categoria</th>
                  <th className="px-4 py-3 font-semibold">Procedimento & Credenciado</th>
                  <th className="px-4 py-3 font-semibold text-right">Valor Particular</th>
                  <th className="px-4 py-3 font-semibold text-right">Com BeneSaúde</th>
                  <th className="px-4 py-3 font-semibold text-right text-emerald-700">Economia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsages.map((usage) => (
                  <tr key={usage.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                      {formatDateBR(usage.date)}
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{usage.patientName}</div>
                      <div className="text-[11px] text-slate-500">
                        {usage.patientRole === 'Titular' ? 'Titular' : `Dependente de ${usage.clientName}`}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1.5 text-slate-700">
                        {categoryIcons[usage.category]}
                        <span className="font-medium">{categoryLabels[usage.category]}</span>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{usage.serviceName}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Building2 className="w-3 h-3 text-slate-400" />
                        <span>{usage.partnerName}</span>
                      </div>
                    </td>

                    <td className="px-4 py-3 font-mono tabular-nums text-right text-slate-400 line-through">
                      {formatCurrency(usage.standardPrice)}
                    </td>

                    <td className="px-4 py-3 font-mono font-bold text-slate-900 tabular-nums text-right">
                      {formatCurrency(usage.benefitPrice)}
                    </td>

                    <td className="px-4 py-3 font-mono font-extrabold text-emerald-600 tabular-nums text-right text-sm">
                      +{formatCurrency(usage.savings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

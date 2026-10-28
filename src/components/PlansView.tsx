import React from 'react';
import { Plan, Client } from '../types';
import { formatCurrency } from '../utils/formatters';
import { Plus, Layers, Edit2, Trash2, Users, Check, Gift, Star } from 'lucide-react';

interface PlansViewProps {
  plans: Plan[];
  clients: Client[];
  onOpenNewPlan: () => void;
  onEditPlan: (plan: Plan) => void;
  onDeletePlan: (planId: string) => void;
}

export const PlansView: React.FC<PlansViewProps> = ({
  plans,
  clients,
  onOpenNewPlan,
  onEditPlan,
  onDeletePlan,
}) => {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Catálogo & Gestão de Planos de Benefícios
          </h2>
          <p className="text-xs text-slate-500">
            Defina os valores das mensalidades, taxas por dependente e regras de isenção familiar.
          </p>
        </div>

        <button
          onClick={onOpenNewPlan}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-xs transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Criar Novo Plano</span>
        </button>
      </div>

      {/* Grid de Planos */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {plans.map((plan) => {
          const subscribersCount = clients.filter((c) => c.planId === plan.id).length;
          const isActive = plan.active !== false;

          return (
            <div
              key={plan.id}
              className={`p-6 rounded-2xl bg-white border flex flex-col justify-between shadow-2xs hover:shadow-md transition-all relative ${
                plan.popular ? 'border-sky-500 ring-1 ring-sky-500' : 'border-slate-200'
              }`}
            >
              {plan.popular && (
                <div className="absolute -top-3 right-6 bg-sky-600 text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow-xs flex items-center gap-1">
                  <Star className="w-3 h-3 fill-white" />
                  <span>Mais Escolhido</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    Plano de Benefícios
                  </span>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm uppercase ${
                    isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {isActive ? 'Ativo' : 'Inativo'}
                  </span>
                </div>

                <h3 className="text-base font-extrabold text-slate-900 mb-2">
                  {plan.name}
                </h3>

                <p className="text-xs text-slate-500 mb-4 min-h-[36px]">
                  {plan.description || 'Acesso completo a descontos em consultas, exames e medicamentos credenciados.'}
                </p>

                {/* Preços */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 mb-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-600 font-medium">Titular:</span>
                    <div className="font-mono text-xl font-extrabold text-sky-700 tabular-nums">
                      {formatCurrency(plan.basePrice)}{' '}
                      <span className="text-xs font-normal text-slate-400">/mês</span>
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between pt-1 border-t border-slate-200 text-xs">
                    <span className="text-slate-600 font-medium">Dependente Adicional:</span>
                    <span className="font-mono font-bold text-slate-800 tabular-nums">
                      +{formatCurrency(plan.pricePerDependent)}{' '}
                      <span className="text-[10px] font-normal text-slate-400">/mês</span>
                    </span>
                  </div>
                </div>

                {/* Regra de Isenção */}
                <div className="p-3 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-950 mb-4 flex items-start gap-2">
                  <Gift className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Regra de Isenção: </span>
                    {plan.includedDependentsCount && plan.includedDependentsCount > 0 ? (
                      <span>
                        Inclui <strong className="text-amber-800">{plan.includedDependentsCount} dependente(s)</strong> 100% isento(s) sem cobrança extra na mensalidade.
                      </span>
                    ) : (
                      <span>Nenhum dependente isento (todos pagam taxa adicional).</span>
                    )}
                  </div>
                </div>

                {/* Clientes Inscritos */}
                <div className="flex items-center gap-1.5 text-xs text-slate-600 mb-2">
                  <Users className="w-4 h-4 text-slate-400" />
                  <span>
                    <strong className="text-slate-900">{subscribersCount}</strong> titular(es) contratante(s)
                  </span>
                </div>
              </div>

              {/* Ações */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                <button
                  onClick={() => onEditPlan(plan)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Editar Plano & Valores</span>
                </button>

                {subscribersCount === 0 && (
                  <button
                    onClick={() => {
                      if (window.confirm(`Deseja excluir o plano ${plan.name}?`)) {
                        onDeletePlan(plan.id);
                      }
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                    title="Excluir plano sem assinantes"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Plan, Client } from '../types';
import { formatCurrency } from '../utils/formatters';
import { Plus, Layers, Edit2, Trash2, Users, Check, ShieldCheck, Star, AlertTriangle, X } from 'lucide-react';

interface PlansViewProps {
  plans: Plan[];
  clients: Client[];
  onOpenNewPlan: () => void;
  onEditPlan: (plan: Plan) => void;
  onDeletePlan: (planId: string) => Promise<boolean> | boolean | void;
}

export const PlansView: React.FC<PlansViewProps> = ({
  plans,
  clients,
  onOpenNewPlan,
  onEditPlan,
  onDeletePlan,
}) => {
  // Estado para modal in-app de confirmação de exclusão (evita window.confirm que é bloqueado em iframe)
  const [planToDelete, setPlanToDelete] = useState<Plan | null>(null);

  const subscribersOfPlanToDelete = planToDelete
    ? clients.filter((c) => c.planId === planToDelete.id).length
    : 0;

  const handleConfirmDelete = async () => {
    if (!planToDelete) return;
    const confirmed = await onDeletePlan(planToDelete.id);
    if (confirmed !== false) {
      setPlanToDelete(null);
    }
  };

  const handleDeactivateInstead = () => {
    if (!planToDelete) return;
    onEditPlan({
      ...planToDelete,
      active: false,
    });
    setPlanToDelete(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Catálogo & Gestão de Planos de Benefícios
          </h2>
          <p className="text-xs text-slate-500">
            Defina os valores das mensalidades e características comerciais dos planos.
          </p>
        </div>

        <button
          onClick={onOpenNewPlan}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors cursor-pointer"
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
              className={`p-6 rounded-2xl bg-white border flex flex-col justify-between hover:shadow-md transition-all relative ${
                plan.popular ? 'border-sky-500 ring-1 ring-sky-500' : 'border-slate-200'
              }`}
            >
              {plan.popular && (
                <div className="absolute -top-3 right-6 bg-sky-600 text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md shadow-xs flex items-center gap-1">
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
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 mb-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-600 font-medium">Mensalidade Titular:</span>
                    <div className="font-mono text-xl font-extrabold text-sky-700 tabular-nums">
                      {formatCurrency(plan.basePrice)}{' '}
                      <span className="text-xs font-normal text-slate-400">/mês</span>
                    </div>
                  </div>
                </div>

                {/* Regra de Isenção Universal de Dependentes */}
                <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-950 mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Dependentes:</span>
                  </div>
                  <span className="font-semibold text-emerald-800 text-[11px] bg-emerald-100/70 px-2 py-0.5 rounded">
                    Isenção Irrestrita · Filho(a) até 21 anos / PCD
                  </span>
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

                <button
                  onClick={() => setPlanToDelete(plan)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                  title="Excluir este plano"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal In-App de Confirmação de Exclusão de Plano */}
      {planToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Excluir Plano de Benefícios
                </h3>
              </div>
              <button
                onClick={() => setPlanToDelete(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600 mb-6">
              <p>
                Você está prestes a excluir o plano <strong className="text-slate-900">{planToDelete.name}</strong>.
              </p>

              {subscribersOfPlanToDelete > 0 ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Atenção: Plano em uso!</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Existem <strong className="font-bold">{subscribersOfPlanToDelete} cliente(s) titular(es)</strong> associados a este plano. Caso você o exclua agora, esses clientes ficarão sem plano referenciado.
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    <strong>Recomendação:</strong> Desative o plano para novas contratações sem impactar os clientes atuais.
                  </p>
                </div>
              ) : (
                <p className="text-slate-500">
                  Este plano não possui nenhum cliente vinculado. A exclusão removerá o plano permanentemente do catálogo comercial.
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPlanToDelete(null)}
                className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>

              {subscribersOfPlanToDelete > 0 && planToDelete.active !== false && (
                <button
                  type="button"
                  onClick={handleDeactivateInstead}
                  className="w-full sm:w-auto px-4 py-2 text-xs font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors cursor-pointer"
                >
                  Apenas Desativar
                </button>
              )}

              <button
                type="button"
                onClick={handleConfirmDelete}
                className="w-full sm:w-auto px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirmar Exclusão</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import { Plan } from '../types';
import { formatCurrency } from '../utils/formatters';
import { X, Layers, Users, Check, Gift } from 'lucide-react';

interface PlanModalProps {
  plan?: Plan | null;
  onClose: () => void;
  onSave: (plan: Plan) => void;
}

export const PlanModal: React.FC<PlanModalProps> = ({
  plan,
  onClose,
  onSave,
}) => {
  const isEditing = !!plan;

  const [name, setName] = useState(plan?.name || '');
  const [description, setDescription] = useState(plan?.description || '');
  const [basePrice, setBasePrice] = useState<number>(plan?.basePrice || 49.90);
  const [pricePerDependent, setPricePerDependent] = useState<number>(plan?.pricePerDependent || 19.90);
  const [includedDependentsCount, setIncludedDependentsCount] = useState<number>(plan?.includedDependentsCount ?? 0);
  const [popular, setPopular] = useState<boolean>(plan?.popular || false);
  const [active, setActive] = useState<boolean>(plan ? plan.active !== false : true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const savedPlan: Plan = {
      id: plan?.id || `plan_${Date.now()}`,
      name,
      description,
      basePrice,
      pricePerDependent,
      includedDependentsCount,
      popular,
      active,
    };

    onSave(savedPlan);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing ? 'Editar Plano de Benefícios' : 'Criar Novo Plano'}
              </h3>
              <p className="text-xs text-slate-500">
                Configure valores, dependentes inclusos/isentos e características comerciais.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Nome do Plano *
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Plano Saúde Familiar Ouro"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Descrição Comercial / Cobertura
            </label>
            <textarea
              rows={2}
              placeholder="Descreva as vantagens, descontos em consultas, exames e farmácias..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Valor Base do Titular (R$/mês) *
              </label>
              <input
                type="number"
                min={0}
                step={0.10}
                required
                value={basePrice}
                onChange={(e) => setBasePrice(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono font-bold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Valor por Dependente Adicional (R$/mês) *
              </label>
              <input
                type="number"
                min={0}
                step={0.10}
                required
                value={pricePerDependent}
                onChange={(e) => setPricePerDependent(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono font-bold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Destaque de Regra de Isenção de Dependentes */}
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
            <div className="flex items-center gap-2">
              <Gift className="w-4 h-4 text-amber-600 shrink-0" />
              <label className="font-bold text-amber-950">
                Dependentes Inclusos / Isentos Sem Custo Extra:
              </label>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={0}
                max={10}
                value={includedDependentsCount}
                onChange={(e) => setIncludedDependentsCount(Number(e.target.value))}
                className="w-20 px-3 py-1.5 font-mono font-bold text-center border border-amber-300 bg-white rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <span className="text-slate-600 text-[11px]">
                {includedDependentsCount === 0
                  ? 'Nenhum dependente isento (todos pagam o valor adicional).'
                  : `Os primeiros ${includedDependentsCount} dependente(s) cadastrados são 100% ISENTOS de mensalidade extra!`}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 pt-1">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="plan-popular"
                checked={popular}
                onChange={(e) => setPopular(e.target.checked)}
                className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
              />
              <label htmlFor="plan-popular" className="font-semibold text-slate-700 cursor-pointer">
                Destacar como "Mais Popular"
              </label>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="plan-active"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
              />
              <label htmlFor="plan-active" className="font-semibold text-slate-700 cursor-pointer">
                Plano Ativo para Vendas
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{isEditing ? 'Salvar Alterações' : 'Criar Plano'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

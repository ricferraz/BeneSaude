import React, { useState } from 'react';
import { Client, BenefitUsage, Partner, BenefitCategory } from '../types';
import { formatCurrency } from '../utils/formatters';
import { X, Activity, Check } from 'lucide-react';

interface NewUsageModalProps {
  clients: Client[];
  partners: Partner[];
  onClose: () => void;
  onSaveUsage: (usage: BenefitUsage) => void;
}

export const NewUsageModal: React.FC<NewUsageModalProps> = ({
  clients,
  partners,
  onClose,
  onSaveUsage,
}) => {
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const selectedClient = clients.find((c) => c.id === selectedClientId) || clients[0];

  const [selectedPatient, setSelectedPatient] = useState<string>(selectedClient?.name || '');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>(partners[0]?.id || '');
  const [category, setCategory] = useState<BenefitCategory>('consultation');
  const [serviceName, setServiceName] = useState<string>('');
  const [standardPrice, setStandardPrice] = useState<number>(250);
  const [benefitPrice, setBenefitPrice] = useState<number>(90);
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);

  // Lista de pacientes elegíveis (titular + dependentes)
  const eligiblePatients = selectedClient
    ? [
        { name: selectedClient.name, role: 'Titular' as const },
        ...selectedClient.dependents.map((d) => ({ name: d.name, role: 'Dependente' as const })),
      ]
    : [];

  const selectedPartner = partners.find((p) => p.id === selectedPartnerId) || partners[0];
  const savings = Math.max(0, standardPrice - benefitPrice);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceName.trim() || !selectedClient) return;

    const patientObj = eligiblePatients.find((p) => p.name === selectedPatient) || eligiblePatients[0];

    const newUsage: BenefitUsage = {
      id: `use_${Date.now()}`,
      clientId: selectedClient.id,
      clientName: selectedClient.name,
      patientName: patientObj ? patientObj.name : selectedClient.name,
      patientRole: patientObj ? patientObj.role : 'Titular',
      partnerName: selectedPartner ? selectedPartner.name : 'Rede Credenciada BeneSaúde',
      category,
      serviceName,
      date,
      standardPrice,
      benefitPrice,
      savings,
    };

    onSaveUsage(newUsage);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Registrar Uso de Benefício na Rede
              </h3>
              <p className="text-xs text-slate-500">
                Lançamento de atendimento com desconto garantido pelo cartão.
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
          {/* Selecionar Titular */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Cliente Titular *
            </label>
            <select
              value={selectedClientId}
              onChange={(e) => {
                setSelectedClientId(e.target.value);
                const cli = clients.find((c) => c.id === e.target.value);
                if (cli) setSelectedPatient(cli.name);
              }}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - CPF: {c.cpf} ({c.dependents.length} dep)
                </option>
              ))}
            </select>
          </div>

          {/* Selecionar Beneficiário (Titular ou Dependente) */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Quem foi atendido? (Beneficiário) *
            </label>
            <select
              value={selectedPatient}
              onChange={(e) => setSelectedPatient(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
            >
              {eligiblePatients.map((p, idx) => (
                <option key={idx} value={p.name}>
                  {p.name} ({p.role})
                </option>
              ))}
            </select>
          </div>

          {/* Categoria e Parceiro */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Categoria do Benefício
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as BenefitCategory)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              >
                <option value="consultation">Consulta Médica</option>
                <option value="exam">Exame Diagnóstico</option>
                <option value="pharmacy">Farmácia / Remédios</option>
                <option value="dental">Odontologia</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Parceiro Credenciado
              </label>
              <select
                value={selectedPartnerId}
                onChange={(e) => setSelectedPartnerId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              >
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Descrição do Procedimento */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Procedimento / Exame / Medicamento *
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Consulta Dermatologista, Hemograma, Antibiótico..."
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Valores: Particular x Com Cartão */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Preço Particular (R$)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={standardPrice}
                onChange={(e) => setStandardPrice(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Preço Cartão (R$)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={benefitPrice}
                onChange={(e) => setBenefitPrice(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Data do Atendimento
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Destaque da Economia Gerada */}
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
            <span className="font-semibold text-emerald-900">
              Economia Imediata com BeneSaúde:
            </span>
            <span className="font-mono text-base font-extrabold text-emerald-700 tabular-nums">
              +{formatCurrency(savings)}
            </span>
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
              className="inline-flex items-center gap-1.5 px-4 py-2 font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Registrar Atendimento</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

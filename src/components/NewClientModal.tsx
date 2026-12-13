import React, { useState, useRef } from 'react';
import { Plan, Client, Dependent, Relationship, ClientType } from '../types';
import {
  formatCurrency,
  formatCPF,
  formatPhone,
  formatCEP,
  generateCardNumber,
  calculateDependentsBilling,
  getCurrentDateBR,
} from '../utils/formatters';
import { X, Plus, Trash2, Users, User, ShieldCheck, Gift, CheckCircle, UserCheck, AlertCircle } from 'lucide-react';

interface NewClientModalProps {
  plans: Plan[];
  initialData?: Partial<Client> | null;
  onClose: () => void;
  onSaveClient: (client: Client) => Promise<boolean> | boolean | void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

interface DependentForm {
  name: string;
  cpf: string;
  relationship: Relationship;
  birthDate: string;
  isPcd?: boolean;
}

export const NewClientModal: React.FC<NewClientModalProps> = ({
  plans,
  initialData,
  onClose,
  onSaveClient,
  onShowToast,
}) => {
  const formRef = useRef<HTMLFormElement>(null);
  // Modalidade de Cadastro: Conveniado ou Particular
  const [clientType, setClientType] = useState<ClientType>(initialData?.clientType || 'conveniado');

  // Dados do Titular (com suporte a dados pré-preenchidos na transição de dependente)
  const [name, setName] = useState(initialData?.name || '');
  const [cpf, setCpf] = useState(initialData?.cpf || '');
  const [rg, setRg] = useState(initialData?.rg || '');
  const [birthDate, setBirthDate] = useState(initialData?.birthDate || '');
  const [email, setEmail] = useState(
    initialData?.email && initialData.email.trim().toLowerCase() !== 'cliente@benesaude.com.br'
      ? initialData.email.trim()
      : ''
  );
  const [phone, setPhone] = useState(initialData?.phone || '');

  // Endereço
  const [street, setStreet] = useState(initialData?.address?.street || '');
  const [number, setNumber] = useState(initialData?.address?.number || '');
  const [complement, setComplement] = useState(initialData?.address?.complement || '');
  const [neighborhood, setNeighborhood] = useState(initialData?.address?.neighborhood || '');
  const [city, setCity] = useState(initialData?.address?.city || 'São Paulo');
  const [state, setState] = useState(initialData?.address?.state || 'SP');
  const [cep, setCep] = useState(initialData?.address?.cep || '');

  // Planos ativos para comercialização
  const activePlans = plans.filter((p) => p.active !== false);

  // Plano e Vencimento
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    initialData?.planId || activePlans[0]?.id || plans[0]?.id || ''
  );
  const [dueDay, setDueDay] = useState<number>(initialData?.dueDay || 10);

  // Dependentes
  const [dependents, setDependents] = useState<DependentForm[]>([]);

  // Erros de validação e estado de envio
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const selectedPlan = activePlans.find((p) => p.id === selectedPlanId) || activePlans[0] || plans[0];

  // Regra de Negócio: Todos os dependentes são 100% isentos de cobrança adicional
  const totalMonthlyAmount = selectedPlan ? selectedPlan.basePrice : 0;

  const handleAddDependent = () => {
    setDependents([
      ...dependents,
      {
        name: '',
        cpf: '',
        relationship: 'child',
        birthDate: '',
        isPcd: false,
      },
    ]);
  };

  const clearFieldError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleRemoveDependent = (index: number) => {
    setDependents(dependents.filter((_, i) => i !== index));
    setErrors((prev) => {
      const next: Record<string, string> = {};
      Object.entries(prev).forEach(([k, v]) => {
        if (!k.startsWith('dep_')) next[k] = v;
      });
      return next;
    });
  };

  const handleDependentChange = (index: number, field: keyof DependentForm, value: any) => {
    const updated = [...dependents];
    if (field === 'cpf') {
      updated[index][field] = formatCPF(value);
    } else {
      (updated[index] as any)[field] = value;
    }
    setDependents(updated);
    if (field === 'name' || field === 'birthDate') {
      clearFieldError(`dep_${index}_${field}`);
    }
  };

  const validate = (): { valid: boolean; errs: Record<string, string>; missingLabels: string[] } => {
    const errs: Record<string, string> = {};
    const missingLabels: string[] = [];

    if (!name.trim()) {
      errs.name = 'Nome completo é obrigatório';
      missingLabels.push('Nome Completo');
    }
    if (!cpf.trim()) {
      errs.cpf = 'CPF é obrigatório';
      missingLabels.push('CPF');
    }
    if (!birthDate.trim()) {
      errs.birthDate = 'Data de nascimento é obrigatória';
      missingLabels.push('Data de Nascimento');
    }
    if (!phone.trim()) {
      errs.phone = 'WhatsApp / Celular é obrigatório';
      missingLabels.push('WhatsApp / Celular');
    }
    if (!street.trim()) {
      errs.street = 'Logradouro (Rua / Av) é obrigatório';
      missingLabels.push('Logradouro');
    }

    // Validação de plano ativo para venda SOMENTE se for Conveniado
    if (clientType === 'conveniado') {
      if (!selectedPlan || selectedPlan.active === false) {
        errs.plan = 'O plano selecionado está inativo para novas adesões. Escolha um plano ativo.';
        missingLabels.push('Plano Ativo');
      }
    }

    // Validar dependentes preenchidos
    dependents.forEach((dep, idx) => {
      if (!dep.name.trim()) {
        errs[`dep_${idx}_name`] = 'Nome do dependente é obrigatório';
        missingLabels.push(`Nome do Dependente #${idx + 1}`);
      }
      if (!dep.birthDate.trim()) {
        errs[`dep_${idx}_birthDate`] = 'Data de nascimento do dependente é obrigatória';
        missingLabels.push(`Data de Nascimento do Dependente #${idx + 1}`);
      }
    });

    setErrors(errs);
    return { valid: Object.keys(errs).length === 0, errs, missingLabels };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const { valid, errs, missingLabels } = validate();
    if (!valid) {
      const firstErrorKey = Object.keys(errs)[0];
      if (firstErrorKey && formRef.current) {
        const targetEl = formRef.current.querySelector<HTMLElement>(
          `[data-error-field="${firstErrorKey}"]`
        );
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const focusable = targetEl.matches('input, select, textarea')
            ? targetEl
            : targetEl.querySelector<HTMLElement>('input, select, textarea');
          focusable?.focus({ preventScroll: true });
        }
      }

      const previewFields = missingLabels.slice(0, 3).join(', ');
      const extraCount = missingLabels.length > 3 ? ` e mais ${missingLabels.length - 3}` : '';
      const alertText =
        missingLabels.length === 1
          ? `Preencha o campo obrigatório: ${previewFields}.`
          : `Preencha os campos obrigatórios: ${previewFields}${extraCount}.`;

      onShowToast?.(alertText, 'warning');
      return;
    }

    const clientId = `cli_${Date.now()}`;
    const isParticular = clientType === 'particular';
    const titularCardNumber = isParticular
      ? `PART-${Math.floor(1000 + Math.random() * 9000)}`
      : generateCardNumber('5040');
    const today = new Date().toISOString().split('T')[0];

    const finalizedDependents: Dependent[] = dependents.map((dep, idx) => ({
      id: `dep_${Date.now()}_${idx}`,
      clientId,
      name: dep.name.trim(),
      cpf: dep.cpf || 'Não informado',
      relationship: dep.relationship,
      birthDate: dep.birthDate.trim(),
      cardNumber: isParticular
        ? `PART-DEP-${idx + 1}`
        : generateCardNumber('5040'),
      createdAt: today,
      isPcd: Boolean(dep.isPcd),
      isExempt: true,
      exemptionReason: isParticular
        ? 'Cliente Particular'
        : dep.relationship !== 'child'
        ? 'Isenção Irrestrita por Parentesco'
        : dep.isPcd
        ? 'Isenção PCD (Vitalícia)'
        : 'Isenção Filho(a) até 21 anos',
    }));

    const newClient: Client = {
      id: clientId,
      clientType,
      membershipDate: isParticular ? undefined : getCurrentDateBR(),
      name: name.trim(),
      cpf,
      rg: rg || 'Não informado',
      birthDate: birthDate.trim(),
      email: email.trim(),
      phone,
      address: {
        street: street.trim(),
        number: number.trim() || 'S/N',
        complement: complement.trim(),
        neighborhood: neighborhood.trim() || 'Centro',
        city: city.trim(),
        state: state.trim().toUpperCase() || 'SP',
        cep: cep.trim(),
      },
      planId: isParticular ? '' : selectedPlanId,
      dueDay: isParticular ? 0 : dueDay,
      status: 'active',
      cardNumber: titularCardNumber,
      createdAt: today,
      dependents: finalizedDependents,
    };

    setIsSaving(true);
    try {
      const saved = await onSaveClient(newClient);
      if (saved !== false) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Cadastro de Novo Cliente Titular
              </h3>
              <p className="text-xs text-slate-500">
                Adicione o titular, escolha o plano com dependentes isentos e cadastre familiares.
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

        {/* Formulário com rolagem */}
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex-1 overflow-y-auto py-4 space-y-6 pr-1">
          {/* Banner de Transição de Dependente Expirado para Titular */}
          {initialData?.name && (
            <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl flex items-start gap-3">
              <UserCheck className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-bold text-indigo-950">
                  Transição de Dependente para Plano Individual
                </div>
                <div className="text-indigo-800 text-[11px] mt-0.5 leading-relaxed">
                  Os dados cadastrais de <strong className="font-semibold">{initialData.name}</strong> foram pré-carregados automaticamente. Revise as informações, selecione o plano e conclua a ativação do novo titular.
                </div>
              </div>
            </div>
          )}

          {/* Seção 1: Dados Pessoais do Titular */}
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              1. Dados Pessoais do Titular
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="md:col-span-2" data-error-field="name">
                <label className={`block text-xs font-semibold mb-1 ${errors.name ? 'text-rose-700' : 'text-slate-700'}`}>
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Ana Clara Barbosa de Almeida"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError('name');
                  }}
                  aria-invalid={Boolean(errors.name)}
                  className={`w-full px-3 py-2 text-xs border rounded-lg focus:outline-none focus:ring-2 ${
                    errors.name
                      ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                      : 'border-slate-300 focus:ring-sky-500'
                  }`}
                />
                {errors.name && <p className="text-[11px] text-rose-600 font-medium mt-1">{errors.name}</p>}
              </div>

              <div data-error-field="cpf">
                <label className={`block text-xs font-semibold mb-1 ${errors.cpf ? 'text-rose-700' : 'text-slate-700'}`}>
                  CPF *
                </label>
                <input
                  type="text"
                  required
                  maxLength={14}
                  placeholder="000.000.000-00"
                  value={cpf}
                  onChange={(e) => {
                    setCpf(formatCPF(e.target.value));
                    clearFieldError('cpf');
                  }}
                  aria-invalid={Boolean(errors.cpf)}
                  className={`w-full px-3 py-2 text-xs font-mono border rounded-lg focus:outline-none focus:ring-2 ${
                    errors.cpf
                      ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                      : 'border-slate-300 focus:ring-sky-500'
                  }`}
                />
                {errors.cpf && <p className="text-[11px] text-rose-600 font-medium mt-1">{errors.cpf}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  RG / Órgão Emissor
                </label>
                <input
                  type="text"
                  placeholder="Ex: 12.345.678-9 SSP"
                  value={rg}
                  onChange={(e) => setRg(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div data-error-field="birthDate">
                <label className={`block text-xs font-semibold mb-1 ${errors.birthDate ? 'text-rose-700' : 'text-slate-700'}`}>
                  Data de Nascimento *
                </label>
                <input
                  type="date"
                  required
                  value={birthDate}
                  onChange={(e) => {
                    setBirthDate(e.target.value);
                    clearFieldError('birthDate');
                  }}
                  aria-invalid={Boolean(errors.birthDate)}
                  className={`w-full px-3 py-2 text-xs border rounded-lg focus:outline-none focus:ring-2 ${
                    errors.birthDate
                      ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                      : 'border-slate-300 focus:ring-sky-500'
                  }`}
                />
                {errors.birthDate && <p className="text-[11px] text-rose-600 font-medium mt-1">{errors.birthDate}</p>}
              </div>

              <div data-error-field="phone">
                <label className={`block text-xs font-semibold mb-1 ${errors.phone ? 'text-rose-700' : 'text-slate-700'}`}>
                  WhatsApp / Celular *
                </label>
                <input
                  type="text"
                  required
                  maxLength={15}
                  placeholder="(11) 98765-4321"
                  value={phone}
                  onChange={(e) => {
                    setPhone(formatPhone(e.target.value));
                    clearFieldError('phone');
                  }}
                  aria-invalid={Boolean(errors.phone)}
                  className={`w-full px-3 py-2 text-xs font-mono border rounded-lg focus:outline-none focus:ring-2 ${
                    errors.phone
                      ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                      : 'border-slate-300 focus:ring-sky-500'
                  }`}
                />
                {errors.phone && <p className="text-[11px] text-rose-600 font-medium mt-1">{errors.phone}</p>}
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  placeholder="exemplo@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Seção 2: Endereço */}
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              2. Endereço Residencial
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="md:col-span-2" data-error-field="street">
                <label className={`block text-xs font-semibold mb-1 ${errors.street ? 'text-rose-700' : 'text-slate-700'}`}>
                  Logradouro (Rua / Av) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Rua das Acácias"
                  value={street}
                  onChange={(e) => {
                    setStreet(e.target.value);
                    clearFieldError('street');
                  }}
                  aria-invalid={Boolean(errors.street)}
                  className={`w-full px-3 py-2 text-xs border rounded-lg focus:outline-none focus:ring-2 ${
                    errors.street
                      ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                      : 'border-slate-300 focus:ring-sky-500'
                  }`}
                />
                {errors.street && <p className="text-[11px] text-rose-600 font-medium mt-1">{errors.street}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Número
                </label>
                <input
                  type="text"
                  placeholder="123"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Complemento
                </label>
                <input
                  type="text"
                  placeholder="Apto, Bloco, Casa..."
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bairro
                </label>
                <input
                  type="text"
                  placeholder="Centro"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CEP
                </label>
                <input
                  type="text"
                  maxLength={9}
                  placeholder="00000-000"
                  value={cep}
                  onChange={(e) => setCep(formatCEP(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cidade
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  UF / Estado
                </label>
                <input
                  type="text"
                  maxLength={2}
                  placeholder="SP"
                  value={state}
                  onChange={(e) => setState(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-xs uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Seção 3: Modalidade de Cadastro (Conveniado ou Particular) */}
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3.5">
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                3. Modalidade de Cadastro
              </h4>
              <p className="text-[11px] text-slate-500">
                Selecione se o cliente contratará um plano mensal conveniado ou se fará atendimentos particulares avulsos.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                onClick={() => setClientType('conveniado')}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  clientType === 'conveniado'
                    ? 'border-sky-600 bg-sky-50/70 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                      clientType === 'conveniado' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-xs text-slate-900">Conveniado</span>
                  </div>
                  {clientType === 'conveniado' && (
                    <span className="text-[10px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-full">
                      Selecionado
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Possui plano com mensalidade recorrente, carências contratuais e emissão de carteirinha de convênio.
                </p>
              </div>

              <div
                onClick={() => setClientType('particular')}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  clientType === 'particular'
                    ? 'border-amber-600 bg-amber-50/70 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                      clientType === 'particular' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-xs text-slate-900">Particular (Avulso)</span>
                  </div>
                  {clientType === 'particular' && (
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                      Selecionado
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Sem mensalidades nem boletos. Paga avulso por guia emitida. Gera código de identificação sem carteirinha.
                </p>
              </div>
            </div>

            {/* Caso Particular seja escolhido: aviso explicativo e oculta plano */}
            {clientType === 'particular' ? (
              <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Cliente Particular Selecionado</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Não haverá cobrança de mensalidade e não serão gerados boletos recorrentes. O cliente poderá emitir guias particulares para si e seus dependentes. Você poderá migrá-lo para conveniado posteriormente com cálculo proporcional.
                  </p>
                </div>
              </div>
            ) : (
              /* Caso Conveniado: Exibe seleção de plano e vencimento */
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Selecione o Plano de Saúde para Adesão:
                  </label>
                </div>

                {activePlans.length === 0 ? (
                  <div className="p-3 mb-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                    Nenhum plano está ativo para novas vendas no momento. Ative um plano no menu Sistema antes de cadastrar clientes.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                    {activePlans.map((p) => {
                      const isSelected = p.id === selectedPlanId;
                      return (
                        <div
                          key={p.id}
                          onClick={() => setSelectedPlanId(p.id)}
                          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                            isSelected
                              ? 'border-sky-600 bg-sky-50/50 ring-1 ring-sky-600'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-xs text-slate-900">{p.name}</span>
                            {p.popular && (
                              <span className="text-[10px] text-sky-700 font-semibold bg-sky-100 px-1.5 py-0.5 rounded">
                                Popular
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-sm font-bold text-sky-700 tabular-nums">
                            {formatCurrency(p.basePrice)} <span className="text-[11px] font-normal text-slate-500">/mês</span>
                          </div>

                          <div className="mt-2 pt-2 border-t border-slate-200/80 text-[10px]">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                              <ShieldCheck className="w-3 h-3 text-emerald-600" />
                              <span>Dependentes 100% Isentos</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div data-error-field="plan">
                  {errors.plan && (
                    <p className="text-[11px] text-rose-600 font-semibold mb-3">{errors.plan}</p>
                  )}
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                    Melhor Dia de Vencimento da Mensalidade:
                  </label>
                  <div className="flex gap-2">
                    {[5, 10, 15, 20, 25, 28].map((day) => (
                      <button
                        type="button"
                        key={day}
                        onClick={() => setDueDay(day)}
                        className={`w-9 h-8 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          dueDay === day
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Seção 4: Cadastro de Dependentes com Isenção */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-600" />
                  <span>4. Dependentes Vinculados ({dependents.length})</span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Cônjuge, Pai/Mãe e Outros possuem isenção completa e irrestrita. Para Filho(a), a isenção vale até completar 21 anos (ou vitalícia para PCD).
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddDependent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar Dependente</span>
              </button>
            </div>

            {dependents.length === 0 ? (
              <div className="p-4 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500 bg-slate-50">
                Nenhum dependente adicionado. O titular terá plano individual. Clique acima para incluir familiares.
              </div>
            ) : (
              <div className="space-y-3">
                {dependents.map((dep, idx) => {
                  const isChildRel = dep.relationship === 'child';
                  return (
                    <div key={idx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-800">
                            Dependente #{idx + 1}
                          </span>
                          {!isChildRel ? (
                            <span className="text-[10px] font-bold text-teal-800 bg-teal-100 px-2 py-0.5 rounded-sm">
                              Isenção Irrestrita (Sem Limite)
                            </span>
                          ) : dep.isPcd ? (
                            <span className="text-[10px] font-bold text-indigo-800 bg-indigo-100 px-2 py-0.5 rounded-sm">
                              PCD (Permanência Vitalícia)
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-sm">
                              100% Isento (Filho(a) até 21 anos)
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDependent(idx)}
                          className="text-slate-400 hover:text-rose-600 p-1 rounded-md transition-colors cursor-pointer"
                          title="Remover dependente"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2" data-error-field={`dep_${idx}_name`}>
                          <label className={`block text-[11px] font-semibold mb-1 ${errors[`dep_${idx}_name`] ? 'text-rose-700' : 'text-slate-600'}`}>
                            Nome do Dependente *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Nome completo"
                            value={dep.name}
                            onChange={(e) => handleDependentChange(idx, 'name', e.target.value)}
                            aria-invalid={Boolean(errors[`dep_${idx}_name`])}
                            className={`w-full px-2.5 py-1.5 text-xs border rounded-lg focus:outline-none focus:ring-1 ${
                              errors[`dep_${idx}_name`]
                                ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                                : 'bg-white border-slate-300 focus:ring-sky-500'
                            }`}
                          />
                          {errors[`dep_${idx}_name`] && (
                            <p className="text-[11px] text-rose-600 font-medium mt-1">
                              {errors[`dep_${idx}_name`]}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Parentesco
                          </label>
                          <select
                            value={dep.relationship}
                            onChange={(e) => handleDependentChange(idx, 'relationship', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                          >
                            <option value="spouse">Cônjuge</option>
                            <option value="child">Filho(a)</option>
                            <option value="parent">Pai/Mãe</option>
                            <option value="other">Outro Dependente</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            CPF do Dependente
                          </label>
                          <input
                            type="text"
                            maxLength={14}
                            placeholder="000.000.000-00"
                            value={dep.cpf}
                            onChange={(e) => handleDependentChange(idx, 'cpf', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                          />
                        </div>

                        <div className="sm:col-span-2" data-error-field={`dep_${idx}_birthDate`}>
                          <label className={`block text-[11px] font-semibold mb-1 ${errors[`dep_${idx}_birthDate`] ? 'text-rose-700' : 'text-slate-600'}`}>
                            Data de Nascimento *
                          </label>
                          <input
                            type="date"
                            required
                            value={dep.birthDate}
                            onChange={(e) => handleDependentChange(idx, 'birthDate', e.target.value)}
                            aria-invalid={Boolean(errors[`dep_${idx}_birthDate`])}
                            className={`w-full px-2.5 py-1.5 text-xs border rounded-lg focus:outline-none focus:ring-1 ${
                              errors[`dep_${idx}_birthDate`]
                                ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 focus:ring-rose-500'
                                : 'bg-white border-slate-300 focus:ring-sky-500'
                            }`}
                          />
                          {errors[`dep_${idx}_birthDate`] && (
                            <p className="text-[11px] text-rose-600 font-medium mt-1">
                              {errors[`dep_${idx}_birthDate`]}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Condição Especial: Pessoa com Deficiência (PCD) */}
                      <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id={`dep-pcd-${idx}`}
                            checked={dep.isPcd || false}
                            onChange={(e) => handleDependentChange(idx, 'isPcd', e.target.checked)}
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                          />
                          <label
                            htmlFor={`dep-pcd-${idx}`}
                            className="text-[11px] font-semibold text-slate-700 cursor-pointer flex items-center gap-1.5"
                          >
                            <span className="font-bold text-indigo-800">Pessoa com Deficiência (PCD)</span>
                            <span className="text-slate-500 text-[10.5px]">
                              {isChildRel
                                ? '— sem limite de 21 anos, permanência indeterminada'
                                : '— dado cadastral (este parentesco já possui isenção irrestrita)'}
                            </span>
                          </label>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>

        {/* Rodapé fixo com Resumo do Valor Total e Botões */}
        <div className="pt-4 border-t border-slate-200 shrink-0 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs">
            {clientType === 'particular' ? (
              <div>
                <div className="font-semibold text-amber-800 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  <span>Cliente Particular (Avulso)</span>
                </div>
                <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5 mt-0.5">
                  <span>Mensalidade:</span>
                  <span className="font-mono text-emerald-700 tabular-nums font-bold text-base">
                    R$ 0,00
                  </span>
                  <span className="text-slate-500 text-xs font-normal">
                    (Sem boletos mensais • {dependents.length} dependente(s) avulso(s))
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <div className="text-slate-500">
                  Titular ({formatCurrency(selectedPlan.basePrice)}) • {dependents.length} dependente(s) 100% isento(s)
                </div>
                <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <span>Mensalidade Total:</span>
                  <span className="font-mono text-sky-700 tabular-nums font-bold text-base">
                    {formatCurrency(totalMonthlyAmount)}
                  </span>
                  <span className="text-slate-500 text-xs font-normal">/mês (vence dia {dueDay})</span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            {clientType === 'particular' ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSubmit}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>{isSaving ? 'Salvando...' : 'Cadastrar Cliente Particular'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSubmit}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isSaving ? 'Salvando...' : 'Emitir Cartão & Cadastrar'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

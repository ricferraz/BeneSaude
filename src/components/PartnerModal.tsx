import React, { useState } from 'react';
import { Partner, BenefitCategory, PartnerSpecialtyPrice } from '../types';
import {
  X, Building2, Percent, Plus, Trash2, Tag, KeyRound, Eye, EyeOff, AlertCircle, Loader2,
} from 'lucide-react';
import { formatCategoryBR } from '../utils/formatters';

interface PartnerModalProps {
  partner?: Partner | null;
  onClose: () => void;
  onSave: (partner: Partner) => Promise<{ ok: boolean; error?: string }> | void;
}

export const PartnerModal: React.FC<PartnerModalProps> = ({
  partner,
  onClose,
  onSave,
}) => {
  const isEditing = !!partner;

  const [name, setName] = useState(partner?.name || '');
  const [category, setCategory] = useState<BenefitCategory>(partner?.category || 'consultation');
  const [discountPercentage, setDiscountPercentage] = useState<number>(partner?.discountPercentage || 50);
  const [phone, setPhone] = useState(partner?.phone || '');
  const [email, setEmail] = useState(partner?.email || '');
  const [address, setAddress] = useState(partner?.address || '');
  const [city, setCity] = useState(partner?.city || 'São Paulo - SP');
  const [notes, setNotes] = useState(partner?.notes || '');
  const [active, setActive] = useState<boolean>(partner ? partner.active !== false : true);

  // Credenciais individuais do Portal de Consulta Externa
  const [portalAccessEnabled, setPortalAccessEnabled] = useState<boolean>(
    Boolean(partner?.portalAccessEnabled)
  );
  const [portalUsername, setPortalUsername] = useState<string>(partner?.portalUsername || '');
  const [portalPassword, setPortalPassword] = useState<string>('');
  const [showPortalPassword, setShowPortalPassword] = useState<boolean>(false);
  const hasExistingPortalPassword = Boolean(partner?.hasPortalPassword);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Lista de especialidades com tabela de preços tríplice (Custo, Particular, Conveniado)
  const [specialties, setSpecialties] = useState<PartnerSpecialtyPrice[]>(() => {
    if (partner?.specialties && partner.specialties.length > 0) {
      return partner.specialties;
    }
    return [
      {
        id: `spec_${Date.now()}_1`,
        name: 'Consulta Clínica Geral',
        category: 'consultation',
        costPrice: 50.00,
        privatePrice: 180.00,
        memberPrice: 70.00,
      },
    ];
  });

  // Estado para adicionar nova especialidade rápida
  const [newSpecName, setNewSpecName] = useState('');
  const [newSpecCategory, setNewSpecCategory] = useState<BenefitCategory>(category);
  const [newSpecCost, setNewSpecCost] = useState<number>(50);
  const [newSpecPrivate, setNewSpecPrivate] = useState<number>(180);
  const [newSpecMember, setNewSpecMember] = useState<number>(70);
  const [showAddSpecForm, setShowAddSpecForm] = useState(false);

  const handleAddSpecialty = () => {
    if (!newSpecName.trim()) return;

    const newSpec: PartnerSpecialtyPrice = {
      id: `spec_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: newSpecName.trim(),
      category: newSpecCategory,
      costPrice: Number(newSpecCost) || 0,
      privatePrice: Number(newSpecPrivate) || 0,
      memberPrice: Number(newSpecMember) || 0,
    };

    setSpecialties([...specialties, newSpec]);
    setNewSpecName('');
    setShowAddSpecForm(false);
  };

  const handleRemoveSpecialty = (specId: string) => {
    setSpecialties(specialties.filter((s) => s.id !== specId));
  };

  const handleUpdateSpecialty = (specId: string, field: keyof PartnerSpecialtyPrice, value: any) => {
    setSpecialties(
      specialties.map((s) => (s.id === specId ? { ...s, [field]: value } : s))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const cleanPortalUsername = portalUsername.trim().toLowerCase();
    if (cleanPortalUsername && !/^[a-z0-9._-]{3,40}$/.test(cleanPortalUsername)) {
      setSaveError(
        'O login do portal deve ter entre 3 e 40 caracteres (letras minúsculas, números, ponto, hífen ou sublinhado).'
      );
      return;
    }
    if (portalPassword && portalPassword.length < 6) {
      setSaveError('A senha do portal deve ter no mínimo 6 caracteres.');
      return;
    }
    if (portalAccessEnabled) {
      if (!cleanPortalUsername) {
        setSaveError('Informe o login do parceiro para ativar o acesso ao portal de consulta.');
        return;
      }
      if (!portalPassword && !hasExistingPortalPassword) {
        setSaveError('Defina uma senha com pelo menos 6 caracteres para ativar o acesso ao portal.');
        return;
      }
    }

    const savedPartner: Partner = {
      id: partner?.id || `part_${Date.now()}`,
      name,
      category,
      discountPercentage,
      phone,
      email,
      address,
      city,
      notes,
      active,
      specialties: specialties.length > 0 ? specialties : undefined,
      portalAccessEnabled,
      portalUsername: cleanPortalUsername,
      ...(portalPassword ? { portalPassword } : {}),
      hasPortalPassword: hasExistingPortalPassword || Boolean(portalPassword),
    };

    setIsSaving(true);
    setSaveError(null);
    try {
      const result = await onSave(savedPartner);
      if (result && !result.ok) {
        setSaveError(result.error || 'Não foi possível salvar o parceiro.');
        return;
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing ? 'Editar Parceiro Credenciado' : 'Cadastrar Novo Parceiro'}
              </h3>
              <p className="text-xs text-slate-500">
                Configure os dados cadastrais e as especialidades com valores de Custo, Particular e Conveniado.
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

        <form onSubmit={handleSubmit} className="space-y-4 text-xs flex-1 overflow-y-auto pr-1">
          {/* Dados Gerais */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Nome da Empresa / Clínica / Médico *
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Hospital & Centro Médico São Lucas"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Categoria Principal *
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
                Desconto Médio Garantido (%) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={99}
                  required
                  value={discountPercentage}
                  onChange={(e) => setDiscountPercentage(Number(e.target.value))}
                  className="w-full px-3 py-2 pr-8 font-mono font-bold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <Percent className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Telefone / WhatsApp para Agendamento
              </label>
              <input
                type="text"
                placeholder="(11) 3333-4444"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                E-mail para Contato / Guias
              </label>
              <input
                type="email"
                placeholder="convenios@clinica.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Endereço Completo *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Av. Paulista, 1200 - Bela Vista"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Cidade / UF *
              </label>
              <input
                type="text"
                required
                placeholder="São Paulo - SP"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Seção de Especialidades e Tabela Tríplice de Preços */}
          <div className="pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-sky-600" />
                  <span>Especialidades e Tabela Tríplice de Preços ({specialties.length})</span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Defina o <strong>Custo</strong> (repasse ao médico), <strong>Particular</strong> (avulso) e <strong>Conveniado</strong> (tarifa com desconto do plano).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSpecForm(!showAddSpecForm)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-sky-50 text-sky-700 border border-sky-200 rounded-lg text-xs font-semibold hover:bg-sky-100 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar Especialidade</span>
              </button>
            </div>

            {/* Formulário para Adicionar Especialidade */}
            {showAddSpecForm && (
              <div className="p-3 mb-3 bg-sky-50/70 border border-sky-200 rounded-xl space-y-2.5 animate-in fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                      Nome da Especialidade / Procedimento *
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Cardiologia, Ultrassom, Dermatologia..."
                      value={newSpecName}
                      onChange={(e) => setNewSpecName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                      Categoria
                    </label>
                    <select
                      value={newSpecCategory}
                      onChange={(e) => setNewSpecCategory(e.target.value as BenefitCategory)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      <option value="consultation">Consulta Médica</option>
                      <option value="exam">Exame Diagnóstico</option>
                      <option value="dental">Odontologia</option>
                      <option value="pharmacy">Farmácia</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                      1. Custo (Médico) R$
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newSpecCost}
                      onChange={(e) => setNewSpecCost(Number(e.target.value))}
                      className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                      2. Particular (Avulso) R$
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newSpecPrivate}
                      onChange={(e) => setNewSpecPrivate(Number(e.target.value))}
                      className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-800 mb-0.5">
                      3. Conveniado R$
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newSpecMember}
                      onChange={(e) => setNewSpecMember(Number(e.target.value))}
                      className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-emerald-300 rounded-lg text-emerald-900"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddSpecForm(false)}
                    className="px-3 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleAddSpecialty}
                    className="px-4 py-1 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-lg text-xs cursor-pointer"
                  >
                    Adicionar à Tabela
                  </button>
                </div>
              </div>
            )}

            {/* Tabela de Especialidades Cadastradas */}
            {specialties.length === 0 ? (
              <div className="p-4 border border-dashed border-slate-300 rounded-xl text-center text-slate-400 text-xs">
                Nenhuma especialidade cadastrada ainda. Clique no botão acima para adicionar.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 text-[11px] uppercase font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Especialidade / Procedimento</th>
                      <th className="px-2 py-2 text-right">Custo (R$)</th>
                      <th className="px-2 py-2 text-right">Particular (R$)</th>
                      <th className="px-2 py-2 text-right text-emerald-800">Conveniado (R$)</th>
                      <th className="px-2 py-2 text-center w-10">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {specialties.map((spec) => (
                      <tr key={spec.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {spec.name}
                          <span className="block text-[10px] text-slate-400">
                            {formatCategoryBR(spec.category)}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-slate-600">
                          <input
                            type="number"
                            step="0.01"
                            value={spec.costPrice}
                            onChange={(e) =>
                              handleUpdateSpecialty(spec.id, 'costPrice', Number(e.target.value))
                            }
                            className="w-20 px-1.5 py-0.5 text-right font-mono text-xs border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-slate-700">
                          <input
                            type="number"
                            step="0.01"
                            value={spec.privatePrice}
                            onChange={(e) =>
                              handleUpdateSpecialty(spec.id, 'privatePrice', Number(e.target.value))
                            }
                            className="w-20 px-1.5 py-0.5 text-right font-mono text-xs border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-bold text-emerald-700">
                          <input
                            type="number"
                            step="0.01"
                            value={spec.memberPrice}
                            onChange={(e) =>
                              handleUpdateSpecialty(spec.id, 'memberPrice', Number(e.target.value))
                            }
                            className="w-20 px-1.5 py-0.5 text-right font-mono font-bold text-xs border border-emerald-300 rounded bg-emerald-50/50 text-emerald-900"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveSpecialty(spec.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                            title="Remover especialidade"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Observações / Instruções de Encaminhamento
            </label>
            <textarea
              rows={2}
              placeholder="Ex: Exames laboratoriais sem necessidade de agendamento prévio. Jejum de 8 a 12 horas."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Acesso ao Portal de Consulta Externa */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-sky-600" />
                  <span>Acesso ao Portal de Consulta Externa</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Permite que este parceiro consulte individualmente se o benefício de um cliente está Ativo, Bloqueado ou Suspenso/Cancelado.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="portalAccessEnabled"
                checked={portalAccessEnabled}
                onChange={(e) => {
                  setPortalAccessEnabled(e.target.checked);
                  if (saveError) setSaveError(null);
                }}
                className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
              />
              <label htmlFor="portalAccessEnabled" className="font-semibold text-slate-700 cursor-pointer">
                Habilitar login individual no Portal de Consulta Externa
              </label>
            </div>

            {(portalAccessEnabled || portalUsername || hasExistingPortalPassword) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Login do Parceiro {portalAccessEnabled ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    value={portalUsername}
                    onChange={(e) => {
                      setPortalUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''));
                      if (saveError) setSaveError(null);
                    }}
                    placeholder="ex.: clinica.saolucas"
                    autoComplete="off"
                    className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <span className="block text-[10.5px] text-slate-500 mt-1">
                    3 a 40 caracteres: letras minúsculas, números, ponto, hífen ou sublinhado.
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {hasExistingPortalPassword ? 'Nova Senha (opcional)' : 'Senha de Acesso'}
                    {portalAccessEnabled && !hasExistingPortalPassword ? ' *' : ''}
                  </label>
                  <div className="relative">
                    <input
                      type={showPortalPassword ? 'text' : 'password'}
                      value={portalPassword}
                      onChange={(e) => {
                        setPortalPassword(e.target.value);
                        if (saveError) setSaveError(null);
                      }}
                      placeholder={
                        hasExistingPortalPassword
                          ? 'Deixe em branco para manter a senha atual'
                          : 'Mínimo 6 caracteres'
                      }
                      autoComplete="new-password"
                      className="w-full px-3 py-2 pr-9 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPortalPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      title={showPortalPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                      {showPortalPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <span className="block text-[10.5px] text-slate-500 mt-1">
                    {hasExistingPortalPassword
                      ? 'Senha já cadastrada e protegida. Preencha apenas para redefinir.'
                      : 'Armazenada com criptografia irreversível no servidor.'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <input
              type="checkbox"
              id="active"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
            />
            <label htmlFor="active" className="font-semibold text-slate-700 cursor-pointer">
              Credenciado Ativo na Rede (visível para emissão de guias e acesso ao portal)
            </label>
          </div>

          {saveError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Rodapé do Form */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-sky-600 hover:bg-sky-700 active:scale-98 text-white font-bold rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-60"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSaving ? 'Salvando...' : 'Salvar Parceiro & Tabela de Preços'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

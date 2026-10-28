import React, { useState } from 'react';
import { CompanySettings, PixKeyType } from '../types';
import { formatCPF, formatPhone, formatWhatsAppBillingMessage } from '../utils/formatters';
import { buildOfficialPixPayload } from '../utils/pixOfficial';
import { DEFAULT_WHATSAPP_BILLING_TEMPLATE } from '../data/mockData';
import {
  Building2, Image as ImageIcon, Upload, Link as LinkIcon,
  Save, RefreshCw, CheckCircle2, Phone, Mail, MapPin,
  FileText, ShieldCheck, Smartphone, QrCode, Trash2,
  MessageSquare, Sparkles, RotateCcw, KeyRound, Database,
  Server, AlertTriangle, Check, Layers
} from 'lucide-react';
import { DatabaseStatus, triggerDatabaseSeedApi, testDatabaseConnectionApi, saveDatabaseConfigApi } from '../services/api';

interface CompanySettingsViewProps {
  settings: CompanySettings;
  onSaveSettings: (updated: CompanySettings) => void;
  onResetDefaults?: () => void;
  dbStatus?: DatabaseStatus | null;
  onRefreshDbStatus?: () => void;
}

export const CompanySettingsView: React.FC<CompanySettingsViewProps> = ({
  settings,
  onSaveSettings,
  onResetDefaults,
  dbStatus,
  onRefreshDbStatus,
}) => {
  const [formData, setFormData] = useState<CompanySettings>({
    ...settings,
    pixKeyType: settings.pixKeyType || 'cnpj',
    whatsappBillingTemplate: settings.whatsappBillingTemplate || DEFAULT_WHATSAPP_BILLING_TEMPLATE,
  });
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedResult, setSeedResult] = useState<string | null>(null);
  const [logoInputType, setLogoInputType] = useState<'upload' | 'url'>('upload');
  const [urlInput, setUrlInput] = useState<string>(settings.logoUrl || '');
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Estados para edição e teste de conexão com o banco
  const [showDbEditor, setShowDbEditor] = useState(false);
  const [dbForm, setDbForm] = useState({
    host: dbStatus?.config?.host || 'localhost',
    port: dbStatus?.config?.port || '5432',
    user: dbStatus?.config?.user || 'postgres',
    password: '',
    database: dbStatus?.config?.database || 'benesaude',
    ssl: dbStatus?.config?.ssl || false,
    connectionString: '',
  });
  const [isTestingDb, setIsTestingDb] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<{
    success: boolean;
    message: string;
    version?: string;
    serverTime?: string;
    error?: string;
    hint?: string;
  } | null>(null);
  const [isSavingDb, setIsSavingDb] = useState(false);

  const handleInsertVariable = (variable: string) => {
    const current = formData.whatsappBillingTemplate || DEFAULT_WHATSAPP_BILLING_TEMPLATE;
    setFormData((prev) => ({
      ...prev,
      whatsappBillingTemplate: `${current} ${variable}`,
    }));
  };

  const handleResetWhatsAppTemplate = () => {
    if (window.confirm('Deseja restaurar a mensagem de cobrança do WhatsApp para o modelo padrão completo?')) {
      setFormData((prev) => ({
        ...prev,
        whatsappBillingTemplate: DEFAULT_WHATSAPP_BILLING_TEMPLATE,
      }));
    }
  };

  // Manipulador de upload de imagem local
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Por favor, selecione um arquivo de imagem válido (PNG, JPG, SVG ou WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        setFormData((prev) => ({
          ...prev,
          logoUrl: result,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  // Aplicar URL manual
  const handleApplyUrl = () => {
    if (urlInput.trim()) {
      setFormData((prev) => ({
        ...prev,
        logoUrl: urlInput.trim(),
      }));
    }
  };

  // Remover logo
  const handleRemoveLogo = () => {
    setFormData((prev) => ({
      ...prev,
      logoUrl: '',
    }));
    setUrlInput('');
  };

  // Formatação de CNPJ
  const formatCNPJ = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 14);
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
    if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
    if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(formData);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3500);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Banner Superior com Resumo e Ação de Salvar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">
              Configurações Gerais da Empresa & Sistema
            </h3>
            {savedSuccess && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-bold text-emerald-800 bg-emerald-100 rounded-full animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Salvo com sucesso!</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Personalize a identidade da marca, logotipo oficial e dados cadastrais exibidos na página inicial, boletos Pix e carteirinhas.
          </p>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {onResetDefaults && (
            <button
              type="button"
              onClick={onResetDefaults}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              Restaurar Padrões
            </button>
          )}

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Salvar Configurações</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* COLUNA 1: LOGOTIPO & IDENTIDADE VISUAL */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-sky-600" />
              <span>Logotipo da Empresa</span>
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Utilizado no topo do sistema, cabeçalhos de boletos Pix e cartões.
            </p>
          </div>

          {/* Pré-visualização do Logotipo */}
          <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center min-h-[140px] text-center">
            {formData.logoUrl ? (
              <div className="space-y-2 flex flex-col items-center">
                <img
                  src={formData.logoUrl}
                  alt="Logotipo da Empresa"
                  className="max-h-20 max-w-full object-contain rounded-md"
                />
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer pt-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remover Logotipo</span>
                </button>
              </div>
            ) : (
              <div className="text-slate-400 flex flex-col items-center gap-1.5">
                <div className="w-12 h-12 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center">
                  <ShieldCheck className="w-7 h-7" />
                </div>
                <span className="text-xs font-semibold text-slate-600">Ícone Padrão do Sistema</span>
                <span className="text-[10px] text-slate-400">Nenhum arquivo de logotipo carregado</span>
              </div>
            )}
          </div>

          {/* Alternador de Método de Inserção de Logo */}
          <div className="space-y-2 pt-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              Forma de Inserção do Logotipo:
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setLogoInputType('upload')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                  logoInputType === 'upload'
                    ? 'bg-white text-sky-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload de Arquivo</span>
              </button>
              <button
                type="button"
                onClick={() => setLogoInputType('url')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                  logoInputType === 'url'
                    ? 'bg-white text-sky-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LinkIcon className="w-3.5 h-3.5" />
                <span>Link de Imagem (URL)</span>
              </button>
            </div>

            {logoInputType === 'upload' ? (
              <div className="pt-2">
                <label className="block w-full cursor-pointer">
                  <span className="sr-only">Escolher arquivo de logotipo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="block w-full text-xs text-slate-500
                      file:mr-3 file:py-1.5 file:px-3
                      file:rounded-lg file:border-0
                      file:text-xs file:font-semibold
                      file:bg-sky-50 file:text-sky-700
                      hover:file:bg-sky-100 cursor-pointer"
                  />
                </label>
                <p className="text-[10px] text-slate-400 mt-1">
                  Formatos recomendados: PNG, SVG ou JPG com fundo transparente.
                </p>
              </div>
            ) : (
              <div className="pt-2 space-y-2">
                <input
                  type="url"
                  placeholder="https://exemplo.com/logotipo.png"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="w-full py-1.5 text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer"
                >
                  Carregar URL da Imagem
                </button>
              </div>
            )}
          </div>
        </div>

        {/* COLUNA 2 & 3: DADOS CADASTRAIS DA EMPRESA */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card: Identificação da Empresa e Nome do Sistema */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-sky-600" />
                <span>Identificação Jurídica & Nome do Sistema</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Esses dados são impressos nas guias de pagamento e no topo das telas.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nome do Sistema *
                </label>
                <input
                  type="text"
                  required
                  value={formData.systemName}
                  onChange={(e) => setFormData({ ...formData, systemName: e.target.value })}
                  placeholder="Ex: BeneSaúde Card"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500 font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  CNPJ da Empresa *
                </label>
                <input
                  type="text"
                  required
                  value={formData.cnpj}
                  onChange={(e) => setFormData({ ...formData, cnpj: formatCNPJ(e.target.value) })}
                  placeholder="00.000.000/0001-00"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Razão Social da Empresa *
                </label>
                <input
                  type="text"
                  required
                  value={formData.companyName}
                  onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                  placeholder="Ex: BeneSaúde Benefícios & Saúde Suplementar Ltda"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nome Fantasia
                </label>
                <input
                  type="text"
                  value={formData.tradeName || ''}
                  onChange={(e) => setFormData({ ...formData, tradeName: e.target.value })}
                  placeholder="Ex: BeneSaúde Card"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>

              {/* Configuração Rigorosa da Chave Pix do Banco Central */}
              <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2 mb-2">
                  <KeyRound className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Chave Pix Oficial da Empresa (Recebimento)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tipo da Chave Pix *
                    </label>
                    <select
                      value={formData.pixKeyType || 'cnpj'}
                      onChange={(e) => {
                        const newType = e.target.value as PixKeyType;
                        setFormData((prev) => ({
                          ...prev,
                          pixKeyType: newType,
                        }));
                      }}
                      className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer font-medium"
                    >
                      <option value="cnpj">CNPJ (Pessoa Jurídica)</option>
                      <option value="cpf">CPF (Pessoa Física)</option>
                      <option value="phone">Telefone Celular (+55)</option>
                      <option value="email">E-mail</option>
                      <option value="random">Chave Aleatória (EVP)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Chave Pix para Recebimento *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.pixKey}
                      onChange={(e) => {
                        const val = e.target.value;
                        const currentType = formData.pixKeyType || 'cnpj';
                        let formatted = val;
                        if (currentType === 'cnpj') {
                          formatted = formatCNPJ(val);
                        } else if (currentType === 'cpf') {
                          formatted = formatCPF(val);
                        } else if (currentType === 'phone') {
                          formatted = formatPhone(val);
                        }
                        setFormData({ ...formData, pixKey: formatted });
                      }}
                      placeholder={
                        formData.pixKeyType === 'cnpj'
                          ? '00.000.000/0000-00'
                          : formData.pixKeyType === 'cpf'
                          ? '000.000.000-00'
                          : formData.pixKeyType === 'phone'
                          ? '(11) 99999-9999'
                          : formData.pixKeyType === 'email'
                          ? 'financeiro@suaempresa.com.br'
                          : 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="mt-2 text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Padrão Oficial Banco Central (BR Code):</strong> A definição explícita do tipo impede confusão entre CPF e Celular (ambos com 11 dígitos). Para números de celular, o prefixo internacional <code>+55</code> é incluído automaticamente no payload EMV, assegurando que o app de qualquer banco processe o pagamento sem erros.
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Card: Canais de Contato & Suporte */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-sky-600" />
                <span>Canais de Atendimento & Cobrança</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                O WhatsApp será utilizado como canal oficial de envio de boletos e mensagens aos clientes.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  WhatsApp Oficial *
                </label>
                <input
                  type="text"
                  required
                  value={formData.whatsapp}
                  onChange={(e) => setFormData({ ...formData, whatsapp: formatPhone(e.target.value) })}
                  placeholder="(11) 90000-0000"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Telefone Comercial
                </label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: formatPhone(e.target.value) })}
                  placeholder="(11) 3000-0000"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  E-mail de Contato *
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="contato@empresa.com.br"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Card: Endereço da Sede */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-sky-600" />
                <span>Endereço da Sede / Emissor</span>
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">CEP</label>
                <input
                  type="text"
                  value={formData.address.cep}
                  onChange={(e) => setFormData({
                    ...formData,
                    address: { ...formData.address, cep: e.target.value }
                  })}
                  placeholder="00000-000"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Logradouro / Rua</label>
                <input
                  type="text"
                  value={formData.address.street}
                  onChange={(e) => setFormData({
                    ...formData,
                    address: { ...formData.address, street: e.target.value }
                  })}
                  placeholder="Avenida / Rua"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Número</label>
                <input
                  type="text"
                  value={formData.address.number}
                  onChange={(e) => setFormData({
                    ...formData,
                    address: { ...formData.address, number: e.target.value }
                  })}
                  placeholder="123"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Complemento</label>
                <input
                  type="text"
                  value={formData.address.complement || ''}
                  onChange={(e) => setFormData({
                    ...formData,
                    address: { ...formData.address, complement: e.target.value }
                  })}
                  placeholder="Sala, Andar..."
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Bairro</label>
                <input
                  type="text"
                  value={formData.address.neighborhood}
                  onChange={(e) => setFormData({
                    ...formData,
                    address: { ...formData.address, neighborhood: e.target.value }
                  })}
                  placeholder="Bairro"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cidade</label>
                <input
                  type="text"
                  value={formData.address.city}
                  onChange={(e) => setFormData({
                    ...formData,
                    address: { ...formData.address, city: e.target.value }
                  })}
                  placeholder="Cidade"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">UF</label>
                <input
                  type="text"
                  maxLength={2}
                  value={formData.address.state}
                  onChange={(e) => setFormData({
                    ...formData,
                    address: { ...formData.address, state: e.target.value.toUpperCase() }
                  })}
                  placeholder="SP"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SEÇÃO 3: PERSONALIZAÇÃO DA MENSAGEM DE COBRANÇA VIA WHATSAPP */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              <span>Mensagem Personalizada de Cobrança (WhatsApp)</span>
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Defina o modelo de texto enviado automaticamente ao clicar em "Cobrar via WhatsApp". Utilize as variáveis dinâmicas que serão substituídas com os dados do cliente e da fatura.
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetWhatsAppTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Restaurar Mensagem Padrão</span>
          </button>
        </div>

        {/* Barra de Variáveis Rápidas para Inserção */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
            Clique nas variáveis para inserir no texto:
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              { tag: '{cliente}', label: 'Nome do Cliente' },
              { tag: '{identificador}', label: 'Identificador (ex: BOL1001-0001)' },
              { tag: '{cartao}', label: 'Nome do Cartão' },
              { tag: '{plano}', label: 'Plano Contratado' },
              { tag: '{valor}', label: 'Valor Total (R$)' },
              { tag: '{vencimento}', label: 'Data de Vencimento' },
              { tag: '{pix}', label: 'Código Pix Copia e Cola' },
            ].map((v) => (
              <button
                key={v.tag}
                type="button"
                onClick={() => handleInsertVariable(v.tag)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors cursor-pointer"
                title={`Inserir ${v.label}`}
              >
                <span>{v.tag}</span>
                <span className="text-[10px] font-sans text-emerald-600">({v.label})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-1">
          {/* Editor do Template */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-700">
              Modelo de Texto (suporta formatação WhatsApp: *negrito*, _itálico_, `código`):
            </label>
            <textarea
              rows={11}
              value={formData.whatsappBillingTemplate || DEFAULT_WHATSAPP_BILLING_TEMPLATE}
              onChange={(e) => setFormData({ ...formData, whatsappBillingTemplate: e.target.value })}
              className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white leading-relaxed"
              placeholder="Digite a mensagem com as variáveis {cliente}, {identificador}, {valor}, {vencimento}, {pix}..."
            />
          </div>

          {/* Pré-visualização ao vivo do WhatsApp */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                <span>Simulação do WhatsApp do Cliente (Ao Vivo):</span>
              </label>
              <span className="text-[10px] text-slate-400">Exemplo com dados fictícios</span>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-white min-h-[220px] flex flex-col justify-end">
              <div className="bg-[#128c7e] text-white text-[11px] font-bold px-3 py-1.5 rounded-t-lg -mx-4 -mt-4 mb-3 flex items-center justify-between">
                <span>{formData.companyName || formData.systemName}</span>
                <span className="text-[10px] font-normal opacity-80">Online</span>
              </div>

              <div className="bg-[#e7fedb] text-slate-900 p-3 rounded-lg rounded-tl-none shadow-xs text-xs whitespace-pre-wrap leading-relaxed max-w-[95%]">
                {formatWhatsAppBillingMessage(formData.whatsappBillingTemplate, {
                  clientName: 'Carlos Eduardo da Silva',
                  systemName: formData.systemName || 'BeneSaúde Card',
                  planName: 'Plano Saúde Família Plus',
                  amount: 79.80,
                  dueDate: '2026-10-28',
                  boletoCode: 'BOL1001-0001',
                  pixCode: buildOfficialPixPayload({
                    pixKey: formData.pixKey || '12345678000190',
                    pixKeyType: formData.pixKeyType || 'cnpj',
                    merchantName: formData.companyName || formData.systemName || 'BENESAUDE BENEFICIOS',
                    merchantCity: formData.address?.city || 'SAO PAULO',
                    amount: 79.80,
                    txid: 'BOL1001-0001',
                  }) || '00020126580014br.gov.bcb.pix...',
                })}
                <div className="text-[9px] text-slate-500 text-right mt-1.5 flex items-center justify-end gap-1">
                  <span>14:32</span>
                  <span className="text-sky-600 font-bold">✓✓</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Card: Banco de Dados Relacional PostgreSQL (Servidor Próprio) */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-sky-50 text-sky-700 rounded-xl border border-sky-200">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <span>Banco de Dados PostgreSQL (Servidor Próprio)</span>
                {dbStatus?.connected ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Conectado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    Modo Local / Standalone
                  </span>
                )}
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Persistência centralizada gerenciada com Drizzle ORM e driver oficial PostgreSQL (pg).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDbEditor(!showDbEditor)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{showDbEditor ? 'Ocultar Parâmetros' : 'Alterar / Testar Outro Host'}</span>
            </button>

            {onRefreshDbStatus && (
              <button
                type="button"
                onClick={onRefreshDbStatus}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                title="Testar conexão com o servidor PostgreSQL agora"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Testar Conexão Ativa</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSeeding}
              onClick={async () => {
                if (window.confirm('Deseja reinicializar o PostgreSQL com os dados padrão do sistema (seed)?')) {
                  setIsSeeding(true);
                  setSeedResult(null);
                  const res = await triggerDatabaseSeedApi();
                  setIsSeeding(false);
                  setSeedResult(res.message);
                  if (onRefreshDbStatus) onRefreshDbStatus();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isSeeding ? 'Executando Seed...' : 'Carregar Dados Padrão (Seed)'}</span>
            </button>
          </div>
        </div>

        {seedResult && (
          <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-900 flex items-center justify-between">
            <span>{seedResult}</span>
            <button type="button" onClick={() => setSeedResult(null)} className="text-sky-500 hover:text-sky-700 font-bold">×</button>
          </div>
        )}

        {/* EDITOR INTERATIVO DE CONEXÃO POSTGRESQL */}
        {showDbEditor && (
          <div className="p-5 rounded-xl bg-slate-50 border border-sky-200 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h5 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-sky-600" />
                  <span>Configurar e Testar Parâmetros de Conexão</span>
                </h5>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Informe o IP/Host do seu servidor PostgreSQL (ou string completa) para validar e aplicar diretamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDbEditor(false)}
                className="text-xs text-slate-400 hover:text-slate-600"
              >
                ✕ Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Host / Servidor / IP</label>
                <input
                  type="text"
                  value={dbForm.host}
                  onChange={(e) => setDbForm({ ...dbForm, host: e.target.value })}
                  placeholder="ex: 192.168.1.100 ou servidor.com"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Porta</label>
                <input
                  type="text"
                  value={dbForm.port}
                  onChange={(e) => setDbForm({ ...dbForm, port: e.target.value })}
                  placeholder="5432"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Nome do Banco</label>
                <input
                  type="text"
                  value={dbForm.database}
                  onChange={(e) => setDbForm({ ...dbForm, database: e.target.value })}
                  placeholder="benesaude"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Usuário</label>
                <input
                  type="text"
                  value={dbForm.user}
                  onChange={(e) => setDbForm({ ...dbForm, user: e.target.value })}
                  placeholder="postgres"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Senha</label>
                <input
                  type="password"
                  value={dbForm.password}
                  onChange={(e) => setDbForm({ ...dbForm, password: e.target.value })}
                  placeholder="Senha do PostgreSQL"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div className="flex items-center pt-5">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={dbForm.ssl}
                    onChange={(e) => setDbForm({ ...dbForm, ssl: e.target.checked })}
                    className="w-4 h-4 text-sky-600 rounded border-slate-300"
                  />
                  <span className="text-xs text-slate-700 font-medium">Requer SSL (Cloud/Managed)</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Ou String de Conexão Completa (DATABASE_URL):
              </label>
              <input
                type="text"
                value={dbForm.connectionString}
                onChange={(e) => setDbForm({ ...dbForm, connectionString: e.target.value })}
                placeholder="postgresql://usuario:senha@host:5432/benesaude?sslmode=disable"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-sky-500"
              />
            </div>

            {/* Resultado do Teste Interativo */}
            {dbTestResult && (
              <div className={`p-3 rounded-xl text-xs border ${
                dbTestResult.success
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : 'bg-rose-50 text-rose-900 border-rose-200'
              }`}>
                <div className="flex items-center gap-1.5 font-bold">
                  {dbTestResult.success ? <Check className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
                  <span>{dbTestResult.message}</span>
                </div>
                {dbTestResult.version && (
                  <p className="mt-1 font-mono text-[10px] text-emerald-700">Versão: {dbTestResult.version}</p>
                )}
                {dbTestResult.error && (
                  <p className="mt-1 font-mono text-[10px] text-rose-700">Detalhe: {dbTestResult.error}</p>
                )}
                {dbTestResult.hint && (
                  <p className="mt-1 text-[10.5px] text-amber-800 bg-amber-50/80 p-2 rounded border border-amber-200 mt-2">
                    💡 <strong>Atenção:</strong> {dbTestResult.hint}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200">
              <button
                type="button"
                disabled={isTestingDb}
                onClick={async () => {
                  setIsTestingDb(true);
                  setDbTestResult(null);
                  const result = await testDatabaseConnectionApi({
                    host: dbForm.host,
                    port: dbForm.port,
                    user: dbForm.user,
                    password: dbForm.password,
                    database: dbForm.database,
                    ssl: dbForm.ssl,
                    connectionString: dbForm.connectionString,
                  });
                  setIsTestingDb(false);
                  setDbTestResult(result);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isTestingDb ? 'animate-spin' : ''}`} />
                <span>{isTestingDb ? 'Testando Conexão...' : 'Testar Conexão com Estes Dados'}</span>
              </button>

              <button
                type="button"
                disabled={isSavingDb}
                onClick={async () => {
                  setIsSavingDb(true);
                  const result = await saveDatabaseConfigApi({
                    host: dbForm.host,
                    port: dbForm.port,
                    user: dbForm.user,
                    password: dbForm.password,
                    database: dbForm.database,
                    ssl: dbForm.ssl,
                    connectionString: dbForm.connectionString,
                  });
                  setIsSavingDb(false);
                  if (result.success) {
                    alert('✓ Banco de dados configurado e conectado com sucesso!');
                    setShowDbEditor(false);
                    if (onRefreshDbStatus) onRefreshDbStatus();
                  } else {
                    alert(`Falha ao conectar: ${result.error || result.message}`);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingDb ? 'Salvando...' : 'Salvar & Ativar Conexão'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Informações da Conexão Ativa */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="font-bold text-slate-800 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Server className="w-4 h-4 text-slate-500" />
                <span>Configuração Ativa Carregada</span>
              </span>
              <span className="font-mono text-[10px] text-slate-400">.env</span>
            </div>

            {/* Parâmetros em uso */}
            <div className="space-y-1 text-[11px] bg-white p-2.5 rounded-lg border border-slate-200 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-500">Host:</span>
                <strong className="text-slate-900">{dbStatus?.config?.host || 'localhost'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Porta:</span>
                <strong className="text-slate-900">{dbStatus?.config?.port || '5432'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Usuário:</span>
                <strong className="text-slate-900">{dbStatus?.config?.user || 'postgres'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Banco:</span>
                <strong className="text-slate-900">{dbStatus?.config?.database || 'benesaude'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Senha:</span>
                <span className="text-slate-700">{dbStatus?.config?.hasPassword ? '•••••••• (configurada)' : 'Não informada'}</span>
              </div>
            </div>

            {dbStatus?.connected ? (
              <div className="space-y-1 text-slate-600 pt-1 border-t border-slate-200">
                <div className="flex justify-between">
                  <span className="text-slate-500">Versão:</span>
                  <strong className="text-slate-900 truncate max-w-[200px]" title={dbStatus.version}>
                    {dbStatus.version?.split('on')[0] || 'PostgreSQL'}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Data no Servidor:</span>
                  <span className="text-slate-800 font-mono text-[11px]">{dbStatus.serverTime || 'Ativo'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Clientes no Banco:</span>
                  <strong className="text-sky-700">{dbStatus.stats?.clients ?? 0} registros</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Faturas no Banco:</span>
                  <strong className="text-sky-700">{dbStatus.stats?.invoices ?? 0} registros</strong>
                </div>
              </div>
            ) : (
              <div className="text-slate-500 text-[11px] space-y-1 pt-1 border-t border-slate-200">
                <p>
                  Status: <strong>Modo Local com redundância</strong>.
                </p>
                {dbStatus?.error && (
                  <p className="text-rose-600 bg-rose-50 p-2 rounded border border-rose-200 font-mono text-[10px]">
                    Erro: {dbStatus.error}
                  </p>
                )}
                {dbStatus?.hint && (
                  <div className="text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-[10.5px] leading-relaxed space-y-1">
                    <strong className="block font-semibold flex items-center gap-1 text-amber-900">
                      ℹ️ Diagnóstico do Host:
                    </strong>
                    <p>{dbStatus.hint}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Guia de Configuração do .env */}
          <div className="p-4 rounded-xl bg-slate-900 text-slate-200 space-y-2 font-mono text-[11px]">
            <div className="font-sans font-bold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Instruções de Conexão</span>
            </div>
            <p className="text-slate-400 text-[10px] font-sans">
              Para testar um servidor PostgreSQL próprio ou na nuvem:
            </p>
            <div className="p-2.5 rounded bg-black/40 text-emerald-400 border border-slate-700 break-all select-all text-[10.5px]">
              DATABASE_URL=postgresql://usuario:senha@host:5432/benesaude
            </div>
            <ul className="text-[10px] text-slate-400 font-sans space-y-1 pt-1">
              <li>• Ao rodar localmente (<code>npm run dev</code>), o <code>localhost:5432</code> conecta automaticamente na sua máquina.</li>
              <li>• Neste preview na nuvem, você pode clicar no botão <strong>"Alterar / Testar Outro Host"</strong> acima para testar qualquer IP ou conexão diretamente.</li>
              <li>• O backend executa migração automática (DDL) e carga inicial (Seed) assim que conectar.</li>
            </ul>
          </div>
        </div>
      </div>
    </form>
  );
};

import React, { useState, useEffect } from 'react';
import { CompanySettings, PixKeyType } from '../types';
import { formatCPF, formatPhone, formatWhatsAppBillingMessage } from '../utils/formatters';
import { buildOfficialPixPayload } from '../utils/pixOfficial';
import { deriveAppShortName, generateBrandIconsFromSource } from '../utils/branding';
import { DEFAULT_WHATSAPP_BILLING_TEMPLATE } from '../data/mockData';
import {
  Building2, Image as ImageIcon, Upload, Link as LinkIcon,
  Save, RefreshCw, CheckCircle2, Phone, Mail, MapPin,
  FileText, ShieldCheck, Smartphone, QrCode, Trash2,
  MessageSquare, Sparkles, RotateCcw, AlertTriangle, KeyRound,
  AppWindow, Globe
} from 'lucide-react';

interface CompanySettingsViewProps {
  settings: CompanySettings;
  onSaveSettings: (updated: CompanySettings) => Promise<boolean> | boolean | void;
  onResetDefaults?: () => Promise<boolean> | boolean | void;
}

export const CompanySettingsView: React.FC<CompanySettingsViewProps> = ({
  settings,
  onSaveSettings,
  onResetDefaults,
}) => {
  const [formData, setFormData] = useState<CompanySettings>({
    ...settings,
    appShortName: settings.appShortName || '',
    appIconUrl: settings.appIconUrl || '',
    appIcons: settings.appIcons || null,
    pixKeyType: settings.pixKeyType || 'cnpj',
    whatsappBillingTemplate: settings.whatsappBillingTemplate || DEFAULT_WHATSAPP_BILLING_TEMPLATE,
  });
  const [logoInputType, setLogoInputType] = useState<'upload' | 'url'>('upload');
  const [urlInput, setUrlInput] = useState<string>(settings.logoUrl || '');
  const [appIconInputType, setAppIconInputType] = useState<'upload' | 'url'>('upload');
  const [appIconUrlInput, setAppIconUrlInput] = useState<string>(settings.appIconUrl || '');
  const [isGeneratingIcons, setIsGeneratingIcons] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [inlineMessage, setInlineMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  useEffect(() => {
    setFormData({
      ...settings,
      appShortName: settings.appShortName || '',
      appIconUrl: settings.appIconUrl || '',
      appIcons: settings.appIcons || null,
      pixKeyType: settings.pixKeyType || 'cnpj',
      whatsappBillingTemplate: settings.whatsappBillingTemplate || DEFAULT_WHATSAPP_BILLING_TEMPLATE,
    });
    setUrlInput(settings.logoUrl || '');
    setAppIconUrlInput(settings.appIconUrl || '');
  }, [settings]);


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
      setInlineMessage({
        text: 'Por favor, selecione um arquivo de imagem válido (PNG, JPG, SVG ou WEBP).',
        type: 'error',
      });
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

  // Manipulador de upload do ícone dedicado do aplicativo (Favicon / PWA)
  const handleAppIconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setInlineMessage({
        text: 'Por favor, selecione uma imagem válida para o ícone (PNG, JPG, SVG ou WEBP).',
        type: 'error',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        setFormData((prev) => ({
          ...prev,
          appIconUrl: result,
          appIcons: null,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  // Aplicar URL manual do ícone dedicado do aplicativo
  const handleApplyAppIconUrl = () => {
    if (appIconUrlInput.trim()) {
      setFormData((prev) => ({
        ...prev,
        appIconUrl: appIconUrlInput.trim(),
        appIcons: null,
      }));
    }
  };

  // Remover ícone dedicado (volta a herdar o logotipo da empresa automaticamente)
  const handleRemoveAppIcon = () => {
    setFormData((prev) => ({
      ...prev,
      appIconUrl: '',
      appIcons: null,
    }));
    setAppIconUrlInput('');
  };

  // Remover logo
  const handleRemoveLogo = () => {
    setFormData((prev) => ({
      ...prev,
      logoUrl: '',
      appIcons: prev.appIconUrl ? prev.appIcons : null,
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

  const effectiveAppIconSource = (formData.appIconUrl || '').trim() || (formData.logoUrl || '').trim();
  const autoShortName = deriveAppShortName(formData.systemName);
  const effectiveShortName = deriveAppShortName(formData.systemName, formData.appShortName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsGeneratingIcons(true);
    try {
      const iconSource = (formData.appIconUrl || '').trim() || (formData.logoUrl || '').trim();
      const previousIconSource = (settings.appIconUrl || '').trim() || (settings.logoUrl || '').trim();
      let computedAppIcons = formData.appIcons || null;

      if (!iconSource) {
        computedAppIcons = null;
      } else if (!computedAppIcons || iconSource !== previousIconSource) {
        computedAppIcons = await generateBrandIconsFromSource(iconSource);
        if (!computedAppIcons && /^https?:\/\//i.test(iconSource)) {
          setInlineMessage({
            text: 'Configurações salvas. Observação: o endereço externo da imagem bloqueou a conversão automática para PNG — para melhor compatibilidade na instalação em celulares, prefira fazer upload do arquivo.',
            type: 'info',
          });
        }
      }

      const payload: CompanySettings = {
        ...formData,
        systemName: formData.systemName.trim(),
        appShortName: (formData.appShortName || '').trim(),
        logoUrl: (formData.logoUrl || '').trim(),
        appIconUrl: (formData.appIconUrl || '').trim(),
        appIcons: computedAppIcons,
      };

      const saved = await onSaveSettings(payload);
      if (saved !== false) {
        setFormData(payload);
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 3500);
      }
    } finally {
      setIsGeneratingIcons(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Banner de Mensagens Inline */}
      {inlineMessage && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center justify-between border ${
            inlineMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : inlineMessage.type === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : 'bg-sky-50 text-sky-800 border-sky-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {inlineMessage.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
            {inlineMessage.type === 'error' && <AlertTriangle className="w-4 h-4 text-rose-600" />}
            {inlineMessage.type === 'info' && <ShieldCheck className="w-4 h-4 text-sky-600" />}
            <span>{inlineMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setInlineMessage(null)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Banner Superior com Resumo e Ação de Salvar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200">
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
            disabled={isGeneratingIcons}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 disabled:opacity-60 rounded-xl transition-all cursor-pointer"
          >
            {isGeneratingIcons ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{isGeneratingIcons ? 'Processando ícones...' : 'Salvar Configurações'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* COLUNA 1: LOGOTIPO & ÍCONE DO APLICATIVO */}
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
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

          {/* Card: Ícone do Navegador e Aplicativo Instalado (PWA) */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <AppWindow className="w-4 h-4 text-sky-600" />
                  <span>Ícone do Navegador & App</span>
                </h4>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                  {formData.appIconUrl
                    ? 'Ícone separado'
                    : formData.logoUrl
                    ? 'Usando logotipo'
                    : 'Padrão'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Opcional. Se não enviar um ícone separado, o sistema usa automaticamente o logotipo acima na aba do navegador e no aplicativo instalado.
              </p>
            </div>

            {/* Pré-visualização ao vivo: Aba do Navegador + Ícone Instalado */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div>
                <span className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Prévia na aba do navegador
                </span>
                <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-t-lg rounded-b-sm shadow-2xs max-w-full">
                  <div className="w-4 h-4 rounded-xs overflow-hidden flex items-center justify-center shrink-0 bg-slate-100">
                    {effectiveAppIconSource ? (
                      <img
                        src={effectiveAppIconSource}
                        alt="Favicon"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Globe className="w-3 h-3 text-sky-600" />
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-800 truncate">
                    {formData.systemName || 'Sistema de Gestão'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1 border-t border-slate-200/70">
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-center p-1.5 overflow-hidden">
                    {effectiveAppIconSource ? (
                      <img
                        src={effectiveAppIconSource}
                        alt="Ícone do App"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <ShieldCheck className="w-7 h-7 text-sky-600" />
                    )}
                  </div>
                  <span className="text-[10px] font-semibold text-slate-700 max-w-[72px] truncate text-center">
                    {effectiveShortName}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 leading-relaxed">
                  <p className="font-semibold text-slate-700">Aplicativo instalado (PWA)</p>
                  <p>
                    Variantes quadradas em PNG (180px, 192px e 512px) são geradas automaticamente ao salvar.
                  </p>
                  {formData.appIconUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveAppIcon}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer mt-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remover ícone separado (usar logotipo)</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Alternador de envio do ícone separado */}
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold text-slate-700">
                Enviar ícone quadrado separado (opcional):
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAppIconInputType('upload')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                    appIconInputType === 'upload'
                      ? 'bg-white text-sky-700 shadow-2xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAppIconInputType('url')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                    appIconInputType === 'url'
                      ? 'bg-white text-sky-700 shadow-2xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LinkIcon className="w-3.5 h-3.5" />
                  <span>URL</span>
                </button>
              </div>

              {appIconInputType === 'upload' ? (
                <div className="pt-1">
                  <label className="block w-full cursor-pointer">
                    <span className="sr-only">Escolher ícone do aplicativo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAppIconUpload}
                      className="block w-full text-xs text-slate-500
                        file:mr-3 file:py-1.5 file:px-3
                        file:rounded-lg file:border-0
                        file:text-xs file:font-semibold
                        file:bg-sky-50 file:text-sky-700
                        hover:file:bg-sky-100 cursor-pointer"
                    />
                  </label>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Ideal: imagem quadrada (ex.: 512×512 PNG) com o símbolo da marca.
                  </p>
                </div>
              ) : (
                <div className="pt-1 space-y-2">
                  <input
                    type="url"
                    placeholder="https://exemplo.com/icone-512.png"
                    value={appIconUrlInput}
                    onChange={(e) => setAppIconUrlInput(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                  <button
                    type="button"
                    onClick={handleApplyAppIconUrl}
                    className="w-full py-1.5 text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Aplicar URL do Ícone
                  </button>
                </div>
              )}

              <p className="text-[10px] text-slate-400 leading-snug pt-1">
                Dica: em aplicativos já instalados anteriormente no iPhone/iPad, remova o atalho antigo e adicione novamente à Tela de Início para atualizar o ícone.
              </p>
            </div>
          </div>
        </div>

        {/* COLUNA 2 & 3: DADOS CADASTRAIS DA EMPRESA */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card: Identificação da Empresa e Nome do Sistema */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-sky-600" />
                <span>Identificação Jurídica & Nome do Sistema</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Define o título da aba do navegador, o nome do aplicativo instalado e os dados impressos nos documentos.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nome do Sistema (Aba e App) *
                </label>
                <input
                  type="text"
                  required
                  value={formData.systemName}
                  onChange={(e) => setFormData({ ...formData, systemName: e.target.value })}
                  placeholder="Ex: Clínica Vida Card"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500 font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nome Curto do App <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={formData.appShortName || ''}
                  onChange={(e) => setFormData({ ...formData, appShortName: e.target.value })}
                  placeholder={`Automático: ${autoShortName}`}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-500 text-slate-900"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Exibido abaixo do ícone na tela inicial (recomendado até 12 caracteres).
                </p>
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
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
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
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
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
      <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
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

              <div className="bg-[#e7fedb] text-slate-900 p-3 rounded-lg rounded-tl-none shadow-xs text-xs whitespace-pre-wrap break-words leading-relaxed max-w-[95%]">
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

    </form>
  );
};


import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  RotateCcw,
  Search,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ExternalBenefitStatus, PartnerLookupResponse, PartnerPortalSession } from '../types';

interface PortalBrandingConfig {
  systemName: string;
  shortName: string;
  hasCustomIcon: boolean;
  iconUrl: string;
}

const STATUS_META: Record<
  ExternalBenefitStatus,
  {
    label: string;
    description: string;
    containerClass: string;
    titleClass: string;
    iconClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  active: {
    label: 'Ativo',
    description: 'Plano regular e adimplente. Benefício liberado conforme condições do convênio.',
    containerClass: 'bg-emerald-50 border-emerald-200',
    titleClass: 'text-emerald-800',
    iconClass: 'text-emerald-600',
    Icon: CheckCircle2,
  },
  blocked: {
    label: 'Bloqueado',
    description: 'Consta pendência financeira em aberto. Oriente o beneficiário a regularizar junto à administração.',
    containerClass: 'bg-amber-50 border-amber-200',
    titleClass: 'text-amber-900',
    iconClass: 'text-amber-600',
    Icon: ShieldAlert,
  },
  suspended_cancelled: {
    label: 'Suspenso / Cancelado',
    description: 'Plano sem cobertura ativa no momento (cancelado, suspenso ou sem plano de benefícios).',
    containerClass: 'bg-red-50 border-red-200',
    titleClass: 'text-red-800',
    iconClass: 'text-red-600',
    Icon: XCircle,
  },
};

export const PartnerLookupPortal: React.FC = () => {
  const [branding, setBranding] = useState<PortalBrandingConfig>({
    systemName: 'Portal do Parceiro',
    shortName: 'Portal Parceiro',
    hasCustomIcon: false,
    iconUrl: '/icon.svg',
  });

  // Token mantido estritamente em memória de estado React (nunca em localStorage/sessionStorage)
  const [session, setSession] = useState<PartnerPortalSession | null>(null);

  // Estado da tela de login
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Estado da tela de consulta exata
  const [searchTerm, setSearchTerm] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<PartnerLookupResponse | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const loadBranding = async () => {
      try {
        const res = await fetch('/api/partner-portal/config', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        const systemName =
          typeof data?.systemName === 'string' && data.systemName.trim()
            ? data.systemName.trim()
            : 'Portal do Parceiro';
        setBranding({
          systemName,
          shortName: typeof data?.shortName === 'string' ? data.shortName : 'Portal Parceiro',
          hasCustomIcon: Boolean(data?.hasCustomIcon),
          iconUrl: typeof data?.iconUrl === 'string' && data.iconUrl ? data.iconUrl : '/icon.svg',
        });
        document.title = `Portal do Parceiro · ${systemName}`;
      } catch {
        // Mantém fallback seguro em caso de falha transitória
      }
    };
    loadBranding();
    return () => {
      active = false;
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password) {
      setLoginError('Informe seu login de parceiro e sua senha.');
      return;
    }

    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/partner-portal/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUsername, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data?.error || 'Não foi possível validar o acesso.');
        return;
      }
      if (!data?.token || !data?.partner) {
        setLoginError('Resposta inválida do servidor de autenticação.');
        return;
      }
      setSession({
        token: String(data.token),
        partner: {
          id: String(data.partner.id),
          name: String(data.partner.name),
          username: String(data.partner.username),
        },
      });
      setPassword('');
      setLookupError(null);
      setLookupResult(null);
      setSearchTerm('');
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 60);
    } catch {
      setLoginError('Erro de conexão com o servidor. Verifique sua internet e tente novamente.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = (reason?: string) => {
    setSession(null);
    setSearchTerm('');
    setLookupResult(null);
    setLookupError(null);
    setLoginError(reason || null);
  };

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.token) {
      handleLogout('Sua sessão expirou. Faça login novamente.');
      return;
    }

    const trimmed = searchTerm.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      setLookupError('Informe o nome completo, o CPF completo (11 dígitos) ou o número completo da carteirinha.');
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    try {
      const res = await fetch('/api/partner-portal/lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ term: trimmed }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        handleLogout(data?.error || 'Sua sessão foi encerrada ou revogada. Faça login novamente.');
        return;
      }

      if (!res.ok) {
        setLookupResult(null);
        setLookupError(data?.error || 'Não foi possível concluir a consulta.');
        return;
      }

      setLookupResult(data as PartnerLookupResponse);
    } catch {
      setLookupResult(null);
      setLookupError('Erro de conexão ao consultar o beneficiário. Tente novamente.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleResetLookup = () => {
    setSearchTerm('');
    setLookupResult(null);
    setLookupError(null);
    searchInputRef.current?.focus();
  };

  // Tela 1: Login individual do parceiro
  if (!session) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between px-4 py-8 sm:py-12">
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-[440px] bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-6 pt-7 pb-6 border-b border-slate-200">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={branding.iconUrl}
                    alt={branding.systemName}
                    className="w-8 h-8 object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-slate-900 tracking-tight truncate">
                    {branding.systemName}
                  </h1>
                  <p className="text-sm text-slate-600">
                    Portal de Consulta para Parceiros
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleLoginSubmit} className="p-6 space-y-4" noValidate>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Acesso do Parceiro Credenciado
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Entre com suas credenciais individuais para verificar a situação do benefício.
                </p>
              </div>

              {loginError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 flex items-start gap-2.5"
                >
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <label htmlFor="partner-login-username" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Login do Parceiro
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="partner-login-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="ex.: clinica.saude"
                    disabled={loginLoading}
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="partner-login-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="partner-login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Digite sua senha"
                    disabled={loginLoading}
                    className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-md text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full min-h-[46px] mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {loginLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Validando acesso...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    Entrar no Portal
                  </>
                )}
              </button>
            </form>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 leading-relaxed">
              Acesso exclusivo para estabelecimentos credenciados. Em caso de dúvida sobre seu login ou senha, contate a administração do convênio.
            </div>
          </div>
        </div>

        <footer className="mt-8 text-center text-xs text-slate-500">
          {branding.systemName} · Consulta restrita à situação cadastral do plano
        </footer>
      </div>
    );
  }

  // Tela 2: Consulta exata de beneficiário
  const activeStatusMeta =
    lookupResult?.found && lookupResult.status ? STATUS_META[lookupResult.status] : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Cabeçalho enxuto de 1 linha (3 zonas: marca, parceiro autenticado, sair) */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={branding.iconUrl}
                alt={branding.systemName}
                className="w-7 h-7 object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate leading-tight">
                {branding.systemName}
              </p>
              <p className="text-xs text-slate-500 truncate leading-tight">
                Consulta de Benefício
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right hidden sm:block max-w-[200px]">
              <p className="text-xs font-semibold text-slate-800 truncate">
                {session.partner.name}
              </p>
              <p className="text-[11px] text-slate-500 font-mono truncate">
                {session.partner.username}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleLogout()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* Corpo principal em coluna única centrada */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <div className="sm:hidden mb-4 flex items-center justify-between text-xs text-slate-600 px-1">
          <span className="font-semibold text-slate-800 truncate">{session.partner.name}</span>
          <span className="font-mono text-slate-500">{session.partner.username}</span>
        </div>

        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="p-6 sm:p-7">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Verificar Situação do Beneficiário
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Informe o <strong className="font-semibold text-slate-800">nome completo</strong>, o{' '}
              <strong className="font-semibold text-slate-800">CPF completo (11 dígitos)</strong> ou o{' '}
              <strong className="font-semibold text-slate-800">número completo da carteirinha</strong> e clique em consultar.
            </p>

            <form onSubmit={handleLookupSubmit} className="mt-5 space-y-3" noValidate>
              <div>
                <label htmlFor="beneficiary-lookup-term" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Nome completo, CPF ou Carteirinha
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    id="beneficiary-lookup-term"
                    type="text"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      if (lookupError) setLookupError(null);
                    }}
                    placeholder="Ex.: Maria Oliveira Santos, 000.000.000-00 ou 5040 0000 0000 0000"
                    disabled={lookupLoading}
                    autoComplete="off"
                    className="w-full min-h-[48px] pl-10 pr-10 py-3 text-sm sm:text-base bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                  />
                  {searchTerm && !lookupLoading && (
                    <button
                      type="button"
                      onClick={handleResetLookup}
                      aria-label="Limpar campo de busca"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {lookupError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 flex items-start gap-2.5"
                >
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{lookupError}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {lookupLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Consultando...
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      Consultar Beneficiário
                    </>
                  )}
                </button>

                {(lookupResult || searchTerm) && (
                  <button
                    type="button"
                    onClick={handleResetLookup}
                    disabled={lookupLoading}
                    className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Nova Consulta
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Resultado da consulta (mesmo card, separado por divisória 1px) */}
          {lookupResult && (
            <div className="border-t border-slate-200 p-6 sm:p-7 bg-slate-50/40" aria-live="polite">
              {lookupResult.found && activeStatusMeta ? (
                <div className="space-y-5">
                  <div className={`rounded-lg border px-4 py-4 flex items-start gap-3.5 ${activeStatusMeta.containerClass}`}>
                    <activeStatusMeta.Icon className={`w-6 h-6 shrink-0 mt-0.5 ${activeStatusMeta.iconClass}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Situação do Plano
                      </p>
                      <h2 className={`text-xl font-bold tracking-tight mt-0.5 ${activeStatusMeta.titleClass}`}>
                        {activeStatusMeta.label}
                      </h2>
                      <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                        {activeStatusMeta.description}
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium text-slate-500">Beneficiário</dt>
                      <dd className="text-base font-semibold text-slate-900 mt-0.5 break-words">
                        {lookupResult.beneficiaryName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Vínculo</dt>
                      <dd className="text-sm font-semibold text-slate-800 mt-1">
                        {lookupResult.beneficiaryType}
                      </dd>
                    </div>
                  </dl>

                  <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
                    <span>Verificado em</span>
                    <span className="font-mono tabular-nums text-slate-700 font-medium">
                      {lookupResult.checkedAt}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-lg border border-slate-200 bg-white px-4 py-4 flex items-start gap-3.5">
                    <SearchX className="w-6 h-6 shrink-0 mt-0.5 text-slate-500" />
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Beneficiário não encontrado
                      </h2>
                      <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                        Nenhum registro corresponde exatamente ao dado informado. Confira a grafia do nome completo, os 11 dígitos do CPF ou o número integral da carteirinha.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                    <span>Verificado em</span>
                    <span className="font-mono tabular-nums text-slate-700 font-medium">
                      {lookupResult.checkedAt}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <p className="mt-6 text-center text-xs text-slate-500 leading-relaxed">
          Esta consulta retorna apenas o nome, o vínculo e a situação atual do benefício, em conformidade com a LGPD.
        </p>
      </main>
    </div>
  );
};

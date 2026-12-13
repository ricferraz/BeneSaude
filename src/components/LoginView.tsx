import React, { useState, useEffect } from 'react';
import { User, CompanySettings } from '../types';
import {
  ShieldCheck, Lock, User as UserIcon, AlertCircle, ArrowRight,
  Eye, EyeOff, Loader2, Clock, ShieldAlert, UserPlus, Building2, Mail
} from 'lucide-react';
import {
  loginApi,
  fetchInitialSetupStatus,
  setupInitialAdminApi,
} from '../services/api';
import { hasAnyUserPermission } from '../utils/formatters';

interface LoginViewProps {
  onLoginSuccess: (user: User, rememberMe: boolean) => void;
  settings?: CompanySettings;
  isSwitchUser?: boolean;
  onCancelSwitch?: () => void;
  onDbUnavailable?: (reason: string) => void;
  sessionNotice?: string | null;
  onDismissSessionNotice?: () => void;
}

const isProdBuild = Boolean(import.meta.env?.PROD);

export const LoginView: React.FC<LoginViewProps> = ({
  onLoginSuccess,
  settings,
  isSwitchUser = false,
  onCancelSwitch,
  onDbUnavailable,
  sessionNotice,
  onDismissSessionNotice,
}) => {
  // Estados de verificação de primeiro acesso (banco limpo em produção)
  const [checkingSetup, setCheckingSetup] = useState(!isSwitchUser);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);

  // Campos de login padrão
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Campos de configuração inicial do administrador
  const [setupSystemName, setSetupSystemName] = useState('');
  const [setupFullName, setSetupFullName] = useState('');
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const [error, setError] = useState('');
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);

  // Verifica se o banco está vazio (0 usuários) para exibir a tela de primeiro acesso
  useEffect(() => {
    if (isSwitchUser) {
      setCheckingSetup(false);
      setNeedsInitialSetup(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const status = await fetchInitialSetupStatus();
        if (!cancelled) {
          if (!status.dbConnected) {
            onDbUnavailable?.('Banco de dados PostgreSQL indisponível no momento.');
            return;
          }
          setNeedsInitialSetup(Boolean(status.needsSetup && status.dbConnected));
        }
      } catch {
        if (!cancelled) {
          onDbUnavailable?.('Não foi possível conectar ao servidor PostgreSQL.');
        }
      } finally {
        if (!cancelled) {
          setCheckingSetup(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isSwitchUser, onDbUnavailable]);

  // Contador regressivo em tempo real quando bloqueado
  useEffect(() => {
    if (lockoutSeconds <= 0) return;

    const timer = setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setError('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const formatCountdown = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isLockedOut = lockoutSeconds > 0;

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = setupFullName.trim();
    const cleanUser = setupUsername.trim().toLowerCase();
    const cleanEmail = setupEmail.trim().toLowerCase();
    const cleanSysName = setupSystemName.trim();

    if (cleanName.length < 2) {
      setError('Informe o nome completo do administrador.');
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUser)) {
      setError('O login deve ter entre 3 e 40 caracteres (letras, números, ponto, traço ou sublinhado).');
      return;
    }
    if (setupPassword.length < 6) {
      setError('A senha inicial deve ter no mínimo 6 caracteres.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setError('A confirmação de senha não confere.');
      return;
    }

    setIsLoading(true);
    setError('');
    try {
      const res = await setupInitialAdminApi({
        name: cleanName,
        username: cleanUser,
        password: setupPassword,
        email: cleanEmail || undefined,
        systemName: cleanSysName || undefined,
        companyName: cleanSysName || undefined,
      });

      if (res.success && res.user) {
        setNeedsInitialSetup(false);
        onLoginSuccess({ ...res.user, token: res.token }, true);
        return;
      }

      if (res.alreadyInitialized) {
        setNeedsInitialSetup(false);
        setUsername(cleanUser);
        setError(res.message || 'O sistema já possui um administrador. Faça login com suas credenciais.');
        return;
      }

      setError(res.message || 'Não foi possível concluir a configuração inicial.');
    } catch {
      setError('Falha de comunicação com o servidor ao criar o administrador inicial.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedOut) return;

    const cleanUsername = username.trim();
    if (!cleanUsername || !password.trim()) {
      setError('Preencha seu usuário e senha de acesso.');
      setRemainingAttempts(null);
      return;
    }

    setIsLoading(true);
    setError('');
    setRemainingAttempts(null);
    onDismissSessionNotice?.();

    try {
      const res = await loginApi(cleanUsername, password, rememberMe);

      if (res.success && res.user) {
        if (res.user.active === false) {
          setError('Usuário inativo. Contate o administrador do sistema.');
          return;
        }
        if (!hasAnyUserPermission(res.user)) {
          setError('Seu usuário não possui nenhuma permissão de acesso configurada. Contate o administrador do sistema.');
          return;
        }
        onLoginSuccess({ ...res.user, token: res.token }, rememberMe);
      } else if (res.dbUnavailable) {
        const msg = res.message || 'Banco de dados PostgreSQL indisponível no momento.';
        onDbUnavailable?.(msg);
        setError(msg);
      } else {
        if (res.lockedOut && res.lockoutSeconds) {
          setLockoutSeconds(res.lockoutSeconds);
          setError(res.message || 'Acesso bloqueado por tentativas excessivas.');
          setRemainingAttempts(0);
        } else {
          setError(res.message || 'Usuário ou senha incorretos.');
          if (res.remainingAttempts !== undefined) {
            setRemainingAttempts(res.remainingAttempts);
          }
        }
      }
    } catch {
      const msg = 'Sem conexão com o servidor de autenticação e banco de dados.';
      onDbUnavailable?.(msg);
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const effectiveSystemName =
    settings?.systemName || (isProdBuild ? 'Sistema de Gestão' : 'BeneSaúde Card');
  const effectiveCompanyName =
    settings?.companyName || (isProdBuild ? '' : 'BeneSaúde Benefícios & Saúde');
  const effectiveLogoUrl = settings?.logoUrl;

  return (
    <div className={isSwitchUser ? "w-full max-w-md animate-in fade-in zoom-in-95 duration-200" : "min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-6 bg-slate-100"}>
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/90 shadow-xl shadow-slate-200/50 p-6 sm:p-8 space-y-6">
        {/* Identidade Visual / Cabeçalho do Card */}
        <div className="text-center space-y-2">
          {effectiveLogoUrl && !needsInitialSetup ? (
            <div className="flex items-center justify-center mb-2">
              <img
                src={effectiveLogoUrl}
                alt={effectiveSystemName}
                className="max-h-16 max-w-[220px] w-auto object-contain"
              />
            </div>
          ) : (
            <div className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl text-white shadow-md mb-1 ${needsInitialSetup ? 'bg-emerald-600 shadow-emerald-600/20' : 'bg-sky-600 shadow-sky-600/20'}`}>
              {needsInitialSetup ? <UserPlus className="w-7 h-7" /> : <ShieldCheck className="w-7 h-7" />}
            </div>
          )}

          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {isSwitchUser
                ? 'Alternar Operador'
                : needsInitialSetup
                ? 'Configuração Inicial do Sistema'
                : effectiveSystemName}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSwitchUser
                ? 'Informe as credenciais do novo operador para iniciar a sessão'
                : needsInitialSetup
                ? 'Crie o administrador principal para começar a configurar sua operação'
                : 'Portal Integrado de Atendimento & Gestão de Benefícios'}
            </p>
          </div>
        </div>

        {checkingSetup ? (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-sky-600" />
            <span>Verificando ambiente do sistema...</span>
          </div>
        ) : needsInitialSetup ? (
          <>
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 leading-relaxed">
              O banco de dados está conectado e limpo (sem dados fictícios). Cadastre abaixo o primeiro administrador com acesso completo para configurar sua empresa, planos e equipe.
            </div>

            {error && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-700 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span className="font-semibold block">{error}</span>
              </div>
            )}

            <form onSubmit={handleInitialSetupSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome da Empresa / Sistema (opcional)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    disabled={isLoading}
                    value={setupSystemName}
                    onChange={(e) => setSetupSystemName(e.target.value)}
                    placeholder="Ex: Clínica Saúde Total"
                    className="w-full pl-9 pr-3.5 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                  />
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome Completo do Administrador *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    disabled={isLoading}
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    placeholder="Ex: Maria Silva"
                    autoComplete="name"
                    className="w-full pl-9 pr-3.5 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                  />
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Usuário / Login *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isLoading}
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    placeholder="admin"
                    autoComplete="username"
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    E-mail (opcional)
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      disabled={isLoading}
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      placeholder="contato@empresa.com"
                      autoComplete="email"
                      className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                    />
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Senha de Acesso (mín. 6 caracteres) *
                </label>
                <div className="relative">
                  <input
                    type={showSetupPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    disabled={isLoading}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Crie uma senha forte"
                    autoComplete="new-password"
                    className="w-full pl-9 pr-10 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={isLoading}
                    onClick={() => setShowSetupPassword(!showSetupPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                  >
                    {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirmar Senha *
                </label>
                <div className="relative">
                  <input
                    type={showSetupPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    disabled={isLoading}
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Repita a senha"
                    autoComplete="new-password"
                    className="w-full pl-9 pr-3.5 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl shadow-xs transition-all cursor-pointer mt-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Criando administrador inicial...</span>
                  </>
                ) : (
                  <>
                    <span>Criar Administrador e Acessar</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </>
        ) : (
          <>
            {/* Aviso Persistente de Encerramento/Bloqueio de Sessão */}
            {sessionNotice && !isSwitchUser && (
              <div
                role="alert"
                className="p-4 bg-rose-50 border border-rose-300 rounded-xl space-y-1.5 text-rose-900 animate-in fade-in"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-xs text-rose-800">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Conta Bloqueada — Sessão Encerrada</span>
                  </div>
                  {onDismissSessionNotice && (
                    <button
                      type="button"
                      onClick={onDismissSessionNotice}
                      className="text-[11px] font-semibold text-rose-500 hover:text-rose-800 cursor-pointer"
                    >
                      Dispensar
                    </button>
                  )}
                </div>
                <p className="text-xs text-rose-800 leading-relaxed">{sessionNotice}</p>
              </div>
            )}

            {/* Mensagem de Erro / Alerta de Bloqueio por Força Bruta */}
            {isLockedOut ? (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-2 text-rose-900 animate-in fade-in">
                <div className="flex items-center gap-2 font-bold text-xs text-rose-800">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Acesso Bloqueado Temporariamente</span>
                </div>
                <p className="text-xs text-rose-700 leading-relaxed">
                  Foram registradas 5 tentativas incorretas consecutivas. Por motivos de segurança, o acesso para este usuário foi bloqueado.
                </p>
                <div className="pt-2 border-t border-rose-200/70 flex items-center justify-between text-xs">
                  <span className="text-slate-600 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-rose-600" />
                    Tempo restante para desbloqueio:
                  </span>
                  <span className="font-mono font-bold text-rose-700 text-sm">
                    {formatCountdown(lockoutSeconds)}
                  </span>
                </div>
              </div>
            ) : error ? (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-700 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-semibold block">{error}</span>
                  {remainingAttempts !== null && remainingAttempts > 0 && (
                    <span className="text-slate-600 text-[11px] block">
                      Atenção: Seu usuário será bloqueado temporariamente em caso de 5 falhas consecutivas.
                    </span>
                  )}
                </div>
              </div>
            ) : null}

            {/* Formulário de Acesso */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Usuário / Login *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    disabled={isLoading || isLockedOut}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ex: admin ou seu login"
                    autoComplete="username"
                    className="w-full pl-9 pr-3.5 py-2.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100 disabled:cursor-not-allowed transition-all"
                  />
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Senha de Acesso *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    disabled={isLoading || isLockedOut}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha"
                    autoComplete="current-password"
                    className="w-full pl-9 pr-10 py-2.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100 disabled:cursor-not-allowed transition-all"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={isLoading || isLockedOut}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                    title={showPassword ? 'Ocultar senha' : 'Exibir senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Opção Lembrar-me */}
              <div className="pt-1 flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 cursor-pointer select-none text-slate-600">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={isLoading || isLockedOut}
                    className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
                  />
                  <span>Lembrar-me neste computador</span>
                </label>
              </div>

              {/* Botão de Ação Primária */}
              <button
                type="submit"
                disabled={isLoading || isLockedOut}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl shadow-xs transition-all cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Autenticando com segurança...</span>
                  </>
                ) : isLockedOut ? (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>Aguarde {formatCountdown(lockoutSeconds)}</span>
                  </>
                ) : (
                  <>
                    <span>Entrar no Sistema</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {/* Opção Cancelar para troca de operador */}
              {isSwitchUser && onCancelSwitch && (
                <button
                  type="button"
                  onClick={onCancelSwitch}
                  disabled={isLoading}
                  className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors py-1 cursor-pointer"
                >
                  Cancelar e voltar à sessão atual
                </button>
              )}
            </form>
          </>
        )}

        {/* Rodapé Seguro */}
        <div className="pt-4 border-t border-slate-100 text-center space-y-1 text-[11px] text-slate-400">
          <div className="flex items-center justify-center gap-1.5 text-slate-500">
            <Lock className="w-3 h-3 text-emerald-600" />
          </div>
          {effectiveCompanyName && <p>{effectiveCompanyName}</p>}
        </div>
      </div>
    </div>
  );
};

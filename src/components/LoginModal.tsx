import React, { useState } from 'react';
import { User } from '../types';
import { INITIAL_USERS } from '../data/mockData';
import { ShieldCheck, Lock, UserCheck, AlertCircle, ArrowRight, KeyRound } from 'lucide-react';
import { loginApi } from '../services/api';

interface LoginModalProps {
  onLoginSuccess: (user: User) => void;
  systemName?: string;
  logoUrl?: string;
  isSwitchUser?: boolean;
  onCancelSwitch?: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  onLoginSuccess,
  systemName = 'BeneSaúde Card',
  logoUrl,
  isSwitchUser = false,
  onCancelSwitch,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('Informe o login e a senha de acesso.');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const res = await loginApi(username, password);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        // Fallback local se backend não estiver respondendo
        const localMatch = INITIAL_USERS.find(
          (u) => u.username.toLowerCase() === username.trim().toLowerCase() && u.password === password
        );
        if (localMatch) {
          onLoginSuccess(localMatch);
        } else {
          setError(res.message || 'Usuário ou senha incorretos.');
        }
      }
    } catch {
      const localMatch = INITIAL_USERS.find(
        (u) => u.username.toLowerCase() === username.trim().toLowerCase() && u.password === password
      );
      if (localMatch) {
        onLoginSuccess(localMatch);
      } else {
        setError('Usuário ou senha incorretos.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickLogin = (demoUser: typeof INITIAL_USERS[0]) => {
    setUsername(demoUser.username);
    setPassword(demoUser.password || '');
    setError('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-md w-full p-8 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
        {/* Cabeçalho */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-sky-600 text-white shadow-lg shadow-sky-600/30 mb-3">
            {logoUrl ? (
              <img src={logoUrl} alt={systemName} className="h-10 w-10 object-contain rounded-xl" />
            ) : (
              <ShieldCheck className="w-8 h-8" />
            )}
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            {isSwitchUser ? 'Alternar Operador' : 'Acesso ao Sistema'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {systemName} • Controle de Acesso e Permissões (RBAC)
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2.5 text-xs text-rose-700 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Usuário / Matrícula
            </label>
            <div className="relative">
              <input
                type="text"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ex: admin, supervisor, atendente"
                className="w-full pl-9 pr-3 py-2.5 text-xs text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Senha Pessoal
            </label>
            <div className="relative">
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3 py-2.5 text-xs text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 px-4 bg-sky-600 hover:bg-sky-700 active:scale-98 text-white text-xs font-bold rounded-xl shadow-md shadow-sky-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{isLoading ? 'Autenticando...' : isSwitchUser ? 'Confirmar Troca de Operador' : 'Entrar no Sistema'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {isSwitchUser && onCancelSwitch && (
            <button
              type="button"
              onClick={onCancelSwitch}
              className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
            >
              Cancelar e continuar com a sessão atual
            </button>
          )}
        </form>

        {/* Atalhos Rápidos para Demonstração de Perfis */}
        <div className="mt-6 pt-5 border-t border-slate-100">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2.5 text-center">
            Perfis Pré-configurados (Clique para preencher)
          </p>
          <div className="grid grid-cols-3 gap-2">
            {INITIAL_USERS.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => handleQuickLogin(u)}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                  username === u.username
                    ? 'border-sky-500 bg-sky-50 text-sky-900'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="text-[11px] font-bold truncate">{u.name.split(' ')[0]}</div>
                <div className="text-[10px] text-slate-500 capitalize">{u.role}</div>
                <div className="text-[9px] font-mono text-slate-400 mt-0.5">({u.username})</div>
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-center gap-1 text-[11px] text-slate-400">
            <KeyRound className="w-3.5 h-3.5" />
            <span>Senhas padrão: admin123 • super123 • atend123</span>
          </div>
        </div>
      </div>
    </div>
  );
};

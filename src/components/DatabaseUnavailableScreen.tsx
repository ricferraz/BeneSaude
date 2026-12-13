import React from 'react';
import { Database, WifiOff, RefreshCw, AlertCircle } from 'lucide-react';

interface DatabaseUnavailableScreenProps {
  isOffline?: boolean;
  reason?: string | null;
  isRetrying?: boolean;
  onRetry: () => void;
  systemName?: string;
}

export const DatabaseUnavailableScreen: React.FC<DatabaseUnavailableScreenProps> = ({
  isOffline = false,
  reason,
  isRetrying = false,
  onRetry,
  systemName,
}) => {
  const title = isOffline
    ? 'Sem conexão com a internet'
    : 'Banco de dados indisponível';

  const description = isOffline
    ? 'O sistema opera exclusivamente online conectado ao servidor PostgreSQL. Restabeleça sua conexão com a rede para continuar utilizando a plataforma.'
    : 'O sistema opera exclusivamente online conectado ao servidor PostgreSQL. Não foi possível estabelecer comunicação com o banco de dados no momento.';

  return (
    <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6 text-slate-900">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
            {isOffline ? (
              <WifiOff className="w-6 h-6" />
            ) : (
              <Database className="w-6 h-6" />
            )}
          </div>

          <div className="space-y-1.5">
            {systemName && (
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {systemName}
              </p>
            )}
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">
              {title}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        {reason && !isOffline && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-left">
            <AlertCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              {reason}
            </p>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={isRetrying}
            onClick={onRetry}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>{isRetrying ? 'Verificando conexão...' : 'Tentar Novamente'}</span>
          </button>

          <p className="text-[11px] text-center text-slate-400">
            Nenhum dado é armazenado ou editado offline neste navegador.
          </p>
        </div>
      </div>
    </div>
  );
};

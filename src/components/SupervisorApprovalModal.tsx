import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { User } from '../types';
import {
  ShieldAlert,
  KeyRound,
  AlertTriangle,
  X,
  CheckCircle2,
  Lock,
  UserCheck,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  fetchOverdueApproversApi,
  verifySupervisorApi,
  OverdueApprover,
} from '../services/api';
import { getCurrentDateTimeBR } from '../utils/formatters';

interface SupervisorApprovalModalProps {
  currentUser: User;
  users?: User[];
  clientName: string;
  overdueCount: number;
  totalDebt: number;
  onClose: () => void;
  onApproved: (approvalData: {
    authorizedByUserId: string;
    authorizedByUserName: string;
    authorizedAt: string;
    overrideJustification: string;
  }) => void;
  onOperatorLockedOut?: (reason: string) => void;
}

const formatApproverRoleLabel = (role: string): string => {
  if (role === 'developer') return 'Programador';
  if (role === 'admin') return 'Administrador';
  if (role === 'supervisor') return 'Supervisor';
  return 'Aprovador Autorizado';
};

export const SupervisorApprovalModal: React.FC<SupervisorApprovalModalProps> = ({
  currentUser,
  clientName,
  overdueCount,
  totalDebt,
  onClose,
  onApproved,
  onOperatorLockedOut,
}) => {
  const [approvers, setApprovers] = useState<OverdueApprover[]>([]);
  const [isLoadingApprovers, setIsLoadingApprovers] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedSupervisorId, setSelectedSupervisorId] = useState<string>('');
  const [password, setPassword] = useState('');
  const [justification, setJustification] = useState('');
  const [error, setError] = useState('');
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [maxAttempts, setMaxAttempts] = useState<number>(3);
  const [isLoading, setIsLoading] = useState(false);

  const loadApprovers = useCallback(async () => {
    setIsLoadingApprovers(true);
    setLoadError(null);
    setError('');
    try {
      const res = await fetchOverdueApproversApi();
      if (!res.success) {
        setApprovers([]);
        setSelectedSupervisorId('');
        setLoadError(
          res.error || 'Não foi possível carregar a lista de aprovadores autorizados.'
        );
        return;
      }

      const list = res.approvers || [];
      setApprovers(list);
      if (typeof res.maxAttempts === 'number') {
        setMaxAttempts(res.maxAttempts);
      }
      if (typeof res.remainingAttempts === 'number') {
        setRemainingAttempts(res.remainingAttempts);
      }
      setSelectedSupervisorId((prev) => {
        if (prev && list.some((a) => a.id === prev)) return prev;
        const selfEligible = list.find((a) => a.id === currentUser.id);
        return selfEligible?.id || list[0]?.id || '';
      });
    } catch {
      setApprovers([]);
      setSelectedSupervisorId('');
      setLoadError('Falha de comunicação ao consultar aprovadores autorizados.');
    } finally {
      setIsLoadingApprovers(false);
    }
  }, [currentUser.id]);

  useEffect(() => {
    loadApprovers();
  }, [loadApprovers]);

  const selectedSupervisor = useMemo(() => {
    if (approvers.length === 0) return null;
    return approvers.find((u) => u.id === selectedSupervisorId) || approvers[0] || null;
  }, [approvers, selectedSupervisorId]);

  const hasApprovers = approvers.length > 0;
  const hasFailedPreviously =
    remainingAttempts !== null && remainingAttempts < maxAttempts && remainingAttempts > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoadingApprovers || !hasApprovers || !selectedSupervisor) {
      setError('Nenhum aprovador ativo com permissão de liberação está disponível no momento.');
      return;
    }
    if (!password.trim()) {
      setError(`A senha pessoal de ${selectedSupervisor.name} é obrigatória.`);
      return;
    }
    if (!justification.trim() || justification.trim().length < 5) {
      setError('Por favor, informe uma justificativa gerencial válida (mínimo 5 caracteres).');
      return;
    }

    setIsLoading(true);
    setError('');

    const targetUsername = selectedSupervisor.username;

    try {
      const res = await verifySupervisorApi(targetUsername, password);
      if (res.success && res.supervisor) {
        onApproved({
          authorizedByUserId: res.supervisor.id,
          authorizedByUserName: res.supervisor.name,
          authorizedAt: getCurrentDateTimeBR(),
          overrideJustification: justification.trim(),
        });
        return;
      }

      if (res.operatorBlocked || res.revoked) {
        const blockReason =
          res.message ||
          'Sua conta foi bloqueada após 3 tentativas incorretas de senha do aprovador na liberação de guia em atraso. Procure um administrador para reativar seu acesso.';
        onOperatorLockedOut?.(blockReason);
        return;
      }

      if (typeof res.maxAttempts === 'number') {
        setMaxAttempts(res.maxAttempts);
      }
      if (typeof res.remainingAttempts === 'number') {
        setRemainingAttempts(res.remainingAttempts);
      }

      setPassword('');
      setError(res.message || `Senha inválida para o aprovador ${selectedSupervisor.name}.`);
    } catch {
      setError(`Falha ao validar senha do aprovador ${selectedSupervisor.name} no servidor.`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-amber-200 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between pb-4 border-b border-amber-100 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Autorização de Aprovador Requerida
              </h3>
              <p className="text-xs text-amber-700 font-medium">
                Cliente com {overdueCount} parcela(s) em atraso (R$ {totalDebt.toFixed(2)})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Resumo da Inadimplência */}
        <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Atenção: Emissão excepcional de Guia Médica</span>
          </div>
          <p>
            O cliente <strong>{clientName}</strong> possui mensalidades pendentes. A emissão só pode ser liberada com a validação da senha pessoal de um usuário ativo com a permissão granular de autorização habilitada.
          </p>
          <p className="text-[11px] text-amber-700 italic pt-1">
            * Nota: A justificativa registrada ficará arquivada exclusivamente no histórico gerencial para auditoria interna, não sendo exibida na guia impressa entregue ao cliente.
          </p>
        </div>

        {isLoadingApprovers ? (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
            <span>Consultando aprovadores autorizados...</span>
          </div>
        ) : !hasApprovers ? (
          <div className="space-y-4 text-xs">
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 space-y-2">
              <div className="flex items-center gap-2 font-bold text-rose-800">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  {loadError
                    ? 'Não foi possível carregar os aprovadores'
                    : 'Nenhum aprovador autorizado disponível'}
                </span>
              </div>
              <p className="text-rose-800 leading-relaxed">
                {loadError ||
                  'Atualmente não existe nenhum usuário ativo no banco de dados com a permissão granular "Autorizar emissão de guias com inadimplência" habilitada. Peça a um administrador para ativar essa permissão no cadastro de Usuários.'}
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={loadApprovers}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Atualizar Lista</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Alerta de erro + contagem regressiva de tentativas restantes */}
            {error ? (
              <div
                role="alert"
                className={`mb-4 p-3.5 rounded-xl border text-xs space-y-1.5 animate-in fade-in ${
                  remainingAttempts === 1
                    ? 'bg-rose-100/90 border-rose-300 text-rose-950'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <div className="flex items-start gap-2 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                {remainingAttempts !== null && remainingAttempts > 0 && (
                  <div className="flex items-center justify-between pt-1.5 border-t border-rose-200/80 text-[11px]">
                    <span className="text-rose-700 font-medium">
                      {remainingAttempts === 1
                        ? 'Última chance antes do bloqueio permanente e logoff automático.'
                        : `Após ${maxAttempts} erros seguidos, sua conta será bloqueada e desconectada.`}
                    </span>
                    <span className="font-mono font-bold text-rose-800 shrink-0 ml-2">
                      {remainingAttempts} de {maxAttempts} restante(s)
                    </span>
                  </div>
                )}
              </div>
            ) : hasFailedPreviously ? (
              <div
                role="alert"
                className="mb-4 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    {remainingAttempts === 1
                      ? 'Atenção: resta apenas 1 tentativa antes do bloqueio permanente da sua conta.'
                      : `Atenção: restam ${remainingAttempts} tentativas antes do bloqueio permanente da sua conta.`}
                  </span>
                </div>
                <span className="font-mono font-bold text-rose-800 shrink-0">
                  {remainingAttempts}/{maxAttempts}
                </span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {/* SELEÇÃO DO APROVADOR: Lista apenas usuários ativos com permissão granular guidesAuthorizeOverdue */}
              <div>
                <div className="font-semibold text-slate-800 mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="overdue-approver-select" className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                    <span>Selecione o Aprovador Responsável *</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400">
                      {approvers.length} aprovador(es) disponível(is)
                    </span>
                    <button
                      type="button"
                      onClick={loadApprovers}
                      title="Atualizar lista de aprovadores"
                      className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <select
                  id="overdue-approver-select"
                  value={selectedSupervisor?.id || ''}
                  onChange={(e) => {
                    setSelectedSupervisorId(e.target.value);
                    setPassword('');
                    setError('');
                  }}
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-2xs"
                >
                  {approvers.map((sup) => {
                    const roleLabel = formatApproverRoleLabel(sup.role);
                    const isCurrent = sup.id === currentUser.id;
                    return (
                      <option key={sup.id} value={sup.id}>
                        {sup.name} — {roleLabel} ({sup.username}){isCurrent ? ' • [Você]' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Card informativo do aprovador selecionado */}
              {selectedSupervisor && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Aprovador Selecionado
                    </span>
                    <span className="font-bold text-slate-900">{selectedSupervisor.name}</span>
                    <span className="text-[11px] text-sky-700 ml-1.5 font-semibold">
                      ({formatApproverRoleLabel(selectedSupervisor.role)})
                    </span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    Senha Pessoal de {selectedSupervisor?.name || 'Aprovador'} para Liberação *
                  </span>
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite a senha pessoal do aprovador..."
                  className="w-full px-3 py-2 font-mono text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Justificativa Gerencial da Liberação *
                </label>
                <textarea
                  required
                  rows={3}
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Ex: Acordo de parcelamento efetuado na gerência para pagamento nesta sexta-feira; Consulta prioritária autorizada pela supervisão..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 text-xs"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !selectedSupervisor}
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-700 active:scale-98 text-white font-bold rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{isLoading ? 'Validando...' : 'Autorizar e Liberar Emissão'}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

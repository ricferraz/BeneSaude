import React, { useState, useMemo } from 'react';
import { User } from '../types';
import { INITIAL_USERS } from '../data/mockData';
import { ShieldAlert, KeyRound, AlertTriangle, X, CheckCircle2, Lock, UserCheck } from 'lucide-react';
import { verifySupervisorApi } from '../services/api';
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
}

const isProdBuild = Boolean(import.meta.env?.PROD);

export const SupervisorApprovalModal: React.FC<SupervisorApprovalModalProps> = ({
  currentUser,
  users,
  clientName,
  overdueCount,
  totalDebt,
  onClose,
  onApproved,
}) => {
  // Lista todos os usuários ativos com permissão de supervisor/admin ou guidesAuthorizeOverdue
  const eligibleSupervisors = useMemo(() => {
    const sourceList = users && users.length > 0 ? users : isProdBuild ? [] : INITIAL_USERS;
    const filtered = sourceList.filter(
      (u) =>
        u.active !== false &&
        (u.role === 'developer' ||
          u.role === 'admin' ||
          u.role === 'supervisor' ||
          u.permissions?.guidesAuthorizeOverdue === true)
    );
    return filtered.length > 0 ? filtered : sourceList;
  }, [users]);

  // Se o usuário logado atual for supervisor/admin elegível, predefine ele; senão, o primeiro da lista
  const defaultSupervisor = useMemo(() => {
    const found = eligibleSupervisors.find((u) => u.id === currentUser.id);
    return found || eligibleSupervisors[0];
  }, [eligibleSupervisors, currentUser]);

  const [selectedSupervisorId, setSelectedSupervisorId] = useState<string>(
    defaultSupervisor?.id || ''
  );
  const [password, setPassword] = useState('');
  const [justification, setJustification] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const selectedSupervisor = useMemo(() => {
    return (
      eligibleSupervisors.find((u) => u.id === selectedSupervisorId) ||
      defaultSupervisor ||
      eligibleSupervisors[0]
    );
  }, [eligibleSupervisors, selectedSupervisorId, defaultSupervisor]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupervisor) {
      setError('Por favor, selecione o supervisor responsável pela aprovação.');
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

      // Fallback local somente fora de produção
      if (!isProdBuild) {
        const allUsersToCheck = users && users.length > 0 ? users : INITIAL_USERS;
        const localMatch = allUsersToCheck.find(
          (u) =>
            u.username.toLowerCase() === targetUsername.toLowerCase() &&
            u.password === password &&
            (u.role === 'developer' || u.role === 'admin' || u.role === 'supervisor' || u.permissions?.guidesAuthorizeOverdue)
        );

        if (localMatch) {
          onApproved({
            authorizedByUserId: localMatch.id,
            authorizedByUserName: localMatch.name,
            authorizedAt: getCurrentDateTimeBR(),
            overrideJustification: justification.trim(),
          });
          return;
        }
      }

      setError(res.message || `Senha inválida para o supervisor ${selectedSupervisor.name}.`);
    } catch {
      if (!isProdBuild) {
        const allUsersToCheck = users && users.length > 0 ? users : INITIAL_USERS;
        const localMatch = allUsersToCheck.find(
          (u) =>
            u.username.toLowerCase() === targetUsername.toLowerCase() &&
            u.password === password &&
            (u.role === 'developer' || u.role === 'admin' || u.role === 'supervisor' || u.permissions?.guidesAuthorizeOverdue)
        );

        if (localMatch) {
          onApproved({
            authorizedByUserId: localMatch.id,
            authorizedByUserName: localMatch.name,
            authorizedAt: getCurrentDateTimeBR(),
            overrideJustification: justification.trim(),
          });
          return;
        }
      }
      setError(`Falha ao validar senha do supervisor ${selectedSupervisor.name}.`);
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
                Autorização de Supervisor Requerida
              </h3>
              <p className="text-xs text-amber-700 font-medium">
                Cliente com {overdueCount} parcela(s) em atraso (R$ {totalDebt.toFixed(2)})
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

        {/* Resumo da Inadimplência */}
        <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Atenção: Emissão excepcional de Guia Médica</span>
          </div>
          <p>
            O cliente <strong>{clientName}</strong> possui mensalidades pendentes. A emissão só pode ser liberada com a validação da senha pessoal de um supervisor ou administrador cadastrado no sistema.
          </p>
          <p className="text-[11px] text-amber-700 italic pt-1">
            * Nota: A justificativa registrada ficará arquivada exclusivamente no histórico gerencial para auditoria interna, não sendo exibida na guia impressa entregue ao cliente.
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* SELEÇÃO DO APROVADOR: Lista todos os supervisores/administradores com a permissão */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                <span>Selecione o Supervisor / Aprovador Responsável *</span>
              </span>
              <span className="text-[10px] text-slate-400">
                {eligibleSupervisors.length} aprovador(es) disponível(is)
              </span>
            </label>
            <select
              value={selectedSupervisorId}
              onChange={(e) => {
                setSelectedSupervisorId(e.target.value);
                setPassword('');
                setError('');
              }}
              className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-2xs"
            >
              {eligibleSupervisors.map((sup) => {
                const roleLabel =
                  sup.role === 'admin'
                    ? 'Administrador'
                    : sup.role === 'supervisor'
                    ? 'Supervisor'
                    : 'Aprovador Autorizado';
                const isCurrent = sup.id === currentUser.id;
                return (
                  <option key={sup.id} value={sup.id}>
                    {sup.name} — {roleLabel} ({sup.username}){isCurrent ? ' • [Você]' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Card informativo do supervisor selecionado */}
          {selectedSupervisor && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Aprovador Selecionado
                </span>
                <span className="font-bold text-slate-900">{selectedSupervisor.name}</span>
                <span className="text-[11px] text-sky-700 ml-1.5 font-semibold">
                  ({selectedSupervisor.role === 'admin' ? 'Administrador' : 'Supervisor'})
                </span>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>
                Senha Pessoal de {selectedSupervisor?.name || 'Supervisor'} para Liberação *
              </span>
            </label>
            <input
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Digite a senha pessoal do supervisor..."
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
              disabled={isLoading}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-700 active:scale-98 text-white font-bold rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>{isLoading ? 'Validando...' : 'Autorizar e Liberar Emissão'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

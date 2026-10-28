import React, { useState } from 'react';
import { User, UserRole, UserPermissions, DEFAULT_ADMIN_PERMISSIONS, DEFAULT_SUPERVISOR_PERMISSIONS, DEFAULT_ATTENDANT_PERMISSIONS } from '../types';
import { Users, UserPlus, Shield, KeyRound, Check, X, Edit3, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { saveUserApi, deleteUserApi } from '../services/api';

interface UsersManagementViewProps {
  users: User[];
  currentUser: User;
  onUpdateUsers: (updatedUsers: User[]) => void;
  showToast: (msg: string) => void;
}

export const UsersManagementView: React.FC<UsersManagementViewProps> = ({
  users,
  currentUser,
  onUpdateUsers,
  showToast,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('attendant');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [active, setActive] = useState(true);
  const [permissions, setPermissions] = useState<UserPermissions>(DEFAULT_ATTENDANT_PERMISSIONS);

  const handleOpenNew = () => {
    setEditingUser(null);
    setName('');
    setUsername('');
    setPassword('');
    setRole('attendant');
    setEmail('');
    setPhone('');
    setActive(true);
    setPermissions({ ...DEFAULT_ATTENDANT_PERMISSIONS });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setName(user.name);
    setUsername(user.username);
    setPassword(''); // deixa em branco se não quiser alterar
    setRole(user.role);
    setEmail(user.email || '');
    setPhone(user.phone || '');
    setActive(user.active !== false);
    setPermissions({ ...user.permissions });
    setIsModalOpen(true);
  };

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    if (newRole === 'admin') {
      setPermissions({ ...DEFAULT_ADMIN_PERMISSIONS });
    } else if (newRole === 'supervisor') {
      setPermissions({ ...DEFAULT_SUPERVISOR_PERMISSIONS });
    } else {
      setPermissions({ ...DEFAULT_ATTENDANT_PERMISSIONS });
    }
  };

  const handleTogglePermission = (key: keyof UserPermissions) => {
    setPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) return;

    const isNew = !editingUser;
    const userToSave: User = {
      id: editingUser?.id || `usr_${Date.now()}`,
      name: name.trim(),
      username: username.trim().toLowerCase(),
      password: password.trim() ? password.trim() : (editingUser?.password || '123456'),
      role,
      email: email.trim(),
      phone: phone.trim(),
      active,
      createdAt: editingUser?.createdAt || new Date().toISOString(),
      permissions,
    };

    let updatedList: User[];
    if (isNew) {
      updatedList = [...users, userToSave];
      showToast(`Usuário ${userToSave.name} cadastrado com sucesso!`);
    } else {
      updatedList = users.map((u) => (u.id === userToSave.id ? userToSave : u));
      showToast(`Permissões do usuário ${userToSave.name} atualizadas!`);
    }

    onUpdateUsers(updatedList);
    saveUserApi(userToSave, isNew);
    setIsModalOpen(false);
  };

  const handleDelete = async (user: User) => {
    if (user.id === currentUser.id) {
      alert('Você não pode excluir o seu próprio usuário logado.');
      return;
    }
    if (confirm(`Deseja realmente remover o acesso de ${user.name}?`)) {
      const updated = users.filter((u) => u.id !== user.id);
      onUpdateUsers(updated);
      deleteUserApi(user.id);
      showToast(`Acesso do usuário ${user.name} removido.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Topo com botão Adicionar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-sky-600" />
            <span>Gestão de Usuários e Permissões de Acesso (RBAC)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastre funcionários, defina senhas pessoais e customize permissões módulo a módulo.
          </p>
        </div>
        <button
          onClick={handleOpenNew}
          className="inline-flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Cadastrar Novo Usuário</span>
        </button>
      </div>

      {/* Grid de Usuários Cadastrados */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {users.map((u) => (
          <div
            key={u.id}
            className={`p-5 bg-white rounded-2xl border transition-all shadow-xs ${
              u.id === currentUser.id
                ? 'border-sky-400 ring-2 ring-sky-500/10'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-sm">
                  {u.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                    <span>{u.name}</span>
                    {u.id === currentUser.id && (
                      <span className="text-[9px] font-bold bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded">
                        Você
                      </span>
                    )}
                  </h4>
                  <div className="text-[11px] text-slate-500 font-mono">@{u.username}</div>
                </div>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${
                  u.role === 'admin'
                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                    : u.role === 'supervisor'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {u.role === 'admin' ? 'Administrador' : u.role === 'supervisor' ? 'Supervisor' : 'Atendente'}
              </span>
            </div>

            {/* Resumo de Permissões Críticas */}
            <div className="p-3 bg-slate-50 rounded-xl space-y-1.5 mb-4 text-[11px] text-slate-600">
              <div className="flex items-center justify-between">
                <span>Autorizar Guias de Inadimplentes:</span>
                <span className={`font-bold ${u.permissions.guidesAuthorizeOverdue ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {u.permissions.guidesAuthorizeOverdue ? 'Sim (com senha)' : 'Não'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Dar Baixa / Receber:</span>
                <span className={`font-bold ${u.permissions.billingSettle ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {u.permissions.billingSettle ? 'Liberado' : 'Bloqueado'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Gerenciar Usuários:</span>
                <span className={`font-bold ${u.permissions.usersManage ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {u.permissions.usersManage ? 'Liberado' : 'Bloqueado'}
                </span>
              </div>
            </div>

            {/* Ações */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <span className={`text-[11px] font-semibold ${u.active ? 'text-emerald-600' : 'text-rose-500'}`}>
                {u.active ? '● Ativo' : '○ Inativo'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleOpenEdit(u)}
                  className="px-2.5 py-1 text-slate-700 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
                {u.id !== currentUser.id && (
                  <button
                    onClick={() => handleDelete(u)}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Excluir usuário"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal de Criar / Editar Usuário com Permissões Customizadas */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingUser ? 'Editar Usuário e Permissões' : 'Cadastrar Novo Usuário'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Preencha os dados e configure as permissões personalizadas módulo a módulo.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs flex-1 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nome Completo do Funcionário *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Mariana Silva"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Login / Usuário de Acesso *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: mariana.silva"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {editingUser ? 'Nova Senha Pessoal (opcional)' : 'Senha Pessoal de Acesso *'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    placeholder={editingUser ? 'Deixe em branco para manter a atual' : '••••••••'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Perfil Base *
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
                  >
                    <option value="admin">Administrador (Acesso Total)</option>
                    <option value="supervisor">Supervisor (Autoriza Exceções e Baixas)</option>
                    <option value="attendant">Atendente / Recepção (Operacional)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">E-mail</label>
                  <input
                    type="email"
                    placeholder="funcionario@benesaude.com.br"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Telefone / Ramal</label>
                  <input
                    type="text"
                    placeholder="(11) 99999-8888"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              {/* Módulo a Módulo: Permissões Granulares Customizadas */}
              <div className="pt-3 border-t border-slate-200">
                <div className="mb-2">
                  <h4 className="font-bold text-slate-900 text-xs">
                    Permissões Granulares Módulo a Módulo
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Ajuste individualmente o que este operador pode visualizar ou executar no sistema.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2 p-2.5 border rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.guidesCreate}
                      onChange={() => handleTogglePermission('guidesCreate')}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Emitir Guias de Atendimento</span>
                      <span className="text-[10px] text-slate-500">Gerar guias médicas para clientes em dia</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 border border-amber-200 bg-amber-50/50 rounded-xl hover:bg-amber-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.guidesAuthorizeOverdue}
                      onChange={() => handleTogglePermission('guidesAuthorizeOverdue')}
                      className="w-4 h-4 text-amber-600 rounded border-amber-400"
                    />
                    <div>
                      <span className="font-bold text-amber-950 block text-xs">Autorizar Guias de Inadimplentes</span>
                      <span className="text-[10px] text-amber-800 font-medium">Liberação com senha para clientes em atraso</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 border rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.billingSettle}
                      onChange={() => handleTogglePermission('billingSettle')}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Dar Baixa de Pagamentos</span>
                      <span className="text-[10px] text-slate-500">Confirmar recebimento com registro do operador</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 border rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.billingGenerate}
                      onChange={() => handleTogglePermission('billingGenerate')}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Gerar Lotes de Cobrança</span>
                      <span className="text-[10px] text-slate-500">Emitir novas mensalidades e boletos em massa</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 border rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.clientsCreateEdit}
                      onChange={() => handleTogglePermission('clientsCreateEdit')}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Cadastrar / Editar Clientes</span>
                      <span className="text-[10px] text-slate-500">Alterar dados cadastrais e dependentes</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 border rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.partnersManage}
                      onChange={() => handleTogglePermission('partnersManage')}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Gerenciar Parceiros & Preços</span>
                      <span className="text-[10px] text-slate-500">Cadastrar credenciados e tabela de especialidades</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 border rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.usersManage}
                      onChange={() => handleTogglePermission('usersManage')}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Gerenciar Usuários & Acessos</span>
                      <span className="text-[10px] text-slate-500">Criar outros funcionários e permissões</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 border rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissions.systemSettings}
                      onChange={() => handleTogglePermission('systemSettings')}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Configurações do Sistema</span>
                      <span className="text-[10px] text-slate-500">Alterar dados da empresa, Pix e conexão PostgreSQL</span>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="userActive"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 text-sky-600 rounded border-slate-300 cursor-pointer"
                />
                <label htmlFor="userActive" className="font-semibold text-slate-700 cursor-pointer">
                  Usuário Ativo (pode realizar login e operar no sistema)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  {editingUser ? 'Salvar Alterações' : 'Criar Usuário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

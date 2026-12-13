import React, { useState } from 'react';
import { User, UserRole, UserPermissions, DEFAULT_ADMIN_PERMISSIONS, DEFAULT_SUPERVISOR_PERMISSIONS, DEFAULT_ATTENDANT_PERMISSIONS, DEFAULT_DEVELOPER_PERMISSIONS } from '../types';
import { Users, UserPlus, Shield, KeyRound, Check, X, Edit3, Trash2, CheckCircle2, AlertCircle, AlertTriangle, Eye, EyeOff, Loader2, Sparkles } from 'lucide-react';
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
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('attendant');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [active, setActive] = useState(true);
  const [permissions, setPermissions] = useState<UserPermissions>(DEFAULT_ATTENDANT_PERMISSIONS);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Estados de confirmação e exclusão de usuário
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleOpenNew = () => {
    setEditingUser(null);
    setName('');
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setRole('attendant');
    setEmail('');
    setPhone('');
    setActive(true);
    setPermissions({ ...DEFAULT_ATTENDANT_PERMISSIONS });
    setFormError(null);
    setIsSubmitting(false);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setName(user.name);
    setUsername(user.username);
    setPassword(''); // deixa em branco se não quiser alterar
    setShowPassword(false);
    setRole(user.role);
    setEmail(user.email || '');
    setPhone(user.phone || '');
    setActive(user.active !== false);
    setPermissions({
      ...user.permissions,
      dashboardAdhesionsChurnView:
        user.permissions?.dashboardAdhesionsChurnView ??
        (user.role === 'developer' || user.role === 'admin' || user.role === 'supervisor'),
      cashClosingGeneralView:
        user.permissions?.cashClosingGeneralView ??
        (user.role === 'developer' || user.role === 'admin'),
      auditLogsView:
        user.permissions?.auditLogsView ??
        (user.role === 'developer' || user.role === 'admin'),
    });
    setFormError(null);
    setIsSubmitting(false);
    setIsModalOpen(true);
  };

  const handleRoleChange = (newRole: UserRole) => {
    // Dropdown apenas altera o rótulo do usuário sem sobrescrever as seleções granulares
    setRole(newRole);
  };

  const handleApplyRolePreset = (targetRole: UserRole) => {
    if (targetRole === 'developer') {
      setPermissions({ ...DEFAULT_DEVELOPER_PERMISSIONS });
    } else if (targetRole === 'admin') {
      setPermissions({ ...DEFAULT_ADMIN_PERMISSIONS });
    } else if (targetRole === 'supervisor') {
      setPermissions({ ...DEFAULT_SUPERVISOR_PERMISSIONS });
    } else {
      setPermissions({ ...DEFAULT_ATTENDANT_PERMISSIONS });
    }
    showToast(`Modelo de permissões sugerido para ${targetRole} carregado nas opções abaixo.`);
  };

  const handleSetAllPermissions = (value: boolean) => {
    setPermissions({
      dashboardView: value,
      dashboardAdhesionsChurnView: value,
      clientsView: value,
      clientsCreateEdit: value,
      clientsDelete: value,
      billingView: value,
      billingGenerate: value,
      billingSettle: value,
      cashClosingGeneralView: value,
      guidesView: value,
      guidesCreate: value,
      guidesAuthorizeOverdue: value,
      cardsView: value,
      reportsView: value,
      partnersManage: value,
      plansManage: value,
      systemSettings: value,
      usersManage: value,
      auditLogsView: value,
    });
  };

  const handleTogglePermission = (key: keyof UserPermissions) => {
    setPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = name.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanName || !cleanUsername) {
      setFormError('Informe o nome e o login do usuário.');
      return;
    }

    const isNew = !editingUser;
    if (isNew && !cleanPassword) {
      setFormError('Informe uma senha de acesso para o novo usuário.');
      return;
    }

    if (cleanPassword && cleanPassword.length < 4) {
      setFormError('A senha de acesso deve possuir no mínimo 4 caracteres.');
      return;
    }

    setIsSubmitting(true);

    const userToSave: User = {
      id: editingUser?.id || `usr_${Date.now()}`,
      name: cleanName,
      username: cleanUsername,
      password: cleanPassword ? cleanPassword : (isNew ? '123456' : ''),
      role,
      email: email.trim(),
      phone: phone.trim(),
      active,
      createdAt: editingUser?.createdAt || new Date().toISOString(),
      permissions,
    };

    try {
      const res = await saveUserApi(userToSave, isNew, currentUser.role);
      if (!res.success) {
        setFormError(res.message || 'Falha ao salvar usuário no banco de dados.');
        setIsSubmitting(false);
        return;
      }

      let updatedList: User[];
      if (isNew) {
        updatedList = [...users, userToSave];
        showToast(`Usuário ${userToSave.name} (@${userToSave.username}) cadastrado com sucesso!`);
      } else {
        updatedList = users.map((u) => (u.id === userToSave.id ? userToSave : u));
        showToast(`Permissões do usuário ${userToSave.name} atualizadas!`);
      }

      onUpdateUsers(updatedList);
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'Erro inesperado ao salvar usuário.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestDelete = (user: User) => {
    if (user.id === currentUser.id) {
      showToast('Você não pode excluir o seu próprio usuário logado.');
      return;
    }
    setUserToDelete(user);
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    if (userToDelete.id === currentUser.id) {
      showToast('Você não pode excluir o seu próprio usuário logado.');
      setUserToDelete(null);
      return;
    }

    setIsDeleting(true);
    try {
      const res = await deleteUserApi(userToDelete.id, currentUser.role);
      if (!res.ok) {
        showToast(res.error || 'Falha ao excluir o usuário no banco de dados.');
        return;
      }
      const updated = users.filter((u) => u.id !== userToDelete.id);
      onUpdateUsers(updated);
      showToast(`Usuário ${userToDelete.name} excluído com sucesso.`);
      setUserToDelete(null);
    } catch (err: any) {
      showToast('Falha ao excluir o usuário no servidor.');
    } finally {
      setIsDeleting(false);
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
          className="inline-flex items-center gap-2 px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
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
            className={`p-5 bg-white rounded-2xl border transition-all ${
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
                  u.role === 'developer'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                    : u.role === 'admin'
                    ? 'bg-sky-50 text-sky-800 border border-sky-200'
                    : u.role === 'supervisor'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {u.role === 'developer'
                  ? 'Programador'
                  : u.role === 'admin'
                  ? 'Administrador'
                  : u.role === 'supervisor'
                  ? 'Supervisor'
                  : 'Atendente'}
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
              <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 text-[10px] text-slate-500">
                <span>Acessos Habilitados:</span>
                <span className="font-bold text-sky-700 bg-sky-100/70 px-1.5 py-0.5 rounded">
                  {Object.values(u.permissions || {}).filter(Boolean).length} de {Object.keys(DEFAULT_ADMIN_PERMISSIONS).length} módulos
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
                    onClick={() => handleRequestDelete(u)}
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
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-700 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{formError}</span>
                </div>
              )}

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
                    onChange={(e) => setUsername(e.target.value.toLowerCase().trim())}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Utilizado para efetuar login (sem espaços ou acentos).
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {editingUser ? 'Nova Senha Pessoal (opcional)' : 'Senha Pessoal de Acesso *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editingUser}
                      placeholder={editingUser ? 'Deixe em branco para manter a atual' : 'Mínimo 4 caracteres'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      title={showPassword ? 'Ocultar senha' : 'Ver senha digitada'}
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    {editingUser
                      ? 'Preencha apenas caso queira alterar a senha de acesso.'
                      : 'Senha que o operador usará para entrar no sistema.'}
                  </span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Perfil Base (Rótulo do Usuário) *
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer font-medium"
                  >
                    <option value="admin">Administrador</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="attendant">Atendente / Recepção</option>
                    <option value="developer">Programador / Desenvolvedor</option>
                  </select>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mt-1 text-[10px]">
                    <span className="text-slate-400">
                      Rótulo exibido do usuário. As permissões reais são 100% definidas abaixo.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleApplyRolePreset(role)}
                      className="font-semibold text-sky-600 hover:text-sky-800 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                      title="Carregar sugestão padrão de permissões deste perfil"
                    >
                      <Sparkles className="w-3 h-3 text-sky-500" />
                      <span>Preencher sugestão padrão deste perfil</span>
                    </button>
                  </div>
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
              <div className="pt-3 border-t border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-xs">
                      Permissões Granulares Módulo a Módulo (Controle Total)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Marque exatamente quais telas e ações este operador pode executar no sistema:
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSetAllPermissions(true)}
                      className="text-[10px] font-bold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 transition-colors cursor-pointer"
                    >
                      Marcar Todas
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAllPermissions(false)}
                      className="text-[10px] font-bold text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg border border-rose-200 transition-colors cursor-pointer"
                    >
                      Desmarcar Todas
                    </button>
                  </div>
                </div>

                {/* 1. Atendimento & Clientes */}
                <div>
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                    <span>1. Clientes, Dependentes & Atendimento</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.clientsView}
                        onChange={() => handleTogglePermission('clientsView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Visualizar Lista de Clientes</span>
                        <span className="text-[10px] text-slate-500">Consultar titulares, dependentes e perfis</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.clientsCreateEdit}
                        onChange={() => handleTogglePermission('clientsCreateEdit')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Cadastrar / Editar Clientes</span>
                        <span className="text-[10px] text-slate-500">Criar titulares, dependentes e atualizar dados</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border border-rose-200 bg-rose-50/30 rounded-xl hover:bg-rose-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.clientsDelete}
                        onChange={() => handleTogglePermission('clientsDelete')}
                        className="w-4 h-4 text-rose-600 rounded border-rose-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-rose-950 block text-xs">Excluir Clientes</span>
                        <span className="text-[10px] text-rose-700">Remover cadastros de titulares e dependentes</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.cardsView}
                        onChange={() => handleTogglePermission('cardsView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Carteirinhas Digitais</span>
                        <span className="text-[10px] text-slate-500">Acessar, gerar e imprimir carteirinhas dos associados</span>
                      </div>
                    </label>
                  </div>
                </div>

                {/* 2. Guias Médicas */}
                <div>
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span>2. Guias Médicas & Atendimento</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.guidesView}
                        onChange={() => handleTogglePermission('guidesView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Visualizar Histórico de Guias</span>
                        <span className="text-[10px] text-slate-500">Consultar guias emitidas e procedimentos</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.guidesCreate}
                        onChange={() => handleTogglePermission('guidesCreate')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Emitir Guias de Atendimento</span>
                        <span className="text-[10px] text-slate-500">Gerar guias médicas para titulares e dependentes</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border border-amber-200 bg-amber-50/60 rounded-xl hover:bg-amber-50 cursor-pointer sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={permissions.guidesAuthorizeOverdue}
                        onChange={() => handleTogglePermission('guidesAuthorizeOverdue')}
                        className="w-4 h-4 text-amber-600 rounded border-amber-400 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-amber-950 block text-xs">Autorizar Guias de Inadimplentes</span>
                        <span className="text-[10px] text-amber-800 font-medium">Liberação com senha de exceção para clientes em atraso</span>
                      </div>
                    </label>
                  </div>
                </div>

                {/* 3. Financeiro & Cobranças */}
                <div>
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                    <span>3. Faturamento & Cobranças</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.billingView}
                        onChange={() => handleTogglePermission('billingView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Visualizar Faturas e Cobranças</span>
                        <span className="text-[10px] text-slate-500">Consultar mensalidades, pendências e boletos</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.billingGenerate}
                        onChange={() => handleTogglePermission('billingGenerate')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Gerar Lotes de Cobrança</span>
                        <span className="text-[10px] text-slate-500">Emitir novas mensalidades e boletos em massa</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.billingSettle}
                        onChange={() => handleTogglePermission('billingSettle')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Dar Baixa de Pagamentos</span>
                        <span className="text-[10px] text-slate-500">Registrar recebimento de mensalidades e guias com operador (libera também o menu Fechamento de Caixa)</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.cashClosingGeneralView ?? false}
                        onChange={() => handleTogglePermission('cashClosingGeneralView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Visualizar fechamento geral</span>
                        <span className="text-[10px] text-slate-500">Consultar fechamento diário de todos os funcionários e fechamento mensal completo no menu Fechamento de Caixa</span>
                      </div>
                    </label>
                  </div>
                </div>

                {/* 4. Gestão do Sistema & Relatórios */}
                <div>
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-700"></span>
                    <span>4. Gestão do Sistema & Relatórios</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.dashboardView}
                        onChange={() => handleTogglePermission('dashboardView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Acessar Dashboard Gerencial</span>
                        <span className="text-[10px] text-slate-500">Métricas gerais, totais e indicadores da empresa</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.dashboardAdhesionsChurnView ?? false}
                        onChange={() => handleTogglePermission('dashboardAdhesionsChurnView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Gráfico de Adesões & Churn (Dashboard)</span>
                        <span className="text-[10px] text-slate-500">Exibir widget de evolução mensal de adesões e cancelamentos no Dashboard Gerencial</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.reportsView ?? false}
                        onChange={() => handleTogglePermission('reportsView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Visualizar Relatórios Gerenciais</span>
                        <span className="text-[10px] text-slate-500">Acessar relatórios analíticos, financeiro e parceiros</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.plansManage}
                        onChange={() => handleTogglePermission('plansManage')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Gerenciar Planos & Preços</span>
                        <span className="text-[10px] text-slate-500">Criar, editar e excluir planos comerciais</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.partnersManage}
                        onChange={() => handleTogglePermission('partnersManage')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Gerenciar Parceiros Credenciados</span>
                        <span className="text-[10px] text-slate-500">Cadastrar credenciados e tabela de especialidades</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.systemSettings}
                        onChange={() => handleTogglePermission('systemSettings')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Configurações da Empresa</span>
                        <span className="text-[10px] text-slate-500">Alterar dados cadastrais da empresa e chave Pix</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.usersManage}
                        onChange={() => handleTogglePermission('usersManage')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Gerenciar Usuários & Acessos</span>
                        <span className="text-[10px] text-slate-500">Criar outros funcionários, senhas e permissões</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2 p-2 border rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.auditLogsView ?? false}
                        onChange={() => handleTogglePermission('auditLogsView')}
                        className="w-4 h-4 text-sky-600 rounded border-slate-300 mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block text-xs">Visualizar Log de Auditoria</span>
                        <span className="text-[10px] text-slate-500">Consultar histórico de alterações e detalhes antes/depois em Sistema e Relatórios</span>
                      </div>
                    </label>

                    {role === 'developer' && (
                      <label className="flex items-start gap-2 p-2 border border-emerald-200 bg-emerald-50/50 rounded-xl opacity-90 cursor-not-allowed sm:col-span-2">
                        <input
                          type="checkbox"
                          checked={true}
                          disabled={true}
                          readOnly
                          className="w-4 h-4 text-emerald-600 rounded border-emerald-400 mt-0.5 cursor-not-allowed"
                        />
                        <div>
                          <span className="font-bold text-emerald-950 block text-xs">
                            Limpar Logs de Auditoria Antigos (Exclusivo DEV)
                          </span>
                          <span className="text-[10px] text-emerald-800">
                            Referência visual fixa e bloqueada exclusiva do perfil Programador (DEV) — oculta para todos os demais perfis.
                          </span>
                        </div>
                      </label>
                    )}
                  </div>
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
                  className="px-5 py-2 bg-sky-700 hover:bg-sky-800 text-white font-bold rounded-lg transition-all cursor-pointer"
                >
                  {editingUser ? 'Salvar Alterações' : 'Criar Usuário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Alerta e Confirmação de Exclusão de Usuário */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4 border border-rose-100">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center mb-5">
              <h3 className="text-base font-bold text-slate-900 mb-1">
                Confirmar Exclusão de Usuário
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Você tem certeza que deseja excluir o usuário <strong className="text-slate-800">{userToDelete.name}</strong> (<span className="font-mono text-slate-700">@{userToDelete.username}</span>)?
              </p>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 mb-5 text-xs text-slate-600 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Perfil:</span>
                <span className="font-bold uppercase text-slate-700">{userToDelete.role}</span>
              </div>
              {userToDelete.email && (
                <div className="flex justify-between">
                  <span className="text-slate-400">E-mail:</span>
                  <span className="text-slate-700 truncate max-w-[200px]">{userToDelete.email}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">Status:</span>
                <span className={userToDelete.active ? 'text-emerald-600 font-semibold' : 'text-slate-500'}>
                  {userToDelete.active ? 'Ativo' : 'Inativo'}
                </span>
              </div>
            </div>

            <div className="p-2.5 bg-rose-50/70 border border-rose-200/70 rounded-xl mb-5 text-[11px] text-rose-800 leading-normal flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>Esta ação é definitiva. As credenciais de acesso deste operador serão permanentemente revogadas no sistema e no banco de dados.</span>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Excluindo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Sim, Excluir Usuário</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

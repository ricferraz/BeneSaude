import React, { useState } from 'react';
import { DatabaseStatus, testDatabaseConnectionApi, saveDatabaseConfigApi, triggerDatabaseSeedApi, downloadDatabaseDumpApi } from '../services/api';
import { DatabaseDumpData } from '../utils/dbDump';
import {
  Database, Server, RefreshCw, KeyRound, Save, Download, FileCode2,
  CheckCircle2, AlertTriangle, Check, ShieldCheck, Lock, Code2,
  X, Copy, FileJson, HardDrive, Terminal, Info, Clock, AlertCircle, ShieldAlert
} from 'lucide-react';

interface DatabaseSettingsViewProps {
  dbStatus?: DatabaseStatus | null;
  onRefreshDbStatus?: () => void;
  showToast: (msg: string) => void;
  fallbackData?: DatabaseDumpData;
}

export const DatabaseSettingsView: React.FC<DatabaseSettingsViewProps> = ({
  dbStatus,
  onRefreshDbStatus,
  showToast,
  fallbackData,
}) => {
  // Estado de Dump / Backup
  const [isDumpingSql, setIsDumpingSql] = useState(false);
  const [isDumpingJson, setIsDumpingJson] = useState(false);
  const [dumpResult, setDumpResult] = useState<{
    success: boolean;
    filename: string;
    sizeKb?: number;
    timestamp: string;
  } | null>(null);

  // Estados de Configuração da Conexão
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
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedResult, setSeedResult] = useState<string | null>(null);

  // Estados do Modal RLS (Supabase)
  const [rlsModalOpen, setRlsModalOpen] = useState(false);
  const [rlsScriptText, setRlsScriptText] = useState<string>('');
  const [loadingRlsScript, setLoadingRlsScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Manipulador de Download de Dump (.sql)
  const handleDownloadDumpSql = async () => {
    setIsDumpingSql(true);
    setDumpResult(null);

    const result = await downloadDatabaseDumpApi('sql', fallbackData);
    setIsDumpingSql(false);

    if (result.success) {
      const sizeKb = result.sizeBytes ? Math.round(result.sizeBytes / 1024) : undefined;
      setDumpResult({
        success: true,
        filename: result.filename,
        sizeKb,
        timestamp: new Date().toLocaleTimeString('pt-BR'),
      });
      showToast(`Dump SQL (${result.filename}) baixado com sucesso!`);
    } else {
      showToast(result.error || 'Falha ao descarregar dump do banco de dados.');
    }
  };

  // Manipulador de Download de Backup (.json)
  const handleDownloadDumpJson = async () => {
    setIsDumpingJson(true);
    setDumpResult(null);

    const result = await downloadDatabaseDumpApi('json', fallbackData);
    setIsDumpingJson(false);

    if (result.success) {
      const sizeKb = result.sizeBytes ? Math.round(result.sizeBytes / 1024) : undefined;
      setDumpResult({
        success: true,
        filename: result.filename,
        sizeKb,
        timestamp: new Date().toLocaleTimeString('pt-BR'),
      });
      showToast(`Backup JSON (${result.filename}) baixado com sucesso!`);
    } else {
      showToast(result.error || 'Falha ao descarregar backup JSON.');
    }
  };

  const handleOpenRlsScript = async () => {
    setRlsModalOpen(true);
    if (!rlsScriptText) {
      setLoadingRlsScript(true);
      try {
        const res = await fetch('/api/rls-script');
        const text = await res.text();
        setRlsScriptText(text);
      } catch {
        setRlsScriptText('-- Falha ao obter script do servidor. Execute o arquivo /supabase-rls-hardening.sql');
      } finally {
        setLoadingRlsScript(false);
      }
    }
  };

  const handleCopyRlsScript = async () => {
    if (!rlsScriptText) return;
    try {
      await navigator.clipboard.writeText(rlsScriptText);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      // Fallback manual
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. SEÇÃO DE DUMP / BACKUP DO BANCO DE DADOS (NUVEM -> PC LOCAL) */}
      <div className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white shadow-md border border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-500/20 text-indigo-400 rounded-xl border border-indigo-500/30">
              <HardDrive className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-white tracking-wide">
                  Dump do Banco de Dados PostgreSQL
                </h3>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Backup Nuvem ➔ PC Local
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  Exclusivo Programador
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Exporte todo o esquema DDL e todos os registros (clientes, dependentes, cobranças, guias, credenciados e usuários) para restaurar e rodar o PostgreSQL no seu computador local.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <button
              type="button"
              disabled={isDumpingSql}
              onClick={handleDownloadDumpSql}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 active:scale-98 rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
              title="Gerar e transferir arquivo de script SQL completo"
            >
              <Download className={`w-4 h-4 ${isDumpingSql ? 'animate-bounce' : ''}`} />
              <span>{isDumpingSql ? 'Gerando Dump SQL...' : 'Fazer Dump do Banco (.sql)'}</span>
            </button>

            <button
              type="button"
              disabled={isDumpingJson}
              onClick={handleDownloadDumpJson}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 active:scale-98 border border-slate-700 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              title="Exportar backup estruturado em formato JSON"
            >
              <FileJson className="w-4 h-4 text-emerald-400" />
              <span>{isDumpingJson ? 'Exportando...' : 'Backup JSON (.json)'}</span>
            </button>
          </div>
        </div>

        {/* Feedback do Dump Concluído */}
        {dumpResult && (
          <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-700/60 text-xs text-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <span className="font-bold text-white block">Download concluído com sucesso!</span>
                <span className="text-[11px] text-emerald-300 font-mono">
                  Arquivo: <strong>{dumpResult.filename}</strong> {dumpResult.sizeKb ? `(${dumpResult.sizeKb} KB)` : ''} · Gerado às {dumpResult.timestamp}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDumpResult(null)}
              className="text-xs text-emerald-400 hover:text-white"
            >
              ✕ Fechar
            </button>
          </div>
        )}

        {/* Guia Rápido de Restauração no PC Local */}
        <div className="p-4 rounded-xl bg-black/40 border border-slate-800/80 space-y-2.5 text-xs text-slate-300">
          <div className="flex items-center gap-2 font-bold text-white text-xs">
            <Terminal className="w-4 h-4 text-indigo-400" />
            <span>Passo a Passo: Como Restaurar este Dump no seu Computador Local</span>
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] leading-relaxed text-slate-300 font-sans">
            <li>
              Clique no botão <strong>"Fazer Dump do Banco (.sql)"</strong> acima para baixar o arquivo no seu computador (pasta Downloads).
            </li>
            <li>
              Abra o terminal (Linux / macOS) ou o Prompt / PowerShell (Windows) e crie o banco local:
              <div className="mt-1 p-2 rounded bg-slate-950 font-mono text-[11px] text-emerald-400 select-all border border-slate-800">
                createdb -U postgres -h localhost benesaude
              </div>
            </li>
            <li>
              Importe o dump com o comando <code>psql</code> apontando para o arquivo baixado:
              <div className="mt-1 p-2 rounded bg-slate-950 font-mono text-[11px] text-emerald-400 select-all border border-slate-800">
                psql -h localhost -U postgres -d benesaude -f ~/Downloads/{dumpResult?.filename || 'dump_benesaude_*.sql'}
              </div>
            </li>
            <li>
              Inicie a aplicação localmente com <code>npm run dev</code>. Ela se conectará imediatamente ao seu PostgreSQL local restaurado!
            </li>
          </ol>
        </div>
      </div>

      {/* 2. CARD: BANCO DE DADOS RELACIONAL POSTGRESQL (CONFIGURAÇÃO DO HOST) */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-sky-50 text-sky-700 rounded-xl border border-sky-200">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <span>Configurações do PostgreSQL</span>
                {dbStatus?.connected ? (
                  <>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Conectado
                    </span>
                    {dbStatus?.security?.rlsEnabled && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200"
                        title="Row Level Security ativado"
                      >
                        <ShieldCheck className="w-3 h-3 text-sky-600" />
                        RLS Ativo
                      </span>
                    )}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    Modo Local / Standalone
                  </span>
                )}
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Persistência centralizada com Drizzle ORM e driver oficial PostgreSQL (pg).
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
                <span>Testar Conexão</span>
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
              <RefreshCw className={`w-3.5 h-3.5 ${isSeeding ? 'animate-spin' : ''}`} />
              <span>{isSeeding ? 'Executando Seed...' : 'Carregar Seed'}</span>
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
                className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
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
              <div
                className={`p-3 rounded-xl text-xs border ${
                  dbTestResult.success
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-rose-50 text-rose-900 border-rose-200'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  {dbTestResult.success ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                  )}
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
                    showToast('Banco de dados configurado e conectado com sucesso!');
                    setShowDbEditor(false);
                    if (onRefreshDbStatus) onRefreshDbStatus();
                  } else {
                    showToast(`Falha ao conectar: ${result.error || result.message}`);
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
                <p>Status: <strong>Modo Local com redundância</strong>.</p>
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
              <li>• Ao rodar localmente (<code>npm run dev</code>), o <code>localhost:5432</code> conecta na sua máquina.</li>
              <li>• Clique em <strong>"Alterar / Testar Outro Host"</strong> para testar qualquer IP externo.</li>
              <li>• O backend executa migração automática (DDL) e carga inicial (Seed) assim que conectar.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* 3. SEÇÃO: SEGURANÇA & ROW LEVEL SECURITY (RLS SUPABASE / OWASP) */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-200">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <span>Segurança & Row Level Security (RLS Supabase / OWASP)</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <Check className="w-3 h-3 text-emerald-600" />
                  OWASP Top 10 Alinhado
                </span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Isolamento estrito de papéis de banco, higienização de inputs e mitigação de vulnerabilidades PostgREST.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenRlsScript}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-emerald-700" />
            <span>Ver Script SQL Hardening RLS</span>
          </button>
        </div>

        {/* Grade de 4 Pilares de Segurança Ativos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-sky-600" />
                <span>Anti Acesso Lateral</span>
              </span>
              <span className="text-[9px] font-mono text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded font-bold">A01:2021</span>
            </div>
            <p className="text-[10.5px] text-slate-600 leading-snug">
              Tokens de sessão HMAC-SHA256 validados em tempo constante com controle de acesso granular RBAC.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Anti Injeção & XSS</span>
              </span>
              <span className="text-[9px] font-mono text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded font-bold">A03:2021</span>
            </div>
            <p className="text-[10.5px] text-slate-600 leading-snug">
              Sanitização recursiva de payloads (tags maliciosas, javascript:, handlers inline e prototype pollution) e consultas parametrizadas.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                <Database className="w-3.5 h-3.5 text-indigo-600" />
                <span>Supabase RLS Ativo</span>
              </span>
              <span className="text-[9px] font-mono text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded font-bold">
                {dbStatus?.security?.totalTables ? `${dbStatus.security.totalTables} tabelas` : '9 tabelas'}
              </span>
            </div>
            <p className="text-[10.5px] text-slate-600 leading-snug">
              FORCE ROW LEVEL SECURITY em todas as tabelas. PostgREST roles (<code>anon</code> e <code>authenticated</code>) sem acesso direto.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                <span>Anti Força Bruta</span>
              </span>
              <span className="text-[9px] font-mono text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded font-bold">A07:2021</span>
            </div>
            <p className="text-[10.5px] text-slate-600 leading-snug">
              Bloqueio temporário de 5 minutos após 5 tentativas incorretas consecutivas e hashing com derivação de chave criptográfica.
            </p>
          </div>
        </div>

        {/* Dica Informativa para Supabase */}
        <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 text-[11px] text-emerald-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              O sistema executa a ativação de RLS automaticamente ao conectar no PostgreSQL. Caso visualize alertas no dashboard do Supabase (ex: <em>"RLS disabled in public tables"</em>), basta executar o script SQL completo no <strong>SQL Editor do Supabase</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenRlsScript}
            className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 underline shrink-0 cursor-pointer"
          >
            Copiar Script SQL
          </button>
        </div>
      </div>

      {/* MODAL DE VISUALIZAÇÃO E CÓPIA DO SCRIPT RLS (SUPABASE) */}
      {rlsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full max-h-[85vh] flex flex-col border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg">
                  <Database className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Script SQL de Hardening RLS (Supabase / PostgreSQL)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Ativação completa de Row Level Security e isolamento de privilégios para todas as 9 tabelas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRlsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 bg-slate-950 font-mono text-[11px] text-emerald-400 leading-relaxed">
              {loadingRlsScript ? (
                <div className="flex items-center justify-center py-12 text-slate-400">
                  <RefreshCw className="w-5 h-5 animate-spin mr-2" />
                  <span>Carregando script SQL de segurança...</span>
                </div>
              ) : (
                <pre className="whitespace-pre-wrap select-all font-mono">
                  {rlsScriptText}
                </pre>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white">
              <span className="text-[11px] text-slate-500">
                Cole este script no <strong>SQL Editor do painel Supabase</strong> e clique em <em>Run</em>.
              </span>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setRlsModalOpen(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={handleCopyRlsScript}
                  disabled={loadingRlsScript || !rlsScriptText}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {copiedScript ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Script Copiado com Sucesso!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copiar Script SQL</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import {
  Terminal as TerminalIcon,
  Send,
  Copy,
  Check,
  RefreshCw,
  Settings,
} from 'lucide-react';
import type { SshConfig } from '../types.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

interface SshTerminalProps {
  sshConfig: SshConfig | null;
  onUpdateConfig: (updated: Partial<SshConfig>) => void;
  onGenerateKeys: () => void;
}

interface TerminalEntry {
  id: string;
  type: 'banner' | 'command' | 'system';
  cwd?: string;
  command?: string;
  output: string;
  timestamp: number;
}

export const SshTerminal: React.FC<SshTerminalProps> = ({
  sshConfig,
  onUpdateConfig,
  onGenerateKeys,
}) => {
  const { tr } = useApp();
  const [activeTab, setActiveTab] = useState<'console' | 'config'>('console');
  const [inputCommand, setInputCommand] = useState('');
  const [currentCwd, setCurrentCwd] = useState('/root');
  const [isExecuting, setIsExecuting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [editPort, setEditPort] = useState<number>(sshConfig?.port || 22);
  const [permitRoot, setPermitRoot] = useState<boolean>(sshConfig?.permitRootLogin ?? true);
  const [pwdAuth, setPwdAuth] = useState<boolean>(sshConfig?.passwordAuthentication ?? true);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [commandHistoryList, setCommandHistoryList] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  const hostLabel = sshConfig?.host || 'localhost';
  const userLabel = sshConfig?.username || 'root';
  const portLabel = sshConfig?.port || 22;

  const [entries, setEntries] = useState<TerminalEntry[]>([
    {
      id: 'banner-1',
      type: 'banner',
      output: `VPS Sentinel Interactive Shell\nConnected to session with persistent working directory (cwd). Type 'help' or any bash command.`,
      timestamp: Date.now() - 60000,
    },
  ]);

  const terminalEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sshConfig) {
      setEditPort(sshConfig.port);
      setPermitRoot(sshConfig.permitRootLogin);
      setPwdAuth(sshConfig.passwordAuthentication);
    }
  }, [sshConfig]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries]);

  const handleCopy = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const executeCommand = async (cmdToRun?: string) => {
    const command = (cmdToRun !== undefined ? cmdToRun : inputCommand).trim();
    if (!command || isExecuting) return;

    if (command === 'clear') {
      setEntries([]);
      setInputCommand('');
      setHistoryIndex(-1);
      return;
    }

    setCommandHistoryList((prev) => [...prev, command]);
    setHistoryIndex(-1);
    setIsExecuting(true);

    const promptCwd = currentCwd === '/root' ? '~' : currentCwd;

    try {
      const res = await apiFetch('/api/vps/ssh/exec-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, cwd: currentCwd }),
      });
      const data = await res.json();

      const outputText =
        data.output !== undefined && data.output !== null
          ? data.output
          : data.error
          ? `bash: ${data.error}`
          : '';

      setEntries((prev) => [
        ...prev,
        {
          id: `cmd-${Date.now()}`,
          type: 'command',
          cwd: promptCwd,
          command,
          output: outputText,
          timestamp: Date.now(),
        },
      ]);

      if (data.cwd) {
        setCurrentCwd(data.cwd);
      }
      setInputCommand('');
    } catch (err: any) {
      setEntries((prev) => [
        ...prev,
        {
          id: `cmd-${Date.now()}`,
          type: 'command',
          cwd: promptCwd,
          command,
          output: `bash: connection error (${err?.message || 'reset'})`,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsExecuting(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeCommand();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (commandHistoryList.length === 0) return;
      const nextIndex = historyIndex === -1 ? commandHistoryList.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIndex);
      setInputCommand(commandHistoryList[nextIndex]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex === -1) return;
      const nextIndex = historyIndex + 1;
      if (nextIndex >= commandHistoryList.length) {
        setHistoryIndex(-1);
        setInputCommand('');
      } else {
        setHistoryIndex(nextIndex);
        setInputCommand(commandHistoryList[nextIndex]);
      }
    }
  };

  const handleSaveSshSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig({
      port: editPort,
      permitRootLogin: permitRoot,
      passwordAuthentication: pwdAuth,
    });
    setSaveSuccess(tr('Настройки /etc/ssh/sshd_config сохранены и применены', 'SSH daemon settings saved and applied'));
    setTimeout(() => setSaveSuccess(null), 4000);
  };

  const displayPrompt = `${userLabel}@${hostLabel}:${currentCwd === '/root' ? '~' : currentCwd}# `;

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="p-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <TerminalIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Интерактивная SSH-консоль', 'Interactive SSH Console')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {userLabel}@{hostLabel}:{portLabel} · {tr('Каталог:', 'CWD:')} {currentCwd}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy(`ssh ${userLabel}@${hostLabel} -p ${portLabel}`, 'cmd')}
              className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedField === 'cmd' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
              <span className="font-mono">ssh {userLabel}@{hostLabel}</span>
            </button>

            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveTab('console')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'console'
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tr('Терминал', 'Terminal')}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('config')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'config'
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tr('Настройки SSHD', 'SSHD Config')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {activeTab === 'console' ? (
        <div className="space-y-2.5">
          {/* Quick commands */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400 mr-1">{tr('Быстрые команды:', 'Quick commands:')}</span>
            {['ls -la', 'cd /var/www', 'cd ~', 'pm2 status', 'ss -tulpn', 'free -h', 'df -h', 'uname -a', 'clear'].map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => executeCommand(cmd)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 font-mono text-[11px] transition-colors cursor-pointer"
              >
                {cmd}
              </button>
            ))}
          </div>

          {/* Terminal Window (intentionally dark shell canvas) */}
          <div
            onClick={() => inputRef.current?.focus()}
            className="w-full h-[520px] rounded-xl bg-[#0B0F17] border border-slate-200 dark:border-slate-800 p-4 flex flex-col font-mono text-xs overflow-hidden cursor-text"
          >
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-slate-200">
              {entries.map((entry) => (
                <div key={entry.id} className="space-y-1">
                  {entry.type === 'command' && (
                    <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                      <span>{userLabel}@{hostLabel}:{entry.cwd}#</span>
                      <span className="text-slate-100">{entry.command}</span>
                    </div>
                  )}
                  <div
                    className={`whitespace-pre-wrap leading-relaxed ${
                      entry.type === 'banner'
                        ? 'text-slate-400 text-[11px]'
                        : 'text-slate-300 text-xs pl-2.5 border-l border-slate-700'
                    }`}
                  >
                    {entry.output}
                  </div>
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>

            <div className="mt-2 pt-2.5 border-t border-slate-800 flex items-center gap-2">
              <span className="text-emerald-400 font-semibold whitespace-nowrap">{displayPrompt}</span>
              <input
                ref={inputRef}
                type="text"
                value={inputCommand}
                onChange={(e) => setInputCommand(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isExecuting}
                autoFocus
                placeholder={tr('Введите bash-команду...', 'Enter a bash command...')}
                className="flex-1 bg-transparent text-slate-100 text-xs focus:outline-none placeholder:text-slate-600 caret-emerald-400"
              />
              <button
                type="button"
                onClick={() => executeCommand()}
                disabled={isExecuting || !inputCommand.trim()}
                className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-30 text-emerald-400 transition-colors cursor-pointer"
                title={tr('Выполнить', 'Run')}
              >
                <Send className={`w-4 h-4 ${isExecuting ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {tr('Конфигурация SSH Daemon (/etc/ssh/sshd_config)', 'SSH Daemon Configuration (/etc/ssh/sshd_config)')}
            </h3>
            {saveSuccess && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                <Check className="w-3.5 h-3.5" />
                {saveSuccess}
              </span>
            )}
          </div>

          <form onSubmit={handleSaveSshSettings} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Порт SSH', 'SSH Port')}
              </label>
              <input
                type="number"
                value={editPort}
                onChange={(e) => setEditPort(Number(e.target.value))}
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                PermitRootLogin
              </label>
              <select
                value={permitRoot ? 'yes' : 'no'}
                onChange={(e) => setPermitRoot(e.target.value === 'yes')}
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="yes">{tr('Да (разрешён вход root)', 'Yes (allow root login)')}</option>
                <option value="no">{tr('Нет (отключён)', 'No (disabled)')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                PasswordAuthentication
              </label>
              <select
                value={pwdAuth ? 'yes' : 'no'}
                onChange={(e) => setPwdAuth(e.target.value === 'yes')}
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="yes">{tr('Да (пароль и ключи)', 'Yes (password + keys)')}</option>
                <option value="no">{tr('Только SSH ключи (Ed25519)', 'SSH keys only (Ed25519)')}</option>
              </select>
            </div>

            <div className="md:col-span-3 flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {tr('Применить настройки', 'Apply Settings')}
              </button>
            </div>
          </form>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {tr('Публичный ключ хоста (Ed25519)', 'Host Public Key (Ed25519)')}
                </span>
                <button
                  type="button"
                  onClick={onGenerateKeys}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{tr('Перегенерировать пару ключей', 'Rotate Host Keys')}</span>
                </button>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-700 dark:text-slate-300 font-mono break-all flex items-center justify-between gap-2">
                <span>{sshConfig?.publicKeyEd25519}</span>
                <button
                  type="button"
                  onClick={() => handleCopy(sshConfig?.publicKeyEd25519 || '', 'pubkey')}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                >
                  {copiedField === 'pubkey' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                {tr('Активные SSH-сессии', 'Active SSH Sessions')}
              </h4>
              <div className="space-y-2">
                {sshConfig?.activeSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">{sess.user}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">{sess.tty}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-blue-600 dark:text-blue-400">{sess.clientIp}</span>
                    </div>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      {tr('Активно', 'Active')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

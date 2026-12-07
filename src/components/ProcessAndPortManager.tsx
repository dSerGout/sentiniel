import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  Activity,
  Radio,
  Power,
  RotateCw,
  Trash2,
  Play,
  Square,
  FileText,
  Plus,
  Search,
  Layers,
  X,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import type { SystemProcess, NetworkPortUsage, Pm2Process } from '../types.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

export const ProcessAndPortManager: React.FC = () => {
  const { tr } = useApp();
  const [activeTab, setActiveTab] = useState<'system' | 'pm2'>('system');
  const [processes, setProcesses] = useState<SystemProcess[]>([]);
  const [ports, setPorts] = useState<NetworkPortUsage[]>([]);
  const [pm2List, setPm2List] = useState<Pm2Process[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [filterText, setFilterText] = useState<string>('');
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [activeLogs, setActiveLogs] = useState<{ name: string; logs: string } | null>(null);
  const [showAddPm2, setShowAddPm2] = useState<boolean>(false);
  const [newPm2Name, setNewPm2Name] = useState<string>('');
  const [newPm2Script, setNewPm2Script] = useState<string>('');
  const [newPm2Mode, setNewPm2Mode] = useState<'fork' | 'cluster'>('fork');
  const [confirmKillPid, setConfirmKillPid] = useState<number | null>(null);

  const notify = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [procRes, pm2Res] = await Promise.all([
        apiFetch('/api/vps/processes'),
        apiFetch('/api/vps/pm2'),
      ]);

      const procData = await procRes.json();
      const pm2Data = await pm2Res.json();

      if (procData.processes) setProcesses(procData.processes);
      if (procData.ports) setPorts(procData.ports);
      if (pm2Data.processes) setPm2List(pm2Data.processes);
    } catch {
      notify('error', tr('Не удалось загрузить процессы и порты', 'Failed to load processes and ports'));
    } finally {
      setIsLoading(false);
    }
  }, [tr]);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 6000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleKillProcess = async (pid: number) => {
    setConfirmKillPid(null);
    try {
      const res = await apiFetch('/api/vps/processes/kill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pid }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message);
        loadData();
      } else {
        notify('error', data.message || tr('Ошибка завершения процесса', 'Failed to terminate process'));
      }
    } catch {
      notify('error', tr('Ошибка выполнения kill', 'Failed to execute kill'));
    }
  };

  const handleRestartProcess = async (pid: number) => {
    try {
      const res = await apiFetch('/api/vps/processes/restart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pid }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message);
        loadData();
      } else {
        notify('error', data.message || tr('Ошибка перезапуска', 'Restart failed'));
      }
    } catch {
      notify('error', tr('Ошибка перезапуска процесса', 'Process restart error'));
    }
  };

  const handlePm2Action = async (id: number, action: 'restart' | 'stop' | 'start' | 'delete') => {
    try {
      const res = await apiFetch(`/api/vps/pm2/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message);
        loadData();
      } else {
        notify('error', data.message || tr('Ошибка PM2', 'PM2 action failed'));
      }
    } catch {
      notify('error', tr('Ошибка действия PM2', 'PM2 request failed'));
    }
  };

  const handleViewPm2Logs = async (proc: Pm2Process) => {
    try {
      const res = await apiFetch(`/api/vps/pm2/${proc.id}/logs`);
      const data = await res.json();
      setActiveLogs({ name: proc.name, logs: data.logs || tr('Логи отсутствуют', 'No logs available') });
    } catch {
      notify('error', tr('Ошибка получения логов PM2', 'Failed to fetch PM2 logs'));
    }
  };

  const handleAddPm2Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPm2Name.trim() || !newPm2Script.trim()) return;

    try {
      const res = await apiFetch('/api/vps/pm2/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newPm2Name.trim(),
          script: newPm2Script.trim(),
          mode: newPm2Mode,
        }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', `${tr('Приложение запущено:', 'Started via PM2:')} ${newPm2Name}`);
        setShowAddPm2(false);
        setNewPm2Name('');
        setNewPm2Script('');
        loadData();
      } else {
        notify('error', data.error || tr('Ошибка запуска', 'Start failed'));
      }
    } catch {
      notify('error', tr('Сетевая ошибка PM2', 'PM2 network error'));
    }
  };

  const filteredProcesses = processes.filter(
    (p) =>
      p.name.toLowerCase().includes(filterText.toLowerCase()) ||
      p.command.toLowerCase().includes(filterText.toLowerCase()) ||
      p.pid.toString().includes(filterText) ||
      p.user.toLowerCase().includes(filterText.toLowerCase())
  );

  const filteredPorts = ports.filter(
    (p) =>
      p.port.toString().includes(filterText) ||
      p.processName.toLowerCase().includes(filterText.toLowerCase()) ||
      p.serviceDescription.toLowerCase().includes(filterText.toLowerCase()) ||
      p.localAddress.includes(filterText)
  );

  return (
    <div className="space-y-5">
      {notification && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{notification.message}</span>
          <button onClick={() => setNotification(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-tabs & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#111827] p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'system'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{tr('Процессы и порты', 'Processes & Ports')} ({processes.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pm2')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'pm2'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>PM2 ({pm2List.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:flex-none">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={tr('Фильтр по PID, порту, имени...', 'Filter PID, port, name...')}
              className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 w-full sm:w-60"
            />
          </div>
          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title={tr('Обновить', 'Refresh')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {activeTab === 'system' ? (
        <div className="space-y-5">
          {/* Open Ports */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Открытые сетевые порты (ss -tulpn)', 'Listening Network Ports (ss -tulpn)')}
                </h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {ports.length} {tr('активных', 'active')}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">{tr('Порт', 'Port')}</th>
                    <th className="py-2.5 px-4 font-medium">{tr('Адрес', 'Bind Address')}</th>
                    <th className="py-2.5 px-4 font-medium">{tr('Статус', 'State')}</th>
                    <th className="py-2.5 px-4 font-medium">{tr('Процесс', 'Process')}</th>
                    <th className="py-2.5 px-4 font-medium">{tr('Сервис', 'Service')}</th>
                    <th className="py-2.5 px-4 font-medium text-right">{tr('Действия', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredPorts.map((pt) => (
                    <tr key={`${pt.protocol}-${pt.port}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">
                        <span className="text-slate-500 dark:text-slate-400 mr-1.5">{pt.protocol.toUpperCase()}</span>
                        <span className="text-blue-600 dark:text-blue-400">:{pt.port}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300">{pt.localAddress}</td>
                      <td className="py-2.5 px-4 font-mono text-emerald-600 dark:text-emerald-400 font-medium">{pt.state}</td>
                      <td className="py-2.5 px-4">
                        <span className="font-medium text-slate-900 dark:text-white">{pt.processName}</span>{' '}
                        <span className="text-slate-400 font-mono">(PID {pt.pid})</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">{pt.serviceDescription}</td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRestartProcess(pt.pid)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                            title={tr('Перезапустить', 'Restart')}
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmKillPid(pt.pid)}
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            title={tr('Завершить (kill -9)', 'Terminate (kill -9)')}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Processes */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Системные процессы (ps aux)', 'System Processes (ps aux)')}
                </h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {filteredProcesses.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">PID</th>
                    <th className="py-2.5 px-4 font-medium">{tr('Пользователь', 'User')}</th>
                    <th className="py-2.5 px-4 font-medium">CPU</th>
                    <th className="py-2.5 px-4 font-medium">RAM</th>
                    <th className="py-2.5 px-4 font-medium">{tr('Аптайм', 'Uptime')}</th>
                    <th className="py-2.5 px-4 font-medium">{tr('Команда', 'Command')}</th>
                    <th className="py-2.5 px-4 font-medium text-right">{tr('Действия', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredProcesses.map((proc) => (
                    <tr key={proc.pid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                        {proc.pid}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">{proc.user}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {proc.cpuPercent}%
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {proc.memoryMb.toFixed(1)} MB ({proc.memoryPercent}%)
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">{proc.uptime}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-white">{proc.name}</div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-md" title={proc.command}>
                          {proc.command}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleRestartProcess(proc.pid)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 cursor-pointer"
                            title={tr('Перезапустить', 'Restart')}
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmKillPid(proc.pid)}
                            disabled={proc.pid === 1}
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-30 text-slate-500 hover:text-rose-600 cursor-pointer"
                            title={tr('Завершить', 'Terminate')}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* PM2 Manager */
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Менеджер процессов PM2', 'PM2 Process Manager')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr('Управление Node.js сервисами, рестарты и просмотр журналов', 'Manage Node.js services, clusters, and live logs')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddPm2(true)}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('Запустить скрипт', 'Launch Script')}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">ID</th>
                  <th className="py-2.5 px-4 font-medium">{tr('Приложение', 'Application')}</th>
                  <th className="py-2.5 px-4 font-medium">{tr('Режим', 'Mode')}</th>
                  <th className="py-2.5 px-4 font-medium">{tr('Статус', 'Status')}</th>
                  <th className="py-2.5 px-4 font-medium">{tr('Рестарты', 'Restarts')}</th>
                  <th className="py-2.5 px-4 font-medium">CPU</th>
                  <th className="py-2.5 px-4 font-medium">RAM</th>
                  <th className="py-2.5 px-4 font-medium">{tr('Аптайм', 'Uptime')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{tr('Управление', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {pm2List.map((proc) => (
                  <tr key={proc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono text-slate-500">{proc.id}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {proc.name} <span className="text-xs font-normal text-slate-400">· Node {proc.nodeVersion}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate max-w-sm">{proc.script}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {proc.mode} ({proc.instances})
                    </td>
                    <td className="py-3 px-4 font-medium">
                      <span
                        className={
                          proc.status === 'online'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : proc.status === 'stopped'
                            ? 'text-slate-500'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {proc.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">{proc.restarts}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">{proc.cpu}%</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {proc.memoryMb.toFixed(1)} MB
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500">{proc.uptime}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {proc.status === 'online' ? (
                          <button
                            type="button"
                            onClick={() => handlePm2Action(proc.id, 'stop')}
                            className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-500/10 text-slate-500 hover:text-amber-600 cursor-pointer"
                            title="pm2 stop"
                          >
                            <Square className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handlePm2Action(proc.id, 'start')}
                            className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-500/10 text-slate-500 hover:text-emerald-600 cursor-pointer"
                            title="pm2 start"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePm2Action(proc.id, 'restart')}
                          className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-500/10 text-slate-500 hover:text-blue-600 cursor-pointer"
                          title="pm2 restart"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleViewPm2Logs(proc)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          title="pm2 logs"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePm2Action(proc.id, 'delete')}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 text-slate-500 hover:text-rose-600 cursor-pointer"
                          title="pm2 delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Kill Confirm Modal */}
      {confirmKillPid !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr('Завершить процесс?', 'Terminate Process?')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                `Отправить сигнал SIGKILL (kill -9) процессу PID ${confirmKillPid}?`,
                `Send SIGKILL (kill -9) to process PID ${confirmKillPid}?`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmKillPid(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {tr('Отмена', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleKillProcess(confirmKillPid)}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {tr('Завершить', 'Terminate')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logs Modal */}
      {activeLogs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl h-[70vh] bg-[#0B0F17] border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="bg-[#111827] border-b border-slate-800 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-200 font-semibold">
                <Terminal className="w-4 h-4 text-blue-400" />
                <span>PM2 Logs: {activeLogs.name}</span>
              </div>
              <button
                onClick={() => setActiveLogs(null)}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 p-4 overflow-y-auto text-xs text-slate-300 whitespace-pre-wrap font-mono leading-relaxed">
              {activeLogs.logs}
            </div>
          </div>
        </div>
      )}

      {/* Add PM2 Modal */}
      {showAddPm2 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {tr('Запустить приложение в PM2', 'Launch PM2 Application')}
            </h3>
            <form onSubmit={handleAddPm2Submit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Имя процесса (--name)', 'Process Name (--name)')}
                </label>
                <input
                  type="text"
                  value={newPm2Name}
                  onChange={(e) => setNewPm2Name(e.target.value)}
                  placeholder="backend-api"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Путь к скрипту', 'Script Path')}
                </label>
                <input
                  type="text"
                  value={newPm2Script}
                  onChange={(e) => setNewPm2Script(e.target.value)}
                  placeholder="/var/www/app/index.js"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Режим запуска', 'Execution Mode')}
                </label>
                <select
                  value={newPm2Mode}
                  onChange={(e) => setNewPm2Mode(e.target.value as 'fork' | 'cluster')}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="fork">Fork ({tr('Один процесс', 'Single instance')})</option>
                  <option value="cluster">Cluster ({tr('Все ядра CPU', 'All CPU cores')})</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddPm2(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {tr('Запустить', 'Start')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  Calendar,
  Play,
  Trash2,
  Plus,
  CheckCircle2,
  RefreshCw,
  Terminal,
  ToggleLeft,
  ToggleRight,
  X,
} from 'lucide-react';
import type { CronJob } from '../types.ts';
import { formatDateTime } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

export const CronManager: React.FC = () => {
  const { tr } = useApp();
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [newSchedule, setNewSchedule] = useState<string>('0 3 * * *');
  const [newHumanSchedule, setNewHumanSchedule] = useState<string>('03:00 daily');
  const [newCommand, setNewCommand] = useState<string>('');
  const [newComment, setNewComment] = useState<string>('');
  const [testResult, setTestResult] = useState<{ job: CronJob; output: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const presets = [
    { label: tr('Каждые 5 минут', 'Every 5 minutes'), schedule: '*/5 * * * *' },
    { label: tr('Каждый час', 'Hourly'), schedule: '0 * * * *' },
    { label: tr('Ежедневно в 03:00', 'Daily at 03:00'), schedule: '0 3 * * *' },
    { label: tr('Раз в неделю (Вс)', 'Weekly (Sun 04:00)'), schedule: '0 4 * * 0' },
  ];

  const notify = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadJobs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiFetch('/api/vps/cron');
      const data = await res.json();
      if (data.jobs) setJobs(data.jobs);
    } catch {
      notify('error', tr('Не удалось загрузить CRON задачи', 'Failed to load CRON jobs'));
    } finally {
      setIsLoading(false);
    }
  }, [tr]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleToggle = async (id: string) => {
    try {
      const res = await apiFetch(`/api/vps/cron/${id}/toggle`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        notify('success', tr('Статус задачи обновлён', 'Job status updated'));
        loadJobs();
      }
    } catch {
      notify('error', tr('Ошибка переключения статуса', 'Toggle failed'));
    }
  };

  const handleRunNow = async (job: CronJob) => {
    try {
      const res = await apiFetch(`/api/vps/cron/${job.id}/run`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setTestResult({ job, output: data.output });
        loadJobs();
      } else {
        notify('error', data.message || tr('Ошибка запуска', 'Execution failed'));
      }
    } catch {
      notify('error', tr('Ошибка соединения', 'Connection error'));
    }
  };

  const handleDelete = async (id: string) => {
    setConfirmDeleteId(null);
    try {
      const res = await apiFetch(`/api/vps/cron/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        notify('success', tr('Задача удалена', 'Cron job deleted'));
        loadJobs();
      }
    } catch {
      notify('error', tr('Ошибка удаления', 'Delete failed'));
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSchedule.trim() || !newCommand.trim()) return;
    try {
      const res = await apiFetch('/api/vps/cron/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schedule: newSchedule.trim(),
          command: newCommand.trim(),
          comment: newComment.trim(),
          humanSchedule: newHumanSchedule.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', tr('Задача добавлена в crontab', 'Cron job added'));
        setShowAddModal(false);
        setNewCommand('');
        setNewComment('');
        loadJobs();
      } else {
        notify('error', data.error || tr('Ошибка добавления', 'Add failed'));
      }
    } catch {
      notify('error', tr('Сетевая ошибка', 'Network error'));
    }
  };

  return (
    <div className="space-y-4">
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

      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Планировщик задач CRON (/etc/crontab)', 'CRON Task Scheduler (/etc/crontab)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr('Всего задач:', 'Scheduled jobs:')} <span className="font-mono">{jobs.length}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadJobs}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title={tr('Обновить', 'Refresh')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('Создать задачу', 'New Job')}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium w-16">{tr('Вкл', 'On')}</th>
                <th className="py-2.5 px-4 font-medium w-36">{tr('Расписание', 'Expression')}</th>
                <th className="py-2.5 px-4 font-medium w-44">{tr('Период', 'Interval')}</th>
                <th className="py-2.5 px-4 font-medium">{tr('Команда', 'Command')}</th>
                <th className="py-2.5 px-4 font-medium w-40">{tr('Описание', 'Description')}</th>
                <th className="py-2.5 px-4 font-medium w-40">{tr('Последний запуск', 'Last Run')}</th>
                <th className="py-2.5 px-4 font-medium w-28 text-right">{tr('Действия', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => handleToggle(job.id)}
                      className="cursor-pointer"
                    >
                      {job.enabled ? (
                        <ToggleRight className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <ToggleLeft className="w-6 h-6 text-slate-400" />
                      )}
                    </button>
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {job.schedule}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {job.humanSchedule || job.schedule}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-800 dark:text-slate-200 max-w-md truncate">
                    {job.command}
                  </td>
                  <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{job.comment || '—'}</td>
                  <td className="py-3 px-4">
                    {job.lastRun ? (
                      <div>
                        <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>OK (0)</span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">{formatDateTime(job.lastRun)}</span>
                      </div>
                    ) : (
                      <span className="text-slate-400">{tr('Ожидание', 'Pending')}</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => handleRunNow(job)}
                        className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-500/10 text-slate-500 hover:text-emerald-600 cursor-pointer"
                        title={tr('Выполнить сейчас', 'Run now')}
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(job.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 text-slate-500 hover:text-rose-600 cursor-pointer"
                        title={tr('Удалить', 'Delete')}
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

      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr('Удалить CRON задачу?', 'Delete Cron Job?')}
            </h3>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {tr('Отмена', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDeleteId)}
                className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                {tr('Удалить', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {testResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl bg-[#0B0F17] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-[#111827] border-b border-slate-800 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-200 font-semibold">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <span>{testResult.job.comment || testResult.job.command}</span>
              </div>
              <button onClick={() => setTestResult(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-xs font-mono text-emerald-400 whitespace-pre-wrap max-h-96 overflow-y-auto">
              {testResult.output}
            </div>
          </div>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {tr('Новая задача CRON', 'New CRON Job')}
            </h3>
            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {presets.map((p) => (
                  <button
                    key={p.schedule}
                    type="button"
                    onClick={() => {
                      setNewSchedule(p.schedule);
                      setNewHumanSchedule(p.label);
                    }}
                    className={`text-left px-3 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                      newSchedule === p.schedule
                        ? 'bg-blue-50 dark:bg-blue-500/10 border-blue-500 text-blue-700 dark:text-blue-300'
                        : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-medium">{p.label}</div>
                    <div className="text-[11px] font-mono text-slate-400">{p.schedule}</div>
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Выражение Cron', 'Cron Expression')}
                </label>
                <input
                  type="text"
                  value={newSchedule}
                  onChange={(e) => setNewSchedule(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Команда bash', 'Bash Command')}
                </label>
                <input
                  type="text"
                  value={newCommand}
                  onChange={(e) => setNewCommand(e.target.value)}
                  placeholder="/usr/bin/certbot renew --quiet"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Описание', 'Comment')}
                </label>
                <input
                  type="text"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                  {tr('Добавить', 'Add Job')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import {
  Calendar,
  HardDrive,
  Cloud,
  Server,
  Plus,
  Trash2,
  RotateCcw,
  CheckCircle2,
  Clock,
  FileArchive,
  Save,
  Loader2,
  Copy,
  Check,
} from 'lucide-react';
import type { BackupItem, BackupScheduleConfig } from '../types.ts';
import { formatBytes, formatDateTime } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';

interface BackupManagerProps {
  backups: BackupItem[];
  schedule: BackupScheduleConfig | null;
  onUpdateSchedule: (newSchedule: Partial<BackupScheduleConfig>) => Promise<void>;
  onCreateBackup: (type: BackupItem['type'], destination: BackupItem['storageLocation']) => Promise<void>;
  onDeleteBackup: (id: string) => Promise<void>;
  onRestoreBackup: (id: string) => Promise<void>;
}

export const BackupManager: React.FC<BackupManagerProps> = ({
  backups,
  schedule,
  onUpdateSchedule,
  onCreateBackup,
  onDeleteBackup,
  onRestoreBackup,
}) => {
  const { tr } = useApp();
  const [enabled, setEnabled] = useState(schedule?.enabled ?? true);
  const [frequency, setFrequency] = useState<BackupScheduleConfig['frequency']>(
    schedule?.frequency || 'daily_night'
  );
  const [target, setTarget] = useState<BackupScheduleConfig['target']>(
    schedule?.target || 'full_snapshot'
  );
  const [destination, setDestination] = useState<BackupScheduleConfig['destination']>(
    schedule?.destination || 'local_nvme'
  );
  const [retentionCount, setRetentionCount] = useState(schedule?.retentionCount || 7);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [manualType, setManualType] = useState<BackupItem['type']>('full_snapshot');
  const [manualDest, setManualDest] = useState<BackupItem['storageLocation']>('local_nvme');

  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSchedule(true);
    try {
      await onUpdateSchedule({
        enabled,
        frequency,
        target,
        destination,
        retentionCount,
      });
      setNotification(tr('Расписание автоматических бэкапов сохранено.', 'Automated backup schedule saved.'));
      setTimeout(() => setNotification(null), 4000);
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleManualCreate = async () => {
    setIsCreating(true);
    try {
      await onCreateBackup(manualType, manualDest);
      setNotification(tr('Резервная копия успешно создана и проверена.', 'Snapshot created and integrity-checked.'));
      setTimeout(() => setNotification(null), 4000);
    } finally {
      setIsCreating(false);
    }
  };

  const handleRestore = async (id: string, name: string) => {
    try {
      await onRestoreBackup(id);
      setNotification(
        tr(
          `Проверка восстановления архива «${name}» завершена успешно.`,
          `Verification restore of "${name}" completed cleanly.`
        )
      );
      setTimeout(() => setNotification(null), 5000);
    } catch {
      setNotification(tr('Ошибка восстановления архива', 'Backup restore verification failed'));
    }
  };

  const handleCopyHash = (hash: string, id: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 1500);
  };

  const totalBackupBytes = backups.reduce((sum, b) => sum + b.sizeBytes, 0);

  const getTargetBadge = (type: BackupItem['type']) => {
    switch (type) {
      case 'full_snapshot':
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
            {tr('Полный снимок', 'Full Snapshot')}
          </span>
        );
      case 'databases':
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
            {tr('Базы данных', 'Databases')}
          </span>
        );
      case 'web_files':
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
            {tr('Веб-файлы', 'Web Files')}
          </span>
        );
      case 'system_configs':
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
            {tr('Конфиги /etc', 'Configs /etc')}
          </span>
        );
    }
  };

  const getDestinationLabel = (dest: BackupItem['storageLocation']) => {
    switch (dest) {
      case 'local_nvme':
        return (
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <HardDrive className="w-3.5 h-3.5 text-slate-400" />
            {tr('Локальный NVMe', 'Local NVMe')}
          </span>
        );
      case 's3_cloud':
        return (
          <span className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
            <Cloud className="w-3.5 h-3.5" />
            {tr('Облако S3', 'S3 Cloud')}
          </span>
        );
      case 'remote_sftp':
        return (
          <span className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
            <Server className="w-3.5 h-3.5" />
            {tr('Удалённый SFTP', 'Remote SFTP')}
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {notification && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-medium">{notification}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            {tr('Закрыть', 'Dismiss')}
          </button>
        </div>
      )}

      {/* Schedule Config */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                {tr('Расписание автоматических снимков', 'Automated Backup Schedule')}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Настройте периодичность, целевое хранилище и политику ротации архивов.',
                'Configure snapshot cadence, target storage, and archive retention depth.'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400">{tr('Авто-бэкап:', 'Scheduler:')}</span>
            <button
              type="button"
              onClick={() => setEnabled(!enabled)}
              className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full transition-colors ${
                enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition mt-0.5 ml-0.5 ${
                  enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
            <span className={`font-semibold ${enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
              {enabled ? tr('Активен', 'Active') : tr('Пауза', 'Paused')}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveSchedule} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Периодичность', 'Frequency')}
            </label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as BackupScheduleConfig['frequency'])}
              className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="every_6h">{tr('Каждые 6 часов', 'Every 6 hours')}</option>
              <option value="daily_night">{tr('Ежедневно ночью (03:00 UTC)', 'Daily (03:00 UTC)')}</option>
              <option value="weekly_sunday">{tr('Еженедельно (Вс)', 'Weekly (Sunday)')}</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Объект копирования', 'Target')}
            </label>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as BackupScheduleConfig['target'])}
              className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="full_snapshot">{tr('Полный снимок системы', 'Full System Snapshot')}</option>
              <option value="databases">{tr('Дампы БД (PostgreSQL/MySQL)', 'Database Dumps')}</option>
              <option value="web_files">{tr('Веб-каталоги (/var/www)', 'Web Directories (/var/www)')}</option>
              <option value="system_configs">{tr('Конфигурации (/etc)', 'System Configs (/etc)')}</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Хранилище', 'Destination')}
            </label>
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value as BackupScheduleConfig['destination'])}
              className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="local_nvme">{tr('Локальный NVMe диск', 'Local NVMe Volume')}</option>
              <option value="s3_cloud">{tr('Внешнее S3 облако', 'S3 Cloud Bucket')}</option>
              <option value="remote_sftp">{tr('Удалённый сервер SFTP', 'Remote SFTP Server')}</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Хранить копий (ротация)', 'Retention Count')}
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                max="30"
                value={retentionCount}
                onChange={(e) => setRetentionCount(parseInt(e.target.value, 10) || 7)}
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={isSavingSchedule}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {isSavingSchedule ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{tr('Сохранить', 'Save')}</span>
              </button>
            </div>
          </div>
        </form>

        {schedule && (
          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>{tr('Следующий запуск:', 'Next run:')}</span>
              <span className="text-slate-800 dark:text-slate-200 font-medium tabular-nums">
                {formatDateTime(schedule.nextRunTimestamp)}
              </span>
            </div>
            <div>
              <span>{tr('Последний снимок:', 'Last run:')}</span>{' '}
              <span className="text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                {formatDateTime(schedule.lastRunTimestamp)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Manual snapshot */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                {tr('Ручное создание резервной копии', 'Manual Snapshot Creation')}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Создайте мгновенный снимок перед обновлением пакетов или изменением конфигурации.',
                'Create an instant snapshot before system upgrades or configuration changes.'
              )}
            </p>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tr('Архивов:', 'Archives:')}{' '}
            <strong className="text-slate-900 dark:text-white">{backups.length}</strong> ·{' '}
            {tr('Занято:', 'Used:')}{' '}
            <strong className="text-blue-600 dark:text-blue-400">{formatBytes(totalBackupBytes)}</strong>
          </div>
        </div>

        <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 text-xs">
          <select
            value={manualType}
            onChange={(e) => setManualType(e.target.value as BackupItem['type'])}
            className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none flex-1"
          >
            <option value="full_snapshot">{tr('Полный образ системы (NVMe Snapshot)', 'Full System Snapshot')}</option>
            <option value="databases">{tr('Базы данных (PostgreSQL / MySQL)', 'Databases')}</option>
            <option value="web_files">{tr('Веб-приложения (/var/www)', 'Web Apps (/var/www)')}</option>
            <option value="system_configs">{tr('Системные конфиги (/etc)', 'System Configs (/etc)')}</option>
          </select>

          <select
            value={manualDest}
            onChange={(e) => setManualDest(e.target.value as BackupItem['storageLocation'])}
            className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none w-full sm:w-64"
          >
            <option value="local_nvme">{tr('Локальный NVMe', 'Local NVMe')}</option>
            <option value="s3_cloud">{tr('Облачное хранилище S3', 'S3 Cloud Bucket')}</option>
            <option value="remote_sftp">{tr('Удалённый сервер SFTP', 'Remote SFTP Server')}</option>
          </select>

          <button
            type="button"
            onClick={handleManualCreate}
            disabled={isCreating}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>{isCreating ? tr('Создание...', 'Creating...') : tr('Создать снимок', 'Create Snapshot')}</span>
          </button>
        </div>
      </div>

      {/* Backups table */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="p-3.5 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <FileArchive className="w-4 h-4 text-slate-500" />
            {tr(`Каталог резервных копий (${backups.length})`, `Saved Snapshots (${backups.length})`)}
          </h4>
          <span className="text-[11px] text-slate-500 font-medium">SHA-256 Verified</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">{tr('Имя архива', 'Archive Name')}</th>
                <th className="py-2.5 px-4">{tr('Тип', 'Type')}</th>
                <th className="py-2.5 px-4">{tr('Размер', 'Size')}</th>
                <th className="py-2.5 px-4">{tr('Хранилище', 'Location')}</th>
                <th className="py-2.5 px-4">{tr('Создан', 'Created')}</th>
                <th className="py-2.5 px-4">SHA-256</th>
                <th className="py-2.5 px-4 text-right">{tr('Действия', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {backups.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[210px]" title={b.name}>
                      {b.name}
                    </div>
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap">{getTargetBadge(b.type)}</td>

                  <td className="py-2.5 px-4 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-300 tabular-nums font-mono">
                    {formatBytes(b.sizeBytes)}
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap">{getDestinationLabel(b.storageLocation)}</td>

                  <td className="py-2.5 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDateTime(b.createdAt)}
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 text-slate-500 font-mono">
                      <span>{b.checksum.slice(0, 14)}...</span>
                      <button
                        type="button"
                        onClick={() => handleCopyHash(b.checksum, b.id)}
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        title={tr('Копировать SHA-256', 'Copy SHA-256')}
                      >
                        {copiedHashId === b.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </td>

                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRestore(b.id, b.name)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{tr('Восстановить', 'Restore')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteBackup(b.id)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 transition-colors cursor-pointer"
                        title={tr('Удалить архив', 'Delete snapshot')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {backups.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-500">
                    {tr('Резервные копии отсутствуют', 'No backup snapshots found')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

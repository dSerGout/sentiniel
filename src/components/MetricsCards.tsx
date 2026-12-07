import React from 'react';
import {
  Cpu,
  Server,
  HardDrive,
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Layers,
  Clock,
} from 'lucide-react';
import type { SystemMetrics } from '../types.ts';
import { formatBytes, formatBps, formatUptime } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';

interface MetricsCardsProps {
  metrics: SystemMetrics | null;
  onOpenServicesModal: () => void;
}

export const MetricsCards: React.FC<MetricsCardsProps> = ({ metrics, onOpenServicesModal }) => {
  const { tr } = useApp();

  if (!metrics) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-36 bg-white dark:bg-[#111827] rounded-xl border border-slate-200 dark:border-slate-800 animate-pulse"
          />
        ))}
      </div>
    );
  }

  const {
    cpuUsagePercent,
    cpuCores,
    memoryUsedBytes,
    memoryTotalBytes,
    memoryUsagePercent,
    diskUsedBytes,
    diskTotalBytes,
    diskUsagePercent,
    networkRxBps,
    networkTxBps,
    loadAverage,
    uptimeSeconds,
    activeServices,
    osRelease,
    hostname,
  } = metrics;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* CPU */}
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between transition-colors">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr('Процессор (vCPU)', 'Processor (vCPU)')}
              </span>
              <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Cpu className="w-4 h-4" />
              </div>
            </div>

            <div className="mt-2.5 flex items-baseline justify-between">
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {cpuUsagePercent}%
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {cpuCores} {tr('ядер', 'cores')}
              </span>
            </div>

            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full mt-3 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  cpuUsagePercent > 80
                    ? 'bg-rose-500'
                    : cpuUsagePercent > 60
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(4, cpuUsagePercent)}%` }}
              />
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Load Avg</span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {loadAverage[0]} · {loadAverage[1]} · {loadAverage[2]}
            </span>
          </div>
        </div>

        {/* RAM */}
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between transition-colors">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr('Оперативная память', 'Memory (RAM)')}
              </span>
              <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <Server className="w-4 h-4" />
              </div>
            </div>

            <div className="mt-2.5 flex items-baseline justify-between gap-2">
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {memoryUsagePercent}%
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                {formatBytes(memoryUsedBytes, 1)} / {formatBytes(memoryTotalBytes, 1)}
              </span>
            </div>

            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full mt-3 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  memoryUsagePercent > 85
                    ? 'bg-rose-500'
                    : memoryUsagePercent > 70
                    ? 'bg-amber-500'
                    : 'bg-blue-600 dark:bg-blue-500'
                }`}
                style={{ width: `${Math.max(4, memoryUsagePercent)}%` }}
              />
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('Свободно', 'Available')}</span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {formatBytes(memoryTotalBytes - memoryUsedBytes, 1)}
            </span>
          </div>
        </div>

        {/* Disk */}
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between transition-colors">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr('Диск NVMe (/)', 'NVMe Storage (/)')}
              </span>
              <div className="p-1.5 rounded-lg bg-cyan-50 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                <HardDrive className="w-4 h-4" />
              </div>
            </div>

            <div className="mt-2.5 flex items-baseline justify-between gap-2">
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {diskUsagePercent}%
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                {formatBytes(diskUsedBytes, 1)} / {formatBytes(diskTotalBytes, 0)}
              </span>
            </div>

            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full mt-3 overflow-hidden">
              <div
                className="h-full bg-cyan-600 dark:bg-cyan-500 rounded-full transition-all duration-500"
                style={{ width: `${Math.max(4, diskUsagePercent)}%` }}
              />
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('Свободно', 'Free space')}</span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {formatBytes(diskTotalBytes - diskUsedBytes, 1)}
            </span>
          </div>
        </div>

        {/* Network I/O */}
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between transition-colors">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr('Сеть (eth0 + wg0)', 'Network (eth0 + wg0)')}
              </span>
              <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Activity className="w-4 h-4" />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <ArrowDownRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {tr('Вход (Rx)', 'Inbound')}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                  {formatBps(networkRxBps)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  {tr('Исход (Tx)', 'Outbound')}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                  {formatBps(networkTxBps)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('Всего передано', 'Total transfer')}</span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {formatBytes(metrics.networkTotalRxBytes + metrics.networkTotalTxBytes, 1)}
            </span>
          </div>
        </div>
      </div>

      {/* System Summary Strip */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400">
          <span>
            {tr('Хост:', 'Host:')}{' '}
            <strong className="font-mono text-slate-900 dark:text-white">{hostname}</strong>
          </span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>
          <span>
            {tr('ОС:', 'OS:')}{' '}
            <strong className="text-slate-800 dark:text-slate-200">{osRelease}</strong>
          </span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            {tr('Аптайм:', 'Uptime:')}{' '}
            <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {formatUptime(uptimeSeconds)}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenServicesModal}
          className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>
            {tr('Службы Systemd', 'Systemd Services')} ({activeServices?.length || 0})
          </span>
        </button>
      </div>
    </div>
  );
};

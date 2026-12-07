import React, { useState, useMemo } from 'react';
import {
  Search,
  Activity,
  Trash2,
  Copy,
  Check,
  Ban,
} from 'lucide-react';
import type { IncomingRequest, DdosStatus, SecurityConfig } from '../types.ts';
import { formatTimestamp } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';

interface TrafficAnalysisProps {
  requests: IncomingRequest[];
  ddosStatus: DdosStatus | null;
  securityConfig: SecurityConfig | null;
  onClearLogs: () => void;
  onBlockIp: (ip: string, reason: string) => void;
}

export const TrafficAnalysis: React.FC<TrafficAnalysisProps> = ({
  requests,
  ddosStatus,
  onClearLogs,
  onBlockIp,
}) => {
  const { tr } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'vpn' | 'normal' | 'suspicious'>('all');
  const [copiedIp, setCopiedIp] = useState<string | null>(null);

  const rpsData = ddosStatus?.rpsHistory || [];
  const maxRps = Math.max(...rpsData.map((d) => d.rps), 25);

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (filterType === 'vpn' && !req.isVpn) return false;
      if (filterType === 'suspicious' && !req.isSuspicious) return false;
      if (filterType === 'normal' && (req.isSuspicious || req.isVpn)) return false;

      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          req.ip.toLowerCase().includes(q) ||
          req.path.toLowerCase().includes(q) ||
          (req.threatReason && req.threatReason.toLowerCase().includes(q)) ||
          req.method.toLowerCase().includes(q) ||
          (req.vpnProtocol && req.vpnProtocol.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [requests, filterType, searchQuery]);

  const handleCopy = (ip: string) => {
    navigator.clipboard.writeText(ip);
    setCopiedIp(ip);
    setTimeout(() => setCopiedIp(null), 1500);
  };

  return (
    <div className="space-y-5">
      {/* Real-time RPS Chart */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Сетевая нагрузка в реальном времени (RPS / 60 сек)', 'Real-Time Network Load (RPS / 60s)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  'Разделение обычных веб-запросов, доверенных VPN-туннелей и подозрительной активности',
                  'Separating regular web requests, trusted VPN tunnels, and suspicious probes'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
              {tr('Обычный веб', 'Web')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-cyan-500 inline-block" />
              {tr('Доверенный VPN', 'Trusted VPN')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
              {tr('Аномалии', 'Threats')}
            </span>
          </div>
        </div>

        {/* Bar Graph */}
        <div className="mt-4 h-32 flex items-end gap-1 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200/80 dark:border-slate-800 p-2.5">
          {rpsData.map((bucket, idx) => {
            const heightPercent = Math.min(100, Math.max(8, (bucket.rps / maxRps) * 100));
            const hasVpn = (bucket.vpnRps || 0) > 0;
            const hasAttack = (bucket.attackRps || 0) > 0;

            let barColor = 'bg-emerald-500/85 hover:bg-emerald-500';
            if (hasAttack) barColor = 'bg-rose-500 hover:bg-rose-400';
            else if (hasVpn) barColor = 'bg-cyan-500/85 hover:bg-cyan-500';

            return (
              <div
                key={bucket.timestamp || idx}
                className="flex-1 flex flex-col justify-end group relative cursor-crosshair h-full"
              >
                <div
                  className={`w-full rounded-t-xs transition-all ${barColor}`}
                  style={{ height: `${heightPercent}%` }}
                />

                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block z-20 bg-slate-900 text-white text-[11px] p-2.5 rounded-lg shadow-lg whitespace-nowrap pointer-events-none">
                  <div className="font-mono font-semibold mb-1">{formatTimestamp(bucket.timestamp)}</div>
                  <div>{tr('Всего:', 'Total:')} <strong className="font-mono">{bucket.rps} req/s</strong></div>
                  <div>{tr('Веб:', 'Web:')} <strong className="font-mono text-emerald-400">{bucket.normalRps || 0} req/s</strong></div>
                  <div>VPN: <strong className="font-mono text-cyan-400">{bucket.vpnRps || 0} req/s</strong></div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Текущая нагрузка', 'Current RPS')}</div>
            <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {ddosStatus?.currentRps || 0} RPS
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Пик нагрузки', 'Peak RPS')}</div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {ddosStatus?.peakRps || 0} RPS
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Доля VPN трафика', 'VPN Share')}</div>
            <div className="text-base font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400 mt-0.5">
              ~38%
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Проверено запросов', 'Analyzed')}</div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {(ddosStatus?.totalRequestsAnalyzed || 0).toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Request Log Table */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `${tr('Все', 'All')} (${requests.length})` },
                { id: 'vpn', label: `${tr('VPN', 'VPN')} (${requests.filter((r) => r.isVpn).length})` },
                { id: 'normal', label: tr('Обычный веб', 'Web') },
                { id: 'suspicious', label: `${tr('Угрозы', 'Threats')} (${requests.filter((r) => r.isSuspicious).length})` },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterType(btn.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  filterType === btn.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr('Поиск по IP, пути...', 'Search IP, path...')}
                className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 w-56"
              />
            </div>

            <button
              type="button"
              onClick={onClearLogs}
              className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              title={tr('Очистить журнал', 'Clear log')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium">{tr('Время', 'Time')}</th>
                <th className="py-2.5 px-4 font-medium">{tr('IP-адрес', 'Client IP')}</th>
                <th className="py-2.5 px-4 font-medium">{tr('Запрос', 'Request')}</th>
                <th className="py-2.5 px-4 font-medium">{tr('Код', 'Code')}</th>
                <th className="py-2.5 px-4 font-medium">{tr('Категория', 'Type')}</th>
                <th className="py-2.5 px-4 font-medium">{tr('Отклик', 'Latency')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{tr('Действие', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredRequests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                    {formatTimestamp(req.timestamp)}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-mono font-medium ${
                          req.isVpn
                            ? 'text-cyan-600 dark:text-cyan-400'
                            : req.isWhitelisted
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : req.isSuspicious
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {req.ip}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(req.ip)}
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        title={tr('Копировать IP', 'Copy IP')}
                      >
                        {copiedIp === req.ip ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 max-w-[300px] truncate">
                    <span className="font-mono font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
                      {req.method}
                    </span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">{req.path}</span>
                    {req.threatReason && (
                      <div className="text-[11px] text-rose-600 dark:text-rose-400 truncate mt-0.5">
                        {req.threatReason}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums">
                    <span
                      className={`font-semibold ${
                        req.statusCode >= 200 && req.statusCode < 300
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : req.statusCode === 403
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {req.statusCode}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {req.isVpn
                      ? req.vpnProtocol || 'VPN'
                      : req.isWhitelisted
                      ? tr('Белый список', 'Whitelisted')
                      : req.isSuspicious
                      ? tr('Сканер / Угроза', 'Suspicious')
                      : tr('Веб-трафик', 'Web Traffic')}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {req.durationMs} {tr('мс', 'ms')}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    {req.isSuspicious && (
                      <button
                        type="button"
                        onClick={() => onBlockIp(req.ip, req.threatReason || 'Suspicious scan')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Ban className="w-3 h-3" />
                        <span>{tr('Бан', 'Ban')}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}

              {filteredRequests.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-500 dark:text-slate-400">
                    {tr('Запросов по выбранным фильтрам не найдено', 'No matching requests found')}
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

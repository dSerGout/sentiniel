import React, { useState } from 'react';
import {
  Shield,
  ShieldAlert,
  ShieldCheck,
  Ban,
  Lock,
  Unlock,
  Plus,
  Trash2,
  CheckCircle2,
  Radio,
  Sliders,
} from 'lucide-react';
import type { BlockedIp, SecurityConfig, WhitelistItem } from '../types.ts';
import { formatDateTime } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';

interface SecurityCenterProps {
  blockedIps: BlockedIp[];
  whitelist: WhitelistItem[];
  securityConfig: SecurityConfig | null;
  onToggleDefense: (enabled: boolean) => void;
  onBlockIp: (ip: string, reason: string) => void;
  onUnblockIp: (ip: string) => void;
  onAddWhitelist: (item: { ipOrCidr: string; comment: string; isVpnGateway?: boolean }) => void;
  onDeleteWhitelist: (id: string) => void;
}

export const SecurityCenter: React.FC<SecurityCenterProps> = ({
  blockedIps,
  whitelist,
  securityConfig,
  onToggleDefense,
  onBlockIp,
  onUnblockIp,
  onAddWhitelist,
  onDeleteWhitelist,
}) => {
  const { tr } = useApp();
  const [activeTab, setActiveTab] = useState<'whitelist' | 'blacklist' | 'policies'>('whitelist');

  const [manualIp, setManualIp] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [filterBlacklist, setFilterBlacklist] = useState('');

  const [wlIpOrCidr, setWlIpOrCidr] = useState('');
  const [wlComment, setWlComment] = useState('');
  const [wlIsVpn, setWlIsVpn] = useState(false);
  const [filterWhitelist, setFilterWhitelist] = useState('');

  const isDefenseActive = securityConfig?.activeDefenseEnabled ?? false;

  const handleManualBlacklistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualIp.trim()) return;
    onBlockIp(
      manualIp.trim(),
      manualReason.trim() || tr('Заблокирован вручную администратором', 'Manually blocked by administrator')
    );
    setManualIp('');
    setManualReason('');
  };

  const handleAddWhitelistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wlIpOrCidr.trim()) return;
    onAddWhitelist({
      ipOrCidr: wlIpOrCidr.trim(),
      comment: wlComment.trim() || tr('Доверенный узел сети', 'Trusted network node'),
      isVpnGateway: wlIsVpn,
    });
    setWlIpOrCidr('');
    setWlComment('');
    setWlIsVpn(false);
  };

  const filteredBlockedIps = blockedIps.filter(
    (b) =>
      b.ip.includes(filterBlacklist) ||
      b.reason.toLowerCase().includes(filterBlacklist.toLowerCase()) ||
      (b.country && b.country.toLowerCase().includes(filterBlacklist.toLowerCase()))
  );

  const filteredWhitelist = whitelist.filter(
    (w) =>
      w.ipOrCidr.includes(filterWhitelist) ||
      w.comment.toLowerCase().includes(filterWhitelist.toLowerCase())
  );

  return (
    <div className="space-y-5">
      {/* Main defense status card */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`p-2.5 rounded-lg border shrink-0 ${
                isDefenseActive
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {isDefenseActive ? <ShieldAlert className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Сетевая фильтрация и защита периметра', 'Network Filtering & Perimeter Protection')}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-medium border ${
                    isDefenseActive
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                  }`}
                >
                  {isDefenseActive
                    ? tr('Активная блокировка (403 Drop)', 'Active Enforcement (403 Drop)')
                    : tr('Режим аудита (Dry-Run)', 'Audit Mode (Dry-Run)')}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                {isDefenseActive
                  ? tr(
                      'Активная фильтрация включена: сканеры и брутфорс-атаки сбрасываются. Белый список и VPN-трафик имеют безусловный приоритет.',
                      'Active defense is enabled: scanners and brute-force attacks are dropped. Whitelisted hosts and VPN tunnels always bypass filters.'
                    )
                  : tr(
                      'Система работает в режиме аудита: подозрительные запросы регистрируются для анализа без блокировки соединений.',
                      'Audit mode logs suspicious activity and port probes for inspection without dropping connections.'
                    )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleDefense(!isDefenseActive)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-2 shrink-0 cursor-pointer ${
              isDefenseActive
                ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300'
                : 'bg-rose-600 hover:bg-rose-700 border-rose-600 text-white'
            }`}
          >
            {isDefenseActive ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>
              {isDefenseActive
                ? tr('Переключить в аудит', 'Switch to Audit Mode')
                : tr('Включить блокировку', 'Enable Enforcement')}
            </span>
          </button>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between text-xs text-slate-600 dark:text-slate-400 gap-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {tr('Входящий VPN-трафик:', 'Inbound VPN traffic:')}
            </span>
            <span className="text-emerald-600 dark:text-emerald-400">
              {tr('Всегда разрешён (WireGuard / Xray)', 'Always permitted (WireGuard / Xray)')}
            </span>
          </div>
          <div className="flex items-center gap-4 tabular-nums">
            <span>
              {tr('В белом списке:', 'Whitelisted:')}{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">{whitelist.length}</strong>
            </span>
            <span>
              {tr('В чёрном списке:', 'Blacklisted:')}{' '}
              <strong className="text-rose-600 dark:text-rose-400">{blockedIps.length}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-3 pt-2 rounded-t-xl gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('whitelist')}
          className={`px-4 py-2.5 text-xs font-semibold transition-colors border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'whitelist'
              ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{tr(`Белый список (${whitelist.length})`, `Whitelist (${whitelist.length})`)}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('blacklist')}
          className={`px-4 py-2.5 text-xs font-semibold transition-colors border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'blacklist'
              ? 'border-rose-600 dark:border-rose-400 text-rose-700 dark:text-rose-300'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Ban className="w-4 h-4" />
          <span>{tr(`Чёрный список (${blockedIps.length})`, `Blacklist (${blockedIps.length})`)}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('policies')}
          className={`px-4 py-2.5 text-xs font-semibold transition-colors border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'policies'
              ? 'border-blue-600 dark:border-blue-400 text-blue-700 dark:text-blue-300'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>{tr('Политики фильтрации', 'Filter Policies')}</span>
        </button>
      </div>

      {/* Tab: Whitelist */}
      {activeTab === 'whitelist' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800 mb-3">
              <Plus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                {tr('Добавить доверенный IP или подсеть (CIDR)', 'Add Trusted IP or Subnet (CIDR)')}
              </h4>
            </div>

            <form onSubmit={handleAddWhitelistSubmit} className="flex flex-col md:flex-row items-end gap-3 text-xs">
              <div className="flex-1 w-full">
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
                  {tr('IP-адрес или подсеть CIDR', 'IP address or CIDR')}
                </label>
                <input
                  type="text"
                  value={wlIpOrCidr}
                  onChange={(e) => setWlIpOrCidr(e.target.value)}
                  placeholder="10.8.0.0/24"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white font-mono placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex-[2] w-full">
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
                  {tr('Назначение / комментарий', 'Description / Comment')}
                </label>
                <input
                  type="text"
                  value={wlComment}
                  onChange={(e) => setWlComment(e.target.value)}
                  placeholder={tr('Домашний IP админа, корпоративный шлюз...', 'Admin office IP, corporate gateway...')}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 h-[38px] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={wlIsVpn}
                  onChange={(e) => setWlIsVpn(e.target.checked)}
                  className="accent-emerald-600 cursor-pointer"
                />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {tr('VPN шлюз', 'VPN Gateway')}
                </span>
              </label>

              <button
                type="submit"
                disabled={!wlIpOrCidr.trim()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 h-[38px] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{tr('Добавить', 'Add Entry')}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2 pt-3 text-xs">
              <span className="text-slate-500">{tr('Быстрые шаблоны:', 'Quick presets:')}</span>
              <button
                type="button"
                onClick={() => {
                  setWlIpOrCidr('10.8.0.0/24');
                  setWlComment(tr('Подсеть WireGuard VPN клиентов', 'WireGuard VPN client subnet'));
                  setWlIsVpn(true);
                }}
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-slate-200 dark:border-slate-700 cursor-pointer font-mono"
              >
                + 10.8.0.0/24 (VPN)
              </button>
              <button
                type="button"
                onClick={() => {
                  setWlIpOrCidr('127.0.0.1');
                  setWlComment(tr('Локальный loopback интерфейс', 'Local loopback interface'));
                  setWlIsVpn(false);
                }}
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 border border-slate-200 dark:border-slate-700 cursor-pointer font-mono"
              >
                + 127.0.0.1 (Loopback)
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="p-3.5 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {tr('Доверенные узлы и подсети', 'Trusted Nodes & Subnets')}
              </h4>
              <input
                type="text"
                value={filterWhitelist}
                onChange={(e) => setFilterWhitelist(e.target.value)}
                placeholder={tr('Фильтр по IP или комментарию...', 'Filter by IP or comment...')}
                className="bg-white dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none w-full sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4">{tr('IP / CIDR', 'IP / CIDR')}</th>
                    <th className="py-2.5 px-4">{tr('Тип', 'Type')}</th>
                    <th className="py-2.5 px-4">{tr('Комментарий', 'Comment')}</th>
                    <th className="py-2.5 px-4">{tr('Добавлено', 'Added')}</th>
                    <th className="py-2.5 px-4 text-right">{tr('Действие', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredWhitelist.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 font-semibold text-emerald-700 dark:text-emerald-400 font-mono">
                        {item.ipOrCidr}
                      </td>
                      <td className="py-2.5 px-4">
                        {item.isVpnGateway ? (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                            {tr('VPN туннель', 'VPN Tunnel')}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                            {tr('Доверенный IP', 'Trusted IP')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{item.comment}</td>
                      <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateTime(item.addedAt)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteWhitelist(item.id)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 transition-colors cursor-pointer"
                          title={tr('Удалить из белого списка', 'Remove from whitelist')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredWhitelist.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-slate-500">
                        {tr('Записи не найдены', 'No whitelist entries found')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Blacklist */}
      {activeTab === 'blacklist' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800 mb-3">
              <Plus className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                {tr('Ручная блокировка IP-адреса', 'Manual IP Block')}
              </h4>
            </div>

            <form onSubmit={handleManualBlacklistSubmit} className="flex flex-col md:flex-row items-end gap-3 text-xs">
              <div className="flex-1 w-full">
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
                  {tr('IP-адрес для блокировки', 'Target IP address')}
                </label>
                <input
                  type="text"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  placeholder="185.220.101.44"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white font-mono placeholder-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex-[2] w-full">
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
                  {tr('Причина блокировки', 'Block reason')}
                </label>
                <input
                  type="text"
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder={tr('Сканирование портов, подбор паролей...', 'Port scanning, credential stuffing...')}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>

              <button
                type="submit"
                disabled={!manualIp.trim()}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 h-[38px] cursor-pointer"
              >
                <Ban className="w-4 h-4" />
                <span>{tr('Заблокировать IP', 'Block IP')}</span>
              </button>
            </form>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="p-3.5 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                {tr(
                  `Заблокированные адреса (${filteredBlockedIps.length})`,
                  `Blocked Addresses (${filteredBlockedIps.length})`
                )}
              </h4>
              <input
                type="text"
                value={filterBlacklist}
                onChange={(e) => setFilterBlacklist(e.target.value)}
                placeholder={tr('Поиск по IP, стране или причине...', 'Search by IP, country, or reason...')}
                className="bg-white dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none w-full sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4">{tr('IP-адрес', 'IP Address')}</th>
                    <th className="py-2.5 px-4">{tr('Регион', 'Geo')}</th>
                    <th className="py-2.5 px-4">{tr('Причина', 'Reason')}</th>
                    <th className="py-2.5 px-4">{tr('Запросы', 'Hits')}</th>
                    <th className="py-2.5 px-4">{tr('Статус', 'Status')}</th>
                    <th className="py-2.5 px-4 text-right">{tr('Действие', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredBlockedIps.map((b) => (
                    <tr key={b.ip} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 font-semibold text-rose-600 dark:text-rose-400 font-mono">
                        {b.ip}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 font-medium">
                        {b.country || 'EU'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{b.reason}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white tabular-nums">
                        {b.requestCount}
                      </td>
                      <td className="py-2.5 px-4">
                        {b.status === 'actively_blocked' ? (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                            {tr('Блок 403', 'Drop 403')}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                            {tr('Аудит', 'Audit Flag')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onUnblockIp(b.ip)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-950/60 text-slate-600 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300 text-xs font-medium transition-colors cursor-pointer"
                        >
                          {tr('Снять бан', 'Unblock')}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredBlockedIps.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-slate-500">
                        {tr('В чёрном списке нет записей', 'No blocked IPs in blacklist')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Policies */}
      {activeTab === 'policies' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
              {tr('Правила автоматического реагирования', 'Automated Response Policies')}
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {tr('Автобан сканеров и инъекций', 'Auto-Ban Scanners & Injection Probes')}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-1">
                  {tr(
                    'Блокировка попыток чтения /.env, /wp-login.php, /phpmyadmin, а также SQL/XSS/Prototype-инъекций.',
                    'Blocks attempts to probe /.env, /wp-login.php, /phpmyadmin, and SQLi/XSS/Prototype-pollution payloads.'
                  )}
                </div>
              </div>
              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                {tr('Активно', 'Active')}
              </span>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {tr('Защита от брутфорса авторизации', 'Auth Brute-Force Auto-Ban')}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-1">
                  {tr(
                    '5 неверных попыток входа блокируют IP на 15 минут; 8+ попыток вносят хост в Sentinel Blacklist.',
                    '5 failed login attempts lock out an IP for 15 minutes; 8+ attempts trigger automatic Sentinel blacklisting.'
                  )}
                </div>
              </div>
              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                {tr('Активно', 'Active')}
              </span>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {tr('Порог ограничения частоты (Rate Limit)', 'Rate Limiting Threshold')}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-1">
                  {tr(
                    '25 запросов в секунду с одного внешнего узла вызывают временное ограничение частоты.',
                    '25 requests per second from a non-whitelisted host trigger throttling.'
                  )}
                </div>
              </div>
              <span className="text-xs text-blue-600 dark:text-blue-400 font-semibold shrink-0 font-mono">
                25 RPS
              </span>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {tr('Длительность автоблокировки', 'Auto-Ban Duration')}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-1">
                  {tr(
                    'Нарушители помещаются в бан на 60 минут с последующей очисткой при отсутствии атак.',
                    'Offending hosts remain blocked for 60 minutes before automatic expiry.'
                  )}
                </div>
              </div>
              <span className="text-xs text-blue-600 dark:text-blue-400 font-semibold shrink-0 font-mono">
                60 MIN
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

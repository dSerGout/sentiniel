import React, { useState } from 'react';
import {
  Shield,
  Zap,
  Globe,
  Plus,
  Trash2,
  CheckCircle2,
  Lock,
  RefreshCw,
} from 'lucide-react';
import type { SystemTweaks, FirewallRule } from '../types.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

interface VpsTweaksProps {
  tweaks: SystemTweaks | null;
  firewallRules: FirewallRule[];
  onUpdateTweaks: (updated: Partial<SystemTweaks>) => void;
  onAddFirewallRule: (rule: { port: number; protocol: 'tcp' | 'udp'; action: 'allow' | 'limit' | 'deny'; comment: string }) => void;
  onDeleteFirewallRule: (id: string) => void;
}

export const VpsTweaks: React.FC<VpsTweaksProps> = ({
  tweaks,
  firewallRules,
  onUpdateTweaks,
  onAddFirewallRule,
  onDeleteFirewallRule,
}) => {
  const { tr } = useApp();
  const [bbr, setBbr] = useState(tweaks?.bbrEnabled ?? true);
  const [fastOpen, setFastOpen] = useState(tweaks?.tcpFastOpen ?? true);
  const [swappiness, setSwappiness] = useState(tweaks?.swappiness ?? 15);
  const [ipForward, setIpForward] = useState(tweaks?.ipForwarding ?? true);
  const [twReuse, setTwReuse] = useState(tweaks?.tcpTwReuse ?? true);
  const [icmpIgnore, setIcmpIgnore] = useState(tweaks?.icmpIgnoreBroadcasts ?? true);

  const [notification, setNotification] = useState<string | null>(null);

  const [newPort, setNewPort] = useState<number>(8080);
  const [newProto, setNewProto] = useState<'tcp' | 'udp'>('tcp');
  const [newAction, setNewAction] = useState<'allow' | 'limit' | 'deny'>('allow');
  const [newComment, setNewComment] = useState('');

  const [certbotRenewing, setCertbotRenewing] = useState(false);
  const [certbotStatus, setCertbotStatus] = useState<string | null>(null);

  const handleApplyTweaks = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateTweaks({
      bbrEnabled: bbr,
      tcpFastOpen: fastOpen,
      swappiness,
      ipForwarding: ipForward,
      tcpTwReuse: twReuse,
      icmpIgnoreBroadcasts: icmpIgnore,
    });
    setNotification(tr('Параметры ядра Linux (sysctl.conf) успешно применены.', 'Linux kernel parameters (sysctl.conf) applied.'));
    setTimeout(() => setNotification(null), 4000);
  };

  const handleAddPort = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPort || newPort < 1 || newPort > 65535) return;
    onAddFirewallRule({
      port: newPort,
      protocol: newProto,
      action: newAction,
      comment: newComment || `${tr('Порт', 'Port')} ${newPort}/${newProto}`,
    });
    setNewComment('');
    setNotification(tr(`Правило UFW для порта ${newPort}/${newProto} сохранено.`, `UFW rule for port ${newPort}/${newProto} saved.`));
    setTimeout(() => setNotification(null), 3000);
  };

  const handleRenewCerts = async () => {
    setCertbotRenewing(true);
    try {
      const res = await apiFetch('/api/vps/dns-ssl/renew-certs', { method: 'POST' });
      const data = await res.json();
      setCertbotStatus(data.message || tr('Сертификаты обновлены.', 'Certificates renewed.'));
    } catch {
      setCertbotStatus(tr('Ошибка при обновлении сертификатов Certbot.', 'Failed to renew Certbot certificates.'));
    } finally {
      setCertbotRenewing(false);
      setTimeout(() => setCertbotStatus(null), 5000);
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
            className="text-xs font-semibold hover:underline cursor-pointer"
          >
            {tr('Закрыть', 'Dismiss')}
          </button>
        </div>
      )}

      {/* Linux Kernel Sysctl */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Оптимизация сетевого стека и ядра (Sysctl)', 'Linux Kernel & TCP Optimization (Sysctl)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'Ускорение TCP с помощью Google BBR, Fast Open и тюнинг буферов памяти.',
                  'TCP acceleration via Google BBR, Fast Open, and memory buffer tuning.'
                )}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
            {bbr ? 'BBR ON' : 'CUBIC'}
          </span>
        </div>

        <form onSubmit={handleApplyTweaks} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <label className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">TCP BBR Congestion Control</div>
              <div className="text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  'Минимизирует задержки и заметно ускоряет VPN- и HTTPS-соединения.',
                  'Minimizes packet queue latency and accelerates VPN and HTTPS throughput.'
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={bbr}
              onChange={(e) => setBbr(e.target.checked)}
              className="accent-emerald-600 cursor-pointer mt-1"
            />
          </label>

          <label className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">TCP Fast Open (TFO = 3)</div>
              <div className="text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  'Передача полезных данных в первом SYN-пакете для ускорения повторных подключений.',
                  'Sends initial payload inside the SYN packet to speed up repeat connections.'
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={fastOpen}
              onChange={(e) => setFastOpen(e.target.checked)}
              className="accent-emerald-600 cursor-pointer mt-1"
            />
          </label>

          <label className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">IPv4 Forwarding</div>
              <div className="text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  'net.ipv4.ip_forward = 1. Обязателен для маршрутизации пакетов WireGuard/VPN.',
                  'net.ipv4.ip_forward = 1. Required for routing WireGuard and VPN tunnel packets.'
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={ipForward}
              onChange={(e) => setIpForward(e.target.checked)}
              className="accent-emerald-600 cursor-pointer mt-1"
            />
          </label>

          <label className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">TCP TIME_WAIT Reuse</div>
              <div className="text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  'net.ipv4.tcp_tw_reuse = 1. Быстрое переиспользование закрытых сокетов под нагрузкой.',
                  'net.ipv4.tcp_tw_reuse = 1. Allows safe socket reuse under high concurrency.'
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={twReuse}
              onChange={(e) => setTwReuse(e.target.checked)}
              className="accent-emerald-600 cursor-pointer mt-1"
            />
          </label>

          <label className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {tr('Защита от Smurf-атак (ICMP)', 'ICMP Broadcast Protection')}
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  'Игнорирование широковещательных эхо-запросов ICMP.',
                  'Ignores broadcast ICMP echo requests to prevent reflection amplification.'
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={icmpIgnore}
              onChange={(e) => setIcmpIgnore(e.target.checked)}
              className="accent-emerald-600 cursor-pointer mt-1"
            />
          </label>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-white font-mono">
                  vm.swappiness ({swappiness}%)
                </span>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                  {tr('NVMe оптимум', 'NVMe tuned')}
                </span>
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-1">
                {tr('Снижает лишнюю запись в Swap на SSD.', 'Reduces unnecessary SSD swap writes.')}
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-500 font-mono">
              <span>10%</span>
              <input
                type="range"
                min="10"
                max="60"
                step="5"
                value={swappiness}
                onChange={(e) => setSwappiness(parseInt(e.target.value, 10))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <span>60%</span>
            </div>
          </div>

          <div className="md:col-span-2 lg:col-span-3 flex justify-end mt-1">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{tr('Применить sysctl -p', 'Apply sysctl -p')}</span>
            </button>
          </div>
        </form>
      </div>

      {/* UFW Firewall */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4 gap-2">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-500/30 text-blue-600 dark:text-blue-400">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Фаервол UFW и правила портов', 'UFW Firewall & Open Ports')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'Управление входящими портами (SSH, HTTP/HTTPS, панель, WireGuard).',
                  'Manage inbound port rules (SSH, HTTP/HTTPS, Panel, WireGuard).'
                )}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
            {tr('UFW Активен', 'UFW Active')}
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 mb-4">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">{tr('Порт', 'Port')}</th>
                <th className="py-2.5 px-4">{tr('Протокол', 'Protocol')}</th>
                <th className="py-2.5 px-4">{tr('Действие', 'Action')}</th>
                <th className="py-2.5 px-4">{tr('Комментарий', 'Comment')}</th>
                <th className="py-2.5 px-4 text-right">{tr('Удалить', 'Delete')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {firewallRules.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white font-mono">
                    {rule.port}
                  </td>
                  <td className="py-2.5 px-4 font-medium uppercase text-slate-500 dark:text-slate-400 font-mono">
                    {rule.protocol}
                  </td>
                  <td className="py-2.5 px-4">
                    {rule.action === 'allow' ? (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                        ALLOW
                      </span>
                    ) : rule.action === 'limit' ? (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                        LIMIT
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                        DENY
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{rule.comment}</td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteFirewallRule(rule.id)}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 transition-colors cursor-pointer"
                      title={tr('Удалить правило', 'Delete rule')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleAddPort} className="p-3.5 bg-slate-50 dark:bg-[#0B0F17] rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-end gap-3 text-xs">
          <div className="w-full md:w-32">
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Порт', 'Port')}
            </label>
            <input
              type="number"
              min={1}
              max={65535}
              value={newPort}
              onChange={(e) => setNewPort(parseInt(e.target.value, 10) || 80)}
              className="w-full bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="w-full md:w-28">
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Протокол', 'Protocol')}
            </label>
            <select
              value={newProto}
              onChange={(e) => setNewProto(e.target.value as 'tcp' | 'udp')}
              className="w-full bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white focus:outline-none"
            >
              <option value="tcp">TCP</option>
              <option value="udp">UDP</option>
            </select>
          </div>

          <div className="w-full md:w-36">
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Действие', 'Action')}
            </label>
            <select
              value={newAction}
              onChange={(e) => setNewAction(e.target.value as 'allow' | 'limit' | 'deny')}
              className="w-full bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white focus:outline-none"
            >
              <option value="allow">ALLOW</option>
              <option value="limit">LIMIT</option>
              <option value="deny">DENY</option>
            </select>
          </div>

          <div className="flex-1 w-full">
            <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
              {tr('Назначение / описание', 'Description')}
            </label>
            <input
              type="text"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder={tr('Например: Панель / Nginx / API', 'e.g. Panel / Nginx / API')}
              className="w-full bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 h-[34px] cursor-pointer w-full md:w-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr('Добавить правило', 'Add Rule')}</span>
          </button>
        </form>
      </div>

      {/* DNS & Certbot */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800 mb-3">
            <Globe className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
              {tr('Системные DNS-серверы (/etc/resolv.conf)', 'System DNS Resolvers (/etc/resolv.conf)')}
            </h4>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white font-mono">1.1.1.1 / 1.0.0.1</div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr('Cloudflare DNS с поддержкой DoH/DoT', 'Cloudflare Privacy DNS (DoH/DoT)')}
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                {tr('Основной', 'Primary')}
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-700 dark:text-slate-300 font-mono">8.8.8.8 / 8.8.4.4</div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr('Google Public Anycast DNS', 'Google Public Anycast DNS')}
                </div>
              </div>
              <span className="text-[11px] text-slate-500 font-medium">{tr('Резерв', 'Backup')}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-3">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                {tr("Автопродление SSL (Certbot ACME)", 'SSL Auto-Renewal (Certbot ACME)')}
              </h4>
            </div>
            <button
              type="button"
              onClick={handleRenewCerts}
              disabled={certbotRenewing}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${certbotRenewing ? 'animate-spin' : ''}`} />
              <span>{tr('Продлить сейчас', 'Renew Now')}</span>
            </button>
          </div>

          {certbotStatus && (
            <div className="mb-3 p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
              {certbotStatus}
            </div>
          )}

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">{tr('Шифрование:', 'Cipher Profile:')}</span>
              <span className="text-slate-900 dark:text-white font-mono">ECDSA P-256 / P-384 (TLS 1.3)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">{tr('Таймер автопродления:', 'Systemd Timer:')}</span>
              <span className="text-blue-600 dark:text-blue-400 font-medium">
                {tr('Включён (2 раза в сутки)', 'Active (twice daily)')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

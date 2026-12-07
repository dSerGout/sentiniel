import React, { useState } from 'react';
import {
  Shield,
  Smartphone,
  Laptop,
  Router,
  Plus,
  Trash2,
  Download,
  Copy,
  Check,
  Radio,
  CheckCircle2,
  X,
  FileText,
} from 'lucide-react';
import type { VpnServerConfig, VpnPeer } from '../types.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

interface VpnManagerProps {
  vpnConfig: VpnServerConfig | null;
  onAddPeer: (name: string, protocol: 'WireGuard' | 'Xray (VLESS)' | 'Shadowsocks') => void;
  onDeletePeer: (id: string) => void;
}

export const VpnManager: React.FC<VpnManagerProps> = ({
  vpnConfig,
  onAddPeer,
  onDeletePeer,
}) => {
  const { tr } = useApp();
  const [newClientName, setNewClientName] = useState('');
  const [newProtocol, setNewProtocol] = useState<'WireGuard' | 'Xray (VLESS)' | 'Shadowsocks'>('WireGuard');
  const [selectedConf, setSelectedConf] = useState<{ name: string; text: string } | null>(null);
  const [copiedConf, setCopiedConf] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName.trim()) return;
    onAddPeer(newClientName.trim(), newProtocol);
    setNewClientName('');
    setNotification(tr('Новый VPN-клиент добавлен в туннель wg0.', 'New VPN client provisioned in tunnel wg0.'));
    setTimeout(() => setNotification(null), 4000);
  };

  const handleFetchConfig = async (peer: VpnPeer) => {
    try {
      const res = await apiFetch(`/api/vps/vpn/peer/${peer.id}/config`);
      const data = await res.json();
      setSelectedConf({
        name: peer.name,
        text: data.configText || `# ${peer.name}\n[Interface]\nAddress = ${peer.assignedIp}/32`,
      });
    } catch {
      setSelectedConf({
        name: peer.name,
        text: `[Interface]\nAddress = ${peer.assignedIp}/32\n[Peer]\nEndpoint = ${vpnConfig?.serverEndpoint}\nAllowedIPs = 0.0.0.0/0`,
      });
    }
  };

  const handleCopyText = () => {
    if (selectedConf?.text) {
      navigator.clipboard.writeText(selectedConf.text);
      setCopiedConf(true);
      setTimeout(() => setCopiedConf(false), 2000);
    }
  };

  const handleDownloadFile = () => {
    if (!selectedConf) return;
    const blob = new Blob([selectedConf.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedConf.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.conf`;
    link.click();
    URL.revokeObjectURL(url);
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

      {/* Top banner */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('VPN-шлюз и туннели (WireGuard / Xray)', 'VPN Gateway & Tunnels (WireGuard / Xray)')}
                </h3>
                <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-mono">
                  UDP {vpnConfig?.listenPort || 51820}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  'Шифрование ChaCha20-Poly1305. Трафик VPN-туннелей не блокируется защитными фильтрами.',
                  'ChaCha20-Poly1305 encrypted tunnels automatically bypass DDoS enforcement.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 bg-slate-50 dark:bg-[#0B0F17] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs shrink-0">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                {tr('Эндпоинт', 'Endpoint')}
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                {vpnConfig?.serverEndpoint || '—'}
              </span>
            </div>
            <div className="w-px h-7 bg-slate-200 dark:bg-slate-800" />
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                {tr('Подсеть', 'Subnet')}
              </span>
              <span className="text-slate-900 dark:text-white font-semibold font-mono">
                {vpnConfig?.serverSubnet || '10.8.0.0/24'}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleAdd} className="mt-4 flex flex-col sm:flex-row gap-2.5 text-xs">
          <input
            type="text"
            value={newClientName}
            onChange={(e) => setNewClientName(e.target.value)}
            placeholder={tr('Имя нового устройства (например: Рабочий ноутбук)...', 'New device name (e.g. Work Laptop)...')}
            className="flex-1 bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
          />

          <select
            value={newProtocol}
            onChange={(e) => setNewProtocol(e.target.value as 'WireGuard' | 'Xray (VLESS)' | 'Shadowsocks')}
            className="w-full sm:w-48 bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="WireGuard">WireGuard (wg0)</option>
            <option value="Xray (VLESS)">Xray (VLESS / TLS)</option>
            <option value="Shadowsocks">Shadowsocks (Outline)</option>
          </select>

          <button
            type="submit"
            disabled={!newClientName.trim()}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{tr('Создать клиента', 'Create Peer')}</span>
          </button>
        </form>
      </div>

      {/* Peers table */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="p-3.5 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {tr(
              `Активные VPN-клиенты (${vpnConfig?.peers?.length || 0})`,
              `Provisioned VPN Peers (${vpnConfig?.peers?.length || 0})`
            )}
          </h4>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">{tr('Устройство', 'Device')}</th>
                <th className="py-2.5 px-4">{tr('Протокол', 'Protocol')}</th>
                <th className="py-2.5 px-4">{tr('VPN IP', 'VPN IP')}</th>
                <th className="py-2.5 px-4">{tr('Статус', 'Handshake')}</th>
                <th className="py-2.5 px-4">{tr('Принято (Rx)', 'Rx')}</th>
                <th className="py-2.5 px-4">{tr('Отправлено (Tx)', 'Tx')}</th>
                <th className="py-2.5 px-4 text-right">{tr('Действия', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {vpnConfig?.peers?.map((peer) => (
                <tr key={peer.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2.5">
                      {peer.name.toLowerCase().includes('iphone') || peer.name.toLowerCase().includes('телефон') || peer.name.toLowerCase().includes('phone') ? (
                        <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : peer.name.toLowerCase().includes('роутер') || peer.name.toLowerCase().includes('router') ? (
                        <Router className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      ) : (
                        <Laptop className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{peer.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono truncate max-w-[160px]">
                          {peer.publicKey.slice(0, 16)}...
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {peer.protocol}
                    </span>
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-400 font-mono">
                    {peer.assignedIp}
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-400">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1.5" />
                    {tr('Активен', 'Active')}
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-300 tabular-nums font-mono">
                    {formatBytes(peer.rxBytes)}
                  </td>

                  <td className="py-2.5 px-4 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-300 tabular-nums font-mono">
                    {formatBytes(peer.txBytes)}
                  </td>

                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleFetchConfig(peer)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>.conf</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeletePeer(peer.id)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 transition-colors cursor-pointer"
                        title={tr('Удалить клиента', 'Delete peer')}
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

      {/* Config modal */}
      {selectedConf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Конфигурация WireGuard:', 'WireGuard Config:')} {selectedConf.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedConf(null)}
                className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  'Импортируйте этот файл в официальный клиент WireGuard:',
                  'Import this configuration file into your official WireGuard client:'
                )}
              </p>

              <pre className="p-3 rounded-lg bg-slate-900 text-emerald-300 text-xs font-mono whitespace-pre-wrap overflow-x-auto max-h-60">
                {selectedConf.text}
              </pre>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedConf ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedConf ? tr('Скопировано', 'Copied') : tr('Копировать', 'Copy')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadFile}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{tr('Скачать .conf', 'Download .conf')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

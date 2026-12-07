import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Award,
  Package,
  RotateCw,
  Power,
  KeyRound,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  X,
  Lock,
  Server,
  Terminal,
  Trash2,
  Globe,
  Copy,
  Shield,
  FileCode,
  CheckCheck,
  Play,
  ArrowUpRight,
} from 'lucide-react';
import type { SslCertificate, OsPackage, HttpsConfig } from '../types.ts';
import { formatDateTime } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

interface AuthSecuritySummary {
  algorithm: string;
  bruteForceLockoutAttempts: number;
  lockoutMinutes: number;
  sessionTtlHours: number;
  activeSessionsCount: number;
}

export const ServerSettings: React.FC = () => {
  const { tr } = useApp();
  const [activeTab, setActiveTab] = useState<'https' | 'ssl' | 'packages' | 'system' | 'auth'>('https');
  const [certificates, setCertificates] = useState<SslCertificate[]>([]);
  const [packages, setPackages] = useState<OsPackage[]>([]);
  const [httpsConfig, setHttpsConfig] = useState<HttpsConfig | null>(null);
  const [securitySummary, setSecuritySummary] = useState<AuthSecuritySummary | null>(null);
  const [nginxDraftConfig, setNginxDraftConfig] = useState<string>('');
  const [isSavingHttps, setIsSavingHttps] = useState<boolean>(false);
  const [httpsApplyLog, setHttpsApplyLog] = useState<string | null>(null);
  const [showPanelCertModal, setShowPanelCertModal] = useState<boolean>(false);
  const [panelCertDomain, setPanelCertDomain] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hostname : 'localhost'
  );
  const [copiedConfig, setCopiedConfig] = useState<boolean>(false);
  const [testTerminalOutput, setTestTerminalOutput] = useState<string | null>(null);
  const [isTestingSsl, setIsTestingSsl] = useState<boolean>(false);
  const [activeTestCmd, setActiveTestCmd] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // SSL Modals & inline confirmation
  const [showIssueSsl, setShowIssueSsl] = useState<boolean>(false);
  const [newSslDomain, setNewSslDomain] = useState<string>('');
  const [newSslAltNames, setNewSslAltNames] = useState<string>('');
  const [newSslKeyType, setNewSslKeyType] = useState<'ECDSA P-256' | 'RSA 2048' | 'RSA 4096'>('ECDSA P-256');
  const [confirmDeleteCert, setConfirmDeleteCert] = useState<SslCertificate | null>(null);

  // Package upgrade progress modal
  const [upgradeLog, setUpgradeLog] = useState<string | null>(null);

  // System Reboot modal
  const [showRebootModal, setShowRebootModal] = useState<boolean>(false);
  const [isRebooting, setIsRebooting] = useState<boolean>(false);
  const [rebootCountdown, setRebootCountdown] = useState<number>(15);

  // Auth password change
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState<boolean>(false);

  const notify = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4500);
  };

  const currentHost =
    httpsConfig?.activeDomain || (typeof window !== 'undefined' ? window.location.hostname : 'localhost');

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [sslRes, pkgRes, httpsRes, secRes] = await Promise.all([
        apiFetch('/api/vps/ssl'),
        apiFetch('/api/vps/packages'),
        apiFetch('/api/vps/https'),
        apiFetch('/api/vps/auth/security-summary'),
      ]);

      if (sslRes.ok) {
        const sslData = await sslRes.json();
        if (sslData.certificates) setCertificates(sslData.certificates);
      }
      if (pkgRes.ok) {
        const pkgData = await pkgRes.json();
        if (pkgData.packages) setPackages(pkgData.packages);
      }
      if (httpsRes.ok) {
        const httpsData = await httpsRes.json();
        if (httpsData) {
          setHttpsConfig(httpsData);
          setNginxDraftConfig(httpsData.nginxConfigSnippet || '');
        }
      }
      if (secRes.ok) {
        const secData = await secRes.json();
        setSecuritySummary(secData);
      }
    } catch {
      notify('error', tr('Не удалось загрузить настройки сервера', 'Failed to load server settings'));
    } finally {
      setIsLoading(false);
    }
  }, [tr]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleUpdateHttps = async (updates: Partial<HttpsConfig>) => {
    setIsSavingHttps(true);
    try {
      const res = await apiFetch('/api/vps/https/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success) {
        setHttpsConfig(data.config);
        notify('success', data.message || tr('Параметры HTTPS обновлены', 'HTTPS settings updated'));
      } else {
        notify('error', tr('Ошибка обновления параметров HTTPS', 'Failed to update HTTPS settings'));
      }
    } catch {
      notify('error', tr('Сетевая ошибка при обновлении HTTPS', 'Network error updating HTTPS settings'));
    } finally {
      setIsSavingHttps(false);
    }
  };

  const handleApplyNginxConfig = async () => {
    setIsSavingHttps(true);
    try {
      const res = await apiFetch('/api/vps/https/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ configSnippet: nginxDraftConfig }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message || tr('Конфигурация Nginx применена', 'Nginx configuration applied'));
        setHttpsApplyLog(data.log);
        loadAll();
      } else {
        notify('error', tr('Ошибка применения конфигурации Nginx', 'Failed to apply Nginx configuration'));
      }
    } catch {
      notify('error', tr('Сетевая ошибка при перезагрузке Nginx', 'Network error reloading Nginx'));
    } finally {
      setIsSavingHttps(false);
    }
  };

  const handleIssuePanelCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!panelCertDomain.trim()) return;
    try {
      const res = await apiFetch('/api/vps/https/issue-cert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: panelCertDomain.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message);
        setShowPanelCertModal(false);
        loadAll();
      } else {
        notify('error', data.error || tr('Ошибка выпуска сертификата', 'Failed to issue certificate'));
      }
    } catch {
      notify('error', tr('Сетевая ошибка выпуска сертификата', 'Network error issuing certificate'));
    }
  };

  const handleRunSslTest = async (command: string) => {
    setIsTestingSsl(true);
    setActiveTestCmd(command);
    try {
      const res = await apiFetch('/api/vps/ssh/exec-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, cwd: '/root' }),
      });
      const data = await res.json();
      setTestTerminalOutput(
        data.output || data.stdout || data.stderr || tr('Команда выполнена без вывода.', 'Command completed with no output.')
      );
    } catch {
      setTestTerminalOutput(tr('Ошибка выполнения диагностической команды.', 'Diagnostic command failed.'));
    } finally {
      setIsTestingSsl(false);
    }
  };

  const copyNginxConfig = () => {
    navigator.clipboard.writeText(nginxDraftConfig);
    setCopiedConfig(true);
    setTimeout(() => setCopiedConfig(false), 2500);
  };

  const handleIssueSsl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSslDomain.trim()) return;

    try {
      const alts = newSslAltNames
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiFetch('/api/vps/ssl/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: newSslDomain.trim(),
          altNames: alts,
          keyType: newSslKeyType,
        }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message || tr('Сертификат выпущен', 'Certificate issued'));
        setShowIssueSsl(false);
        setNewSslDomain('');
        setNewSslAltNames('');
        loadAll();
      } else {
        notify('error', data.error || tr('Ошибка выпуска сертификата', 'Failed to issue certificate'));
      }
    } catch {
      notify('error', tr('Ошибка запроса к Certbot', 'Certbot request failed'));
    }
  };

  const handleRenewSsl = async (id: string) => {
    try {
      notify('success', tr('Запущено продление сертификата...', 'Certificate renewal started...'));
      const res = await apiFetch('/api/vps/ssl/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message);
        loadAll();
      } else {
        notify('error', data.message || tr('Ошибка продления', 'Renewal failed'));
      }
    } catch {
      notify('error', tr('Ошибка связи с Certbot', 'Certbot connection error'));
    }
  };

  const handleConfirmDeleteSsl = async () => {
    if (!confirmDeleteCert) return;
    try {
      const res = await apiFetch(`/api/vps/ssl/${confirmDeleteCert.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        notify('success', tr('Сертификат удалён', 'Certificate deleted'));
        setConfirmDeleteCert(null);
        loadAll();
      }
    } catch {
      notify('error', tr('Ошибка удаления сертификата', 'Failed to delete certificate'));
    }
  };

  const handleUpgradePackage = async (name: string) => {
    try {
      notify('success', tr(`Обновление пакета ${name}...`, `Upgrading package ${name}...`));
      const res = await apiFetch('/api/vps/packages/upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        setUpgradeLog(data.output);
        loadAll();
      } else {
        notify('error', data.message || tr('Ошибка обновления пакета', 'Package upgrade failed'));
      }
    } catch {
      notify('error', tr('Ошибка при обновлении пакета', 'Failed to upgrade package'));
    }
  };

  const handleUpgradeAll = async () => {
    try {
      notify('success', tr('Запущено обновление всех пакетов...', 'Full APT upgrade started...'));
      const res = await apiFetch('/api/vps/packages/upgrade-all', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setUpgradeLog(data.output);
        loadAll();
      } else {
        notify('error', data.message || tr('Ошибка обновления', 'Upgrade failed'));
      }
    } catch {
      notify('error', tr('Ошибка при обновлении пакетов', 'Failed to upgrade packages'));
    }
  };

  const handleReboot = async () => {
    setIsRebooting(true);
    try {
      await apiFetch('/api/vps/system/reboot', { method: 'POST' });
      let counter = 15;
      const interval = setInterval(() => {
        counter -= 1;
        setRebootCountdown(counter);
        if (counter <= 0) {
          clearInterval(interval);
          setIsRebooting(false);
          setShowRebootModal(false);
          notify('success', tr('Сервер перезагружен и снова в сети.', 'Server rebooted and back online.'));
          loadAll();
        }
      }, 1000);
    } catch {
      setIsRebooting(false);
      notify('error', tr('Ошибка отправки команды reboot', 'Failed to send reboot signal'));
    }
  };

  const handleRestartService = async (serviceName: string) => {
    try {
      notify('success', tr(`Перезапуск службы ${serviceName}...`, `Restarting service ${serviceName}...`));
      const res = await apiFetch('/api/vps/system/service-restart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceName }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message);
      }
    } catch {
      notify('error', tr('Ошибка перезапуска службы', 'Failed to restart service'));
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      notify('error', tr('Новый пароль и подтверждение не совпадают', 'New password and confirmation do not match'));
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await apiFetch('/api/vps/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', data.message || tr('Пароль успешно обновлён', 'Password updated securely'));
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        loadAll();
      } else {
        notify('error', data.error || tr('Ошибка смены пароля', 'Failed to change password'));
      }
    } catch {
      notify('error', tr('Сетевая ошибка при смене пароля', 'Network error updating password'));
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const upgradableCount = packages.filter((p) => p.updateAvailable).length;

  return (
    <div className="space-y-5">
      {notification && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span className="font-medium">{notification.message}</span>
          <button onClick={() => setNotification(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-[#111827] p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <button
          onClick={() => setActiveTab('https')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'https'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{tr('HTTPS и Nginx', 'HTTPS & Nginx')}</span>
        </button>

        <button
          onClick={() => setActiveTab('ssl')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'ssl'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          <span>{tr(`SSL-сертификаты (${certificates.length})`, `SSL Certificates (${certificates.length})`)}</span>
        </button>

        <button
          onClick={() => setActiveTab('packages')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'packages'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>{tr('Пакеты APT', 'APT Packages')}</span>
          {upgradableCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
              {upgradableCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('system')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'system'
              ? 'bg-purple-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Power className="w-3.5 h-3.5" />
          <span>{tr('Службы и Reboot', 'System & Reboot')}</span>
        </button>

        <button
          onClick={() => setActiveTab('auth')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'auth'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>{tr('Пароль и защита входа', 'Password & Auth Security')}</span>
        </button>

        <div className="ml-auto">
          <button
            onClick={loadAll}
            className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title={tr('Обновить данные', 'Refresh settings')}
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* TAB 1: HTTPS */}
      {activeTab === 'https' && (
        <div className="space-y-4">
          {typeof window !== 'undefined' && window.location.protocol === 'http:' && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <div>
                  <div className="font-semibold text-xs">
                    {tr(
                      `Панель открыта по HTTP (${window.location.host})`,
                      `Panel opened over plain HTTP (${window.location.host})`
                    )}
                  </div>
                  <div className="text-xs opacity-80 mt-0.5">
                    {tr(
                      'Для защищённого соединения на продакшене используйте HTTPS.',
                      'Switch to HTTPS for encrypted transport on production servers.'
                    )}
                  </div>
                </div>
              </div>
              <a
                href={`https://${window.location.hostname}${window.location.port ? ':' + window.location.port : ''}${window.location.pathname}`}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{tr('Перейти на HTTPS', 'Open HTTPS')}</span>
              </a>
            </div>
          )}

          {/* Hero Status */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {tr('HTTPS / TLS-конфигурация панели', 'Panel HTTPS & TLS Security')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-medium border border-emerald-200 dark:border-emerald-500/30">
                      TLS 1.2 / 1.3
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                    {tr(
                      'Управление TLS-шифрованием, HSTS, перенаправлением HTTP → HTTPS и виртуальным хостом Nginx.',
                      'Configure TLS cipher strictness, HSTS policy, HTTP → HTTPS redirects, and Nginx virtual host rules.'
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {httpsConfig?.panelUrl && (
                  <a
                    href={httpsConfig.panelUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Globe className="w-4 h-4" />
                    <span>{tr('Открыть HTTPS URL', 'Open HTTPS URL')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}

                <button
                  onClick={handleApplyNginxConfig}
                  disabled={isSavingHttps}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCw className={`w-3.5 h-3.5 ${isSavingHttps ? 'animate-spin' : ''}`} />
                  <span>{tr('Применить в Nginx', 'Apply to Nginx')}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{tr('Домен / Хост', 'Panel Host')}</div>
                <div className="text-emerald-700 dark:text-emerald-400 font-semibold truncate mt-0.5 font-mono">
                  {httpsConfig?.panelUrl || `https://${currentHost}`}
                </div>
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>TLS Active</span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{tr('Сертификат', 'Certificate')}</div>
                <div className="text-slate-900 dark:text-white font-semibold truncate mt-0.5">
                  {httpsConfig?.activeCertificateName || 'ECC P-256 / SHA-384'}
                </div>
                <div className="text-[11px] text-blue-600 dark:text-blue-400 mt-1">ECDSA / RSA</div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{tr('Набор шифров', 'Cipher Suite')}</div>
                <div className="text-slate-900 dark:text-white font-semibold truncate mt-0.5 font-mono">
                  {httpsConfig?.cipherSuite || 'TLS_AES_256_GCM_SHA384'}
                </div>
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">256-bit AEAD</div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">HTTP/2 &amp; HSTS</div>
                <div className="text-slate-900 dark:text-white font-semibold truncate mt-0.5">
                  {httpsConfig?.hstsEnabled ? 'HSTS: 63072000s' : tr('HSTS Отключён', 'HSTS Disabled')}
                </div>
                <div className="text-[11px] text-purple-600 dark:text-purple-400 mt-1">
                  {httpsConfig?.http2Enabled ? 'HTTP/2 ON' : 'HTTP/1.1'}
                </div>
              </div>
            </div>
          </div>

          {/* Toggles + Binding */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  {tr('Параметры безопасности HTTPS', 'HTTPS Hardening Options')}
                </h4>
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    key: 'enforceHttpsRedirect' as const,
                    title: tr('Принудительный редирект HTTP → HTTPS (301)', 'Force HTTP → HTTPS Redirect (301)'),
                    desc: tr('Перенаправлять незащищённый трафик на HTTPS.', 'Automatically upgrade plain HTTP traffic to HTTPS.'),
                  },
                  {
                    key: 'hstsEnabled' as const,
                    title: 'HSTS (Strict-Transport-Security)',
                    desc: tr('Заголовок max-age=63072000 от атак SSL Stripping.', 'Enforces max-age=63072000 against downgrade attacks.'),
                  },
                  {
                    key: 'http2Enabled' as const,
                    title: tr('Протокол HTTP/2 (ALPN h2)', 'HTTP/2 Multiplexing (ALPN h2)'),
                    desc: tr('Ускоряет загрузку интерфейса панели.', 'Speeds up panel asset delivery over a single connection.'),
                  },
                  {
                    key: 'ocspStapling' as const,
                    title: 'OCSP Stapling',
                    desc: tr('Кэширование проверки статуса сертификата на сервере.', 'Caches certificate revocation proof at the edge.'),
                  },
                ].map((item) => {
                  const enabled = Boolean(httpsConfig?.[item.key]);
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const nextVal = !enabled;
                          setHttpsConfig((prev) => (prev ? { ...prev, [item.key]: nextVal } : null));
                          handleUpdateHttps({ [item.key]: nextVal });
                        }}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                          enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white transition-transform transform mt-1 ${
                            enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-xs">
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 mb-3">
                  <Award className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  {tr('Привязка SSL-сертификата к панели', 'Panel SSL Certificate Binding')}
                </h4>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">
                      {tr('Активный сертификат:', 'Active Certificate:')}
                    </label>
                    <select
                      value={httpsConfig?.activeCertificateId || ''}
                      onChange={(e) => {
                        const selCert = certificates.find((c) => c.id === e.target.value);
                        if (selCert) {
                          handleUpdateHttps({
                            activeCertificateId: selCert.id,
                            activeCertificateName: `${selCert.domain} (${selCert.issuer})`,
                            activeDomain: selCert.domain,
                            panelUrl: `https://${selCert.domain}`,
                          });
                        }
                      }}
                      className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    >
                      {certificates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.domain} [{c.keyType}] — {c.daysRemaining} {tr('дн.', 'd left')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{tr('Домен / IP:', 'Host / IP:')}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono">{currentHost}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{tr('HTTPS порт:', 'SSL Port:')}</span>
                      <span className="text-slate-900 dark:text-white font-mono">
                        {httpsConfig?.sslPort || 443}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{tr('Автопродление:', 'Auto-Renew:')}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">Certbot Timer</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPanelCertModal(true)}
                    className="flex-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr('Выпустить для панели', 'Issue Panel Cert')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('ssl')}
                    className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    {tr('Все сертификаты', 'All Certs')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiFetch('/api/vps/https/apply-main-cert', { method: 'POST' });
                      const data = await res.json();
                      if (data.success) {
                        notify('success', data.message);
                      } else {
                        notify('error', data.error || tr('Ошибка применения сертификата', 'Failed to apply certificate'));
                      }
                    } catch {
                      notify('error', tr('Ошибка связи с сервером', 'Server connection error'));
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{tr('Применить основной сертификат сервера', 'Apply Server Primary SSL Certificate')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Nginx Editor */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="p-3.5 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-semibold text-slate-900 dark:text-white font-mono">
                  /etc/nginx/sites-available/default
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={copyNginxConfig}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedConfig ? <CheckCheck className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedConfig ? tr('Скопировано', 'Copied') : tr('Копировать', 'Copy')}</span>
                </button>

                <button
                  onClick={handleApplyNginxConfig}
                  disabled={isSavingHttps}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCw className={`w-3.5 h-3.5 ${isSavingHttps ? 'animate-spin' : ''}`} />
                  <span>{isSavingHttps ? tr('Применение...', 'Applying...') : tr('Применить и перезапустить Nginx', 'Apply & Reload Nginx')}</span>
                </button>
              </div>
            </div>

            <div className="p-3.5 bg-slate-900">
              <textarea
                value={nginxDraftConfig}
                onChange={(e) => setNginxDraftConfig(e.target.value)}
                rows={12}
                className="w-full bg-slate-950 text-emerald-300 font-mono text-xs p-3 rounded-lg border border-slate-800 focus:outline-none focus:border-emerald-500 leading-relaxed resize-y"
                spellCheck={false}
              />
            </div>

            {httpsApplyLog && (
              <div className="p-3.5 bg-slate-950 border-t border-slate-800">
                <div className="text-xs text-slate-400 font-medium mb-1.5 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tr('Результат проверки и перезапуска Nginx:', 'Nginx test & reload output:')}</span>
                </div>
                <pre className="text-xs text-emerald-300 font-mono bg-slate-900 p-3 rounded-lg border border-slate-800 overflow-x-auto whitespace-pre-wrap">
                  {httpsApplyLog}
                </pre>
              </div>
            )}
          </div>

          {/* Diagnostics */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-2">
              <Terminal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {tr('Экспресс-диагностика HTTPS и Nginx', 'HTTPS & Nginx Diagnostics')}
            </h4>
            <div className="flex flex-wrap gap-2 mb-3">
              {[
                { cmd: `curl -I http://${currentHost}`, label: tr('Тест HTTP → HTTPS (301)', 'Test HTTP → HTTPS (301)') },
                { cmd: `curl -Ik https://${currentHost}`, label: tr('Заголовки HTTPS / HSTS', 'Check HTTPS / HSTS Headers') },
                { cmd: 'nginx -t', label: 'nginx -t' },
              ].map((t) => (
                <button
                  key={t.cmd}
                  onClick={() => handleRunSslTest(t.cmd)}
                  disabled={isTestingSsl}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {(testTerminalOutput || isTestingSsl) && (
              <div className="bg-slate-900 border border-slate-800 rounded-lg p-3.5">
                <div className="text-xs text-slate-400 mb-1 flex items-center justify-between font-mono">
                  <span className="text-sky-400">$ {activeTestCmd}</span>
                  {isTestingSsl && <span className="text-amber-400">{tr('Выполнение...', 'Running...')}</span>}
                </div>
                <pre className="text-xs text-emerald-300 font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {testTerminalOutput}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SSL Certificates */}
      {activeTab === 'ssl' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="p-4 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {tr("SSL / TLS сертификаты (Let's Encrypt / OpenSSL)", "SSL / TLS Certificates (Let's Encrypt / OpenSSL)")}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr('Управление доменными и IP-сертификатами сервера.', 'Manage domain and IP SSL/TLS certificates.')}
              </p>
            </div>
            <button
              onClick={() => setShowIssueSsl(true)}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('Выпустить сертификат', 'Issue Certificate')}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4">{tr('Домен / IP', 'Domain / IP')}</th>
                  <th className="py-2.5 px-4">{tr('SAN Имена', 'SAN Names')}</th>
                  <th className="py-2.5 px-4">{tr('Издатель', 'Issuer')}</th>
                  <th className="py-2.5 px-4">{tr('Ключ', 'Key Type')}</th>
                  <th className="py-2.5 px-4">{tr('Действителен до', 'Expires')}</th>
                  <th className="py-2.5 px-4">{tr('Осталось', 'Remaining')}</th>
                  <th className="py-2.5 px-4 text-right">{tr('Действия', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {certificates.map((cert) => (
                  <tr key={cert.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-emerald-700 dark:text-emerald-400 font-mono">
                      {cert.domain}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 font-mono">
                      {cert.altNames.length > 0 ? cert.altNames.join(', ') : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">{cert.issuer}</td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                        {cert.keyType}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatDateTime(cert.validTo)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                          cert.daysRemaining > 30
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                        }`}
                      >
                        {cert.daysRemaining} {tr('дн.', 'days')}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleRenewSsl(cert.id)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-950/60 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                          title={tr('Продлить', 'Renew')}
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmDeleteCert(cert)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 transition-colors cursor-pointer"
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
      )}

      {/* TAB 3: Packages */}
      {activeTab === 'packages' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="p-4 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                {tr('Системные пакеты (APT)', 'System Packages (APT)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  `Всего: ${packages.length} · Доступно обновлений: ${upgradableCount}`,
                  `Total: ${packages.length} · Updates available: ${upgradableCount}`
                )}
              </p>
            </div>

            <button
              onClick={handleUpgradeAll}
              disabled={upgradableCount === 0}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{tr('Обновить все пакеты', 'Upgrade All Packages')}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 font-medium border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4">{tr('Пакет', 'Package')}</th>
                  <th className="py-2.5 px-4">{tr('Раздел', 'Section')}</th>
                  <th className="py-2.5 px-4">{tr('Установлен', 'Current')}</th>
                  <th className="py-2.5 px-4">{tr('Доступен', 'Latest')}</th>
                  <th className="py-2.5 px-4">{tr('Статус', 'Status')}</th>
                  <th className="py-2.5 px-4 text-right">{tr('Действие', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {packages.map((pkg) => (
                  <tr key={pkg.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                      <div>{pkg.name}</div>
                      {pkg.description && (
                        <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400 truncate max-w-xs">
                          {pkg.description}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px]">
                        {pkg.section}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">{pkg.currentVersion}</td>
                    <td className="py-2.5 px-4 font-mono">
                      {pkg.updateAvailable ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">{pkg.latestVersion}</span>
                      ) : (
                        <span className="text-slate-400">{tr('Актуально', 'Up to date')}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      {pkg.updateAvailable ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-[11px] font-medium">
                          {tr('Доступно', 'Update')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-medium">
                          OK
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {pkg.updateAvailable ? (
                        <button
                          onClick={() => handleUpgradePackage(pkg.name)}
                          className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium cursor-pointer"
                        >
                          {tr('Обновить', 'Upgrade')}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: System & Reboot */}
      {activeTab === 'system' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <Power className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Перезагрузка VPS-сервера', 'Reboot VPS Server')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr('Штатная перезагрузка ОС (systemctl reboot)', 'Graceful OS reboot (systemctl reboot)')}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {tr(
                `Команда выполнит штатную перезагрузку хоста ${currentHost}. Сетевые сокеты будут корректно закрыты, а службы перезапущены.`,
                `Sends a graceful reboot command to ${currentHost}. Open sockets flush cleanly and systemd services restart automatically.`
              )}
            </p>

            <button
              onClick={() => setShowRebootModal(true)}
              className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Power className="w-4 h-4" />
              <span>{tr('Перезагрузить сервер', 'Reboot Server')}</span>
            </button>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Перезапуск системных служб', 'Restart Systemd Services')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr('Быстрый перезапуск демонов без остановки ОС', 'Reload individual daemons without rebooting')}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {[
                { name: 'nginx', label: tr('Веб-сервер Nginx', 'Nginx Web Server') },
                { name: 'ssh', label: tr('SSH-сервер', 'OpenSSH Daemon') },
                { name: 'wg-quick@wg0', label: tr('VPN WireGuard', 'WireGuard VPN') },
                { name: 'docker', label: 'Docker Engine' },
                { name: 'postgresql', label: 'PostgreSQL' },
                { name: 'cron', label: tr('Планировщик Cron', 'Cron Scheduler') },
              ].map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800"
                >
                  <div>
                    <div className="text-xs text-slate-900 dark:text-white font-semibold font-mono">{s.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</div>
                  </div>
                  <button
                    onClick={() => handleRestartService(s.name)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>{tr('Перезапуск', 'Restart')}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Password & Auth Hardening (No Biometrics / Passkeys) */}
      {activeTab === 'auth' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Смена пароля администратора', 'Change Administrator Password')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(
                    'При смене пароля все остальные активные сессии будут автоматически завершены.',
                    'Changing the password automatically revokes all other active sessions.'
                  )}
                </p>
              </div>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {tr('Текущий пароль', 'Current Password')}
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {tr('Новый пароль (мин. 10 символов, буквы A-z + цифры/символы)', 'New Password (min 10 chars, mixed case + digit/symbol)')}
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {tr('Подтвердите новый пароль', 'Confirm New Password')}
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isUpdatingPassword}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {isUpdatingPassword ? tr('Сохранение...', 'Updating...') : tr('Обновить пароль', 'Update Password')}
              </button>
            </form>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr('Политика защиты веб-панели', 'Panel Authentication & Port Shield')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr('Криптографическая и сетевая защита входа', 'Cryptographic & perimeter enforcement policy')}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Хэширование паролей:', 'Password KDF:')}</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white text-right">
                  {securitySummary?.algorithm || 'scrypt (N=16384) + HMAC-SHA256'}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Защита от перебора:', 'Brute-Force Lockout:')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {securitySummary?.bruteForceLockoutAttempts || 5} {tr('попыток → бан на', 'attempts →')} {securitySummary?.lockoutMinutes || 15} {tr('мин', 'min')}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Срок жизни токена:', 'Session TTL:')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {securitySummary?.sessionTtlHours || 12} {tr('ч (только в RAM, Bearer)', 'h (in-memory Bearer)')}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Активные сессии:', 'Active Sessions:')}</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {securitySummary?.activeSessionsCount ?? 1}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Фильтрация инъекций:', 'Injection & Scanner Shield:')}</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {tr('Активна (SQLi / XSS / Prototype / 401 Lock)', 'Active (SQLi / XSS / Prototype / 401 Lock)')}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade Terminal Output Modal */}
      {upgradeLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <Terminal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{tr('Журнал APT', 'APT Output Log')}</span>
              </div>
              <button onClick={() => setUpgradeLog(null)} className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-4 bg-slate-950 text-xs font-mono text-emerald-300 whitespace-pre-wrap max-h-96 overflow-y-auto leading-relaxed">
              {upgradeLog}
            </pre>
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0F1623] border-t border-slate-200 dark:border-slate-800 text-right">
              <button
                onClick={() => setUpgradeLog(null)}
                className="px-3.5 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {tr('Закрыть', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete SSL Modal */}
      {confirmDeleteCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Удалить SSL-сертификат?', 'Delete SSL Certificate?')}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tr(
                `Сертификат для ${confirmDeleteCert.domain} будет удалён с сервера.`,
                `The certificate for ${confirmDeleteCert.domain} will be removed from the server.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCert(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium cursor-pointer"
              >
                {tr('Отмена', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSsl}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {tr('Удалить', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Issue SSL Modal */}
      {showIssueSsl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-2xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {tr("Выпуск SSL-сертификата", "Issue SSL Certificate")}
            </h3>
            <form onSubmit={handleIssueSsl} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {tr('Домен или IP-адрес', 'Domain or IP Address')}
                </label>
                <input
                  type="text"
                  value={newSslDomain}
                  onChange={(e) => setNewSslDomain(e.target.value)}
                  placeholder="server.example.com"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {tr('Дополнительные SAN (через запятую)', 'Alternate SANs (comma-separated)')}
                </label>
                <input
                  type="text"
                  value={newSslAltNames}
                  onChange={(e) => setNewSslAltNames(e.target.value)}
                  placeholder="www.example.com, api.example.com"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {tr('Алгоритм ключа', 'Key Type')}
                </label>
                <select
                  value={newSslKeyType}
                  onChange={(e) => setNewSslKeyType(e.target.value as 'ECDSA P-256' | 'RSA 2048' | 'RSA 4096')}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="ECDSA P-256">ECDSA P-256</option>
                  <option value="RSA 2048">RSA 2048</option>
                  <option value="RSA 4096">RSA 4096</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIssueSsl(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  {tr('Выпустить', 'Issue')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reboot Modal */}
      {showRebootModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-rose-300 dark:border-rose-500/40 rounded-xl p-5 shadow-2xl">
            <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-400 mb-2 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              {tr('Подтвердите перезагрузку сервера', 'Confirm Server Reboot')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mb-4">
              {tr(
                `Хост ${currentHost} будет перезагружен. Активные SSH-сессии и VPN-туннели временно прервутся.`,
                `Host ${currentHost} will reboot. Active SSH sessions and VPN tunnels will temporarily disconnect.`
              )}
            </p>

            {isRebooting ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-10 h-10 rounded-full border-4 border-rose-500/20 border-t-rose-500 animate-spin mx-auto" />
                <div className="text-xs text-rose-600 dark:text-rose-400 font-semibold">
                  {tr('Выполняется перезагрузка...', 'Rebooting server...')}
                </div>
                <div className="text-xs text-slate-500">
                  {tr(`Ожидание сети: ${rebootCountdown} сек`, `Waiting for network: ${rebootCountdown}s`)}
                </div>
              </div>
            ) : (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRebootModal(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleReboot}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {tr('Перезагрузить сейчас', 'Reboot Now')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Panel SSL Issue Modal */}
      {showPanelCertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {tr('Выпуск SSL-сертификата для панели', 'Issue Panel SSL Certificate')}
              </h3>
              <button onClick={() => setShowPanelCertModal(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleIssuePanelCert} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {tr('Домен или IP-адрес панели:', 'Panel Domain or IP Address:')}
                </label>
                <input
                  type="text"
                  value={panelCertDomain}
                  onChange={(e) => setPanelCertDomain(e.target.value)}
                  placeholder="panel.example.com"
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 font-mono"
                  required
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPanelCertModal(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  {tr('Сгенерировать и привязать', 'Generate & Bind')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

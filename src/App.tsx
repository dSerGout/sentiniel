import React, { useState, useEffect, useCallback, useRef } from 'react';
import type {
  SystemMetrics,
  IncomingRequest,
  DdosStatus,
  BlockedIp,
  WhitelistItem,
  SecurityConfig,
  BackupItem,
  BackupScheduleConfig,
  SshConfig,
  SystemTweaks,
  FirewallRule,
  VpnServerConfig,
} from './types.ts';
import { Header, type ActiveTabType } from './components/Header.tsx';
import { DdosBanner } from './components/DdosBanner.tsx';
import { MetricsCards } from './components/MetricsCards.tsx';
import { TrafficAnalysis } from './components/TrafficAnalysis.tsx';
import { SecurityCenter } from './components/SecurityCenter.tsx';
import { SshTerminal } from './components/SshTerminal.tsx';
import { VpsTweaks } from './components/VpsTweaks.tsx';
import { VpnManager } from './components/VpnManager.tsx';
import { BackupManager } from './components/BackupManager.tsx';
import { ServicesStatusModal } from './components/ServicesStatusModal.tsx';
import { ProcessAndPortManager } from './components/ProcessAndPortManager.tsx';
import { FileExplorer } from './components/FileExplorer.tsx';
import { CronManager } from './components/CronManager.tsx';
import { ServerSettings } from './components/ServerSettings.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { AiManager } from './components/AiManager.tsx';
import { apiFetch, clearAuthToken, setAuthToken, setUnauthorizedHandler } from './utils/apiClient.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTabType>('overview');

  // Authentication state (token stays strictly in JS memory)
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [setupRequired, setSetupRequired] = useState<boolean>(false);
  const [authUser, setAuthUser] = useState<string>('admin');

  // Server data state
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [ddosStatus, setDdosStatus] = useState<DdosStatus | null>(null);
  const [recentRequests, setRecentRequests] = useState<IncomingRequest[]>([]);
  const [securityConfig, setSecurityConfig] = useState<SecurityConfig | null>(null);
  const [blockedIps, setBlockedIps] = useState<BlockedIp[]>([]);
  const [whitelist, setWhitelist] = useState<WhitelistItem[]>([]);
  const [sshConfig, setSshConfig] = useState<SshConfig | null>(null);
  const [systemTweaks, setSystemTweaks] = useState<SystemTweaks | null>(null);
  const [firewallRules, setFirewallRules] = useState<FirewallRule[]>([]);
  const [vpnConfig, setVpnConfig] = useState<VpnServerConfig | null>(null);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [backupSchedule, setBackupSchedule] = useState<BackupScheduleConfig | null>(null);

  const [isServicesModalOpen, setIsServicesModalOpen] = useState(false);

  // Register global 401 handler
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setIsAuthenticated(false);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Check panel auth & initial setup status on mount
  const checkAuthStatus = useCallback(async () => {
    setAuthChecking(true);
    try {
      const res = await apiFetch('/api/vps/auth/status');
      if (res.ok) {
        const data = await res.json();
        setSetupRequired(Boolean(data.setupRequired));
        setIsAuthenticated(Boolean(data.authenticated));
        if (data.username) setAuthUser(data.username);
      }
    } catch {
      setIsAuthenticated(false);
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  const fetchSystemMetrics = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/system');
      if (res.ok) {
        const data: SystemMetrics = await res.json();
        setMetrics(data);
      }
    } catch (err) {
      console.error('Metrics error:', err);
    }
  }, [isAuthenticated]);

  const fetchTrafficData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/traffic');
      if (res.ok) {
        const data = await res.json();
        setDdosStatus(data.ddosStatus);
        setRecentRequests(data.recentRequests || []);
        if (typeof data.activeDefenseEnabled === 'boolean') {
          setSecurityConfig((prev) =>
            prev ? { ...prev, activeDefenseEnabled: data.activeDefenseEnabled } : null
          );
        }
      }
    } catch (err) {
      console.error('Traffic error:', err);
    }
  }, [isAuthenticated]);

  const fetchSecurityData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/security');
      if (res.ok) {
        const data = await res.json();
        setSecurityConfig(data.config);
        setBlockedIps(data.blockedIps || []);
      }
    } catch (err) {
      console.error('Security error:', err);
    }
  }, [isAuthenticated]);

  const fetchWhitelistData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/whitelist');
      if (res.ok) {
        const data = await res.json();
        setWhitelist(data.whitelist || []);
      }
    } catch (err) {
      console.error('Whitelist error:', err);
    }
  }, [isAuthenticated]);

  const fetchSshData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/ssh/config');
      if (res.ok) {
        const data: SshConfig = await res.json();
        setSshConfig(data);
      }
    } catch (err) {
      console.error('SSH config error:', err);
    }
  }, [isAuthenticated]);

  const fetchTweaksData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/tweaks');
      if (res.ok) {
        const data: SystemTweaks = await res.json();
        setSystemTweaks(data);
      }
    } catch (err) {
      console.error('Tweaks error:', err);
    }
  }, [isAuthenticated]);

  const fetchFirewallData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/firewall');
      if (res.ok) {
        const data = await res.json();
        setFirewallRules(data.rules || []);
      }
    } catch (err) {
      console.error('Firewall error:', err);
    }
  }, [isAuthenticated]);

  const fetchVpnData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/vpn');
      if (res.ok) {
        const data: VpnServerConfig = await res.json();
        setVpnConfig(data);
      }
    } catch (err) {
      console.error('VPN error:', err);
    }
  }, [isAuthenticated]);

  const fetchBackupsData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/vps/backups');
      if (res.ok) {
        const data = await res.json();
        setBackups(data.backups || []);
        setBackupSchedule(data.schedule || null);
      }
    } catch (err) {
      console.error('Backups error:', err);
    }
  }, [isAuthenticated]);

  // Lazy load per active tab when authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeTab === 'overview') {
      fetchSystemMetrics();
      fetchTrafficData();
      fetchSecurityData();
    } else if (activeTab === 'traffic') {
      fetchTrafficData();
    } else if (activeTab === 'security') {
      fetchSecurityData();
      fetchWhitelistData();
    } else if (activeTab === 'ssh') {
      fetchSshData();
    } else if (activeTab === 'tweaks') {
      fetchTweaksData();
      fetchFirewallData();
    } else if (activeTab === 'vpn') {
      fetchVpnData();
    } else if (activeTab === 'backups') {
      fetchBackupsData();
    }
  }, [
    isAuthenticated,
    activeTab,
    fetchSystemMetrics,
    fetchTrafficData,
    fetchSecurityData,
    fetchWhitelistData,
    fetchSshData,
    fetchTweaksData,
    fetchFirewallData,
    fetchVpnData,
    fetchBackupsData,
  ]);

  // Real-time 1s telemetry polling
  const isFetchingRef = useRef(false);
  useEffect(() => {
    if (!isAuthenticated) return;
    let timer: ReturnType<typeof setInterval> | null = null;

    const pollData = async () => {
      if (isFetchingRef.current) return;
      isFetchingRef.current = true;
      try {
        if (activeTab === 'overview') {
          await Promise.all([fetchSystemMetrics(), fetchTrafficData()]);
        } else if (activeTab === 'traffic') {
          await fetchTrafficData();
        }
      } finally {
        isFetchingRef.current = false;
      }
    };

    if (activeTab === 'overview' || activeTab === 'traffic') {
      timer = setInterval(pollData, 1000);
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isAuthenticated, activeTab, fetchTrafficData, fetchSystemMetrics]);

  // Handlers
  const handleToggleDefense = async (enabled: boolean) => {
    try {
      const res = await apiFetch('/api/vps/security/toggle-defense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        await Promise.all([fetchSecurityData(), fetchTrafficData()]);
      }
    } catch (err) {
      console.error('Toggle defense error:', err);
    }
  };

  const handleBlockIp = async (ip: string, reason: string) => {
    try {
      const res = await apiFetch('/api/vps/security/block-ip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip, reason }),
      });
      if (res.ok) {
        await fetchSecurityData();
      }
    } catch (err) {
      console.error('Block IP error:', err);
    }
  };

  const handleUnblockIp = async (ip: string) => {
    try {
      const res = await apiFetch('/api/vps/security/unblock-ip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip }),
      });
      if (res.ok) {
        await fetchSecurityData();
      }
    } catch (err) {
      console.error('Unblock IP error:', err);
    }
  };

  const handleAddWhitelist = async (item: { ipOrCidr: string; comment: string; isVpnGateway?: boolean }) => {
    try {
      const res = await apiFetch('/api/vps/whitelist/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item),
      });
      if (res.ok) {
        await Promise.all([fetchWhitelistData(), fetchSecurityData()]);
      }
    } catch (err) {
      console.error('Add whitelist error:', err);
    }
  };

  const handleDeleteWhitelist = async (id: string) => {
    try {
      const res = await apiFetch(`/api/vps/whitelist/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchWhitelistData();
      }
    } catch (err) {
      console.error('Delete whitelist error:', err);
    }
  };

  const handleUpdateSshConfig = async (updated: Partial<SshConfig>) => {
    try {
      const res = await apiFetch('/api/vps/ssh/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      if (res.ok) {
        await Promise.all([fetchSshData(), fetchFirewallData()]);
      }
    } catch (err) {
      console.error('Update SSH error:', err);
    }
  };

  const handleGenerateSshKeys = async () => {
    try {
      const res = await apiFetch('/api/vps/ssh/generate-keys', { method: 'POST' });
      if (res.ok) {
        await fetchSshData();
      }
    } catch (err) {
      console.error('Generate SSH keys error:', err);
    }
  };

  const handleUpdateTweaks = async (updated: Partial<SystemTweaks>) => {
    try {
      const res = await apiFetch('/api/vps/tweaks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      if (res.ok) {
        await fetchTweaksData();
      }
    } catch (err) {
      console.error('Save tweaks error:', err);
    }
  };

  const handleAddFirewallRule = async (rule: {
    port: number;
    protocol: 'tcp' | 'udp';
    action: 'allow' | 'limit' | 'deny';
    comment: string;
  }) => {
    try {
      const res = await apiFetch('/api/vps/firewall/rule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rule),
      });
      if (res.ok) {
        await fetchFirewallData();
      }
    } catch (err) {
      console.error('Add firewall rule error:', err);
    }
  };

  const handleDeleteFirewallRule = async (id: string) => {
    try {
      const res = await apiFetch(`/api/vps/firewall/rule/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchFirewallData();
      }
    } catch (err) {
      console.error('Delete firewall rule error:', err);
    }
  };

  const handleAddVpnPeer = async (name: string, protocol: 'WireGuard' | 'Xray (VLESS)' | 'Shadowsocks') => {
    try {
      const res = await apiFetch('/api/vps/vpn/add-peer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, protocol }),
      });
      if (res.ok) {
        await fetchVpnData();
      }
    } catch (err) {
      console.error('Add VPN peer error:', err);
    }
  };

  const handleDeleteVpnPeer = async (id: string) => {
    try {
      const res = await apiFetch(`/api/vps/vpn/peer/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchVpnData();
      }
    } catch (err) {
      console.error('Delete VPN peer error:', err);
    }
  };

  const handleClearLogs = async () => {
    try {
      const res = await apiFetch('/api/vps/traffic/clear', { method: 'POST' });
      if (res.ok) {
        setRecentRequests([]);
      }
    } catch (err) {
      console.error('Clear logs error:', err);
    }
  };

  const handleUpdateSchedule = async (newSchedule: Partial<BackupScheduleConfig>) => {
    const res = await apiFetch('/api/vps/backups/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSchedule),
    });
    if (res.ok) {
      await fetchBackupsData();
    }
  };

  const handleCreateBackup = async (
    type: BackupItem['type'],
    storageLocation: BackupItem['storageLocation']
  ) => {
    const res = await apiFetch('/api/vps/backups/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, storageLocation }),
    });
    if (res.ok) {
      await fetchBackupsData();
    }
  };

  const handleDeleteBackup = async (id: string) => {
    try {
      const res = await apiFetch(`/api/vps/backups/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchBackupsData();
      }
    } catch (err) {
      console.error('Delete backup error:', err);
    }
  };

  const handleRestoreBackup = async (id: string) => {
    const res = await apiFetch(`/api/vps/backups/${id}/restore`, { method: 'POST' });
    if (!res.ok) {
      throw new Error('Restore failed');
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/vps/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearAuthToken();
    setIsAuthenticated(false);
    checkAuthStatus();
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthModal
        isOpen={true}
        setupRequired={setupRequired}
        isPageBarrier={true}
        onAuthenticated={(username, token) => {
          setAuthToken(token);
          setAuthUser(username);
          setSetupRequired(false);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  return (
    <>
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        ddosStatus={ddosStatus}
        securityConfig={securityConfig}
        hostname={metrics?.hostname || 'vps-node'}
        uptimeSeconds={metrics?.uptimeSeconds}
        username={authUser}
        onLogout={handleLogout}
      >
        {(activeTab === 'overview' || activeTab === 'traffic') && (
          <DdosBanner
            ddosStatus={ddosStatus}
            securityConfig={securityConfig}
            onToggleDefense={handleToggleDefense}
          />
        )}

        {activeTab === 'overview' && (
          <div className="space-y-5">
            <MetricsCards
              metrics={metrics}
              onOpenServicesModal={() => setIsServicesModalOpen(true)}
            />
            <TrafficAnalysis
              requests={recentRequests}
              ddosStatus={ddosStatus}
              securityConfig={securityConfig}
              onClearLogs={handleClearLogs}
              onBlockIp={handleBlockIp}
            />
          </div>
        )}

        {activeTab === 'processes' && <ProcessAndPortManager />}

        {activeTab === 'ssh' && (
          <SshTerminal
            sshConfig={sshConfig}
            onUpdateConfig={handleUpdateSshConfig}
            onGenerateKeys={handleGenerateSshKeys}
          />
        )}

        {activeTab === 'files' && <FileExplorer />}

        {activeTab === 'cron' && <CronManager />}

        {activeTab === 'settings' && <ServerSettings />}

        {activeTab === 'traffic' && (
          <TrafficAnalysis
            requests={recentRequests}
            ddosStatus={ddosStatus}
            securityConfig={securityConfig}
            onClearLogs={handleClearLogs}
            onBlockIp={handleBlockIp}
          />
        )}

        {activeTab === 'security' && (
          <SecurityCenter
            blockedIps={blockedIps}
            whitelist={whitelist}
            securityConfig={securityConfig}
            onToggleDefense={handleToggleDefense}
            onBlockIp={handleBlockIp}
            onUnblockIp={handleUnblockIp}
            onAddWhitelist={handleAddWhitelist}
            onDeleteWhitelist={handleDeleteWhitelist}
          />
        )}

        {activeTab === 'tweaks' && (
          <VpsTweaks
            tweaks={systemTweaks}
            firewallRules={firewallRules}
            onUpdateTweaks={handleUpdateTweaks}
            onAddFirewallRule={handleAddFirewallRule}
            onDeleteFirewallRule={handleDeleteFirewallRule}
          />
        )}

        {activeTab === 'vpn' && (
          <VpnManager
            vpnConfig={vpnConfig}
            onAddPeer={handleAddVpnPeer}
            onDeletePeer={handleDeleteVpnPeer}
          />
        )}

        {activeTab === 'backups' && (
          <BackupManager
            backups={backups}
            schedule={backupSchedule}
            onUpdateSchedule={handleUpdateSchedule}
            onCreateBackup={handleCreateBackup}
            onDeleteBackup={handleDeleteBackup}
            onRestoreBackup={handleRestoreBackup}
          />
        )}

        {activeTab === 'ai' && (
          <AiManager
            onServerMutated={() => {
              fetchSystemMetrics();
              fetchSecurityData();
              fetchWhitelistData();
              fetchSshData();
              fetchTweaksData();
              fetchFirewallData();
              fetchVpnData();
              fetchBackupsData();
            }}
          />
        )}
      </Header>

      <ServicesStatusModal
        isOpen={isServicesModalOpen}
        onClose={() => setIsServicesModalOpen(false)}
        services={metrics?.activeServices || []}
      />
    </>
  );
}

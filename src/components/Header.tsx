import React, { useState } from 'react';
import {
  Activity,
  Layers,
  Terminal,
  FolderOpen,
  Clock,
  Settings,
  Radio,
  ShieldAlert,
  Sliders,
  Shield,
  Database,
  Bot,
  LogOut,
  Sun,
  Moon,
  Languages,
  Menu,
  X,
  Server,
  User,
} from 'lucide-react';
import type { DdosStatus, SecurityConfig } from '../types.ts';
import { useApp } from '../contexts/AppContext.tsx';

export type ActiveTabType =
  | 'overview'
  | 'processes'
  | 'ssh'
  | 'files'
  | 'cron'
  | 'settings'
  | 'traffic'
  | 'security'
  | 'tweaks'
  | 'vpn'
  | 'backups'
  | 'ai';

interface SidebarAndTopBarProps {
  activeTab: ActiveTabType;
  setActiveTab: (tab: ActiveTabType) => void;
  ddosStatus: DdosStatus | null;
  securityConfig: SecurityConfig | null;
  hostname: string;
  uptimeSeconds?: number;
  username?: string;
  onLogout?: () => void;
  children: React.ReactNode;
}

export const Header: React.FC<SidebarAndTopBarProps> = ({
  activeTab,
  setActiveTab,
  ddosStatus,
  securityConfig,
  hostname,
  uptimeSeconds = 0,
  username = 'admin',
  onLogout,
  children,
}) => {
  const { lang, toggleLang, theme, toggleTheme, dict, tr } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navGroups: {
    groupLabel: string;
    items: { id: ActiveTabType; label: string; icon: React.ComponentType<{ className?: string }> }[];
  }[] = [
    {
      groupLabel: dict.nav.groups.infrastructure,
      items: [
        { id: 'overview', label: dict.nav.overview, icon: Activity },
        { id: 'processes', label: dict.nav.processes, icon: Layers },
        { id: 'ssh', label: dict.nav.ssh, icon: Terminal },
        { id: 'files', label: dict.nav.files, icon: FolderOpen },
      ],
    },
    {
      groupLabel: dict.nav.groups.networkSecurity,
      items: [
        { id: 'traffic', label: dict.nav.traffic, icon: Radio },
        { id: 'security', label: dict.nav.security, icon: ShieldAlert },
        { id: 'tweaks', label: dict.nav.tweaks, icon: Sliders },
        { id: 'vpn', label: dict.nav.vpn, icon: Shield },
      ],
    },
    {
      groupLabel: dict.nav.groups.automationAi,
      items: [
        { id: 'cron', label: dict.nav.cron, icon: Clock },
        { id: 'backups', label: dict.nav.backups, icon: Database },
        { id: 'ai', label: dict.nav.ai, icon: Bot },
        { id: 'settings', label: dict.nav.settings, icon: Settings },
      ],
    },
  ];

  const activeItemLabel =
    navGroups.flatMap((g) => g.items).find((i) => i.id === activeTab)?.label || dict.nav.overview;

  const formatCompactUptime = (sec: number) => {
    const days = Math.floor(sec / 86400);
    const hours = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (lang === 'ru') {
      return `${days}д ${hours.toString().padStart(2, '0')}ч ${mins.toString().padStart(2, '0')}м`;
    }
    return `${days}d ${hours.toString().padStart(2, '0')}h ${mins.toString().padStart(2, '0')}m`;
  };

  const handleSelectTab = (tab: ActiveTabType) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const renderSidebarNav = () => (
    <nav className="flex-1 px-3 py-4 space-y-6 overflow-y-auto">
      {navGroups.map((group) => (
        <div key={group.groupLabel} className="space-y-1">
          <div className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {group.groupLabel}
          </div>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer text-left ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  const isDefenseActive = securityConfig?.activeDefenseEnabled ?? false;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] sticky top-0 h-screen">
        {/* Brand Row */}
        <div className="h-14 px-5 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Server className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate leading-tight">
              {dict.brand.name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight">
              {dict.brand.subtitle}
            </div>
          </div>
        </div>

        {renderSidebarNav()}

        {/* Subtle Host Summary Footer inside Sidebar */}
        <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 text-xs space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>{tr('Хост', 'Host')}</span>
            <span className="font-mono text-slate-800 dark:text-slate-200 font-medium truncate max-w-[140px]">
              {hostname || 'localhost'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>{dict.topbar.uptime}</span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {formatCompactUptime(uptimeSeconds)}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                  <Server className="w-4 h-4" />
                </div>
                <span className="text-sm font-bold text-slate-900 dark:text-white">{dict.brand.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Bar (3 zones, <= 56px) */}
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          {/* Left: Hamburger + Contextual Title + Unboxed Metadata */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={dict.topbar.menu}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                {activeItemLabel}
              </h1>
              <span className="hidden md:inline text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">
                · <span className="font-mono tabular-nums">{ddosStatus?.currentRps ?? 0} RPS</span> ·{' '}
                <span className={isDefenseActive ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                  {isDefenseActive ? dict.topbar.defenseActive : dict.topbar.defenseAudit}
                </span>
              </span>
            </div>
          </div>

          {/* Right: Language Switcher, Theme Switcher, User + Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={tr('Переключить язык (RU / EN)', 'Switch language (RU / EN)')}
            >
              <Languages className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{lang.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title={theme === 'light' ? dict.topbar.switchThemeDark : dict.topbar.switchThemeLight}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
            </button>

            {onLogout && (
              <div className="flex items-center gap-2 pl-2 ml-1 border-l border-slate-200 dark:border-slate-800">
                <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-mono">{username}</span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 dark:hover:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title={dict.topbar.signOut}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{dict.topbar.signOut}</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Scrollable Content Area */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
          {children}
        </main>
      </div>
    </div>
  );
};

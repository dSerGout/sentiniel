import React from 'react';
import { ShieldCheck, Lock, Unlock } from 'lucide-react';
import type { DdosStatus, SecurityConfig } from '../types.ts';
import { useApp } from '../contexts/AppContext.tsx';

interface DdosBannerProps {
  ddosStatus: DdosStatus | null;
  securityConfig: SecurityConfig | null;
  onToggleDefense: (enabled: boolean) => void;
}

export const DdosBanner: React.FC<DdosBannerProps> = ({
  ddosStatus,
  securityConfig,
  onToggleDefense,
}) => {
  const { tr } = useApp();
  if (!ddosStatus) return null;

  const { currentRps, peakRps, baselineRps } = ddosStatus;
  const isDefenseActive = securityConfig?.activeDefenseEnabled ?? false;

  return (
    <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 transition-colors">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`p-2.5 rounded-xl border shrink-0 ${
              isDefenseActive
                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                : 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20 text-blue-600 dark:text-blue-400'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr('Сетевая защита и фильтрация трафика', 'Network Protection & Traffic Filtering')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Доверенный VPN-трафик (WireGuard / Xray) пропускается свободно · Базовая нагрузка:',
                'Trusted VPN tunnels (WireGuard / Xray) bypass throttling · Baseline:'
              )}{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {baselineRps} req/s
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <div className="flex items-center gap-4 text-xs">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Текущий поток', 'Current RPS')}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {currentRps} RPS
              </div>
            </div>

            <div className="w-px h-7 bg-slate-200 dark:bg-slate-800" />

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Пик (60с)', 'Peak (60s)')}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {peakRps} RPS
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleDefense(!isDefenseActive)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 border cursor-pointer whitespace-nowrap ${
              isDefenseActive
                ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white'
                : 'bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            {isDefenseActive ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>
              {isDefenseActive
                ? tr('Блокировка 403 активна', 'Active Blocking (403)')
                : tr('Режим аудита (Dry-Run)', 'Audit Mode (Dry-Run)')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { X, Layers } from 'lucide-react';
import type { VpsService } from '../types.ts';
import { useApp } from '../contexts/AppContext.tsx';

interface ServicesStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  services: VpsService[];
}

export const ServicesStatusModal: React.FC<ServicesStatusModalProps> = ({
  isOpen,
  onClose,
  services,
}) => {
  const { tr } = useApp();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('Системные службы Systemd', 'Systemd Services Inspector')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr('Активные демоны и сервисы Linux VPS', 'Active Linux VPS daemons and runtime units')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {services.map((svc) => (
            <div
              key={svc.name}
              className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{svc.displayName}</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    · {tr('Активен', 'Active')}
                  </span>
                </div>
                <div className="text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                  {svc.name}.service · PID {svc.pid} · {svc.uptime}
                </div>
              </div>

              <div className="flex items-center gap-4 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                <span>
                  RAM: <strong className="text-slate-900 dark:text-white">{svc.memoryMb} MB</strong>
                </span>
                <span>
                  CPU: <strong className="text-slate-900 dark:text-white">{svc.cpuPercent}%</strong>
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{tr('Контроль через Systemd', 'Managed by Systemd')}</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg font-medium transition-colors cursor-pointer"
          >
            {tr('Закрыть', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
};

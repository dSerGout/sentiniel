import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Bot,
  Send,
  Settings,
  Play,
  Pause,
  RotateCcw,
  Check,
  X,
  Undo2,
  Trash2,
  Plus,
  Edit3,
  Zap,
  Shield,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Activity,
  Search,
  Layers,
} from 'lucide-react';
import type {
  AiManagerConfig,
  AiProviderConfig,
  AiProviderProtocol,
  AiServerAction,
  AiTask,
} from '../types.ts';
import { formatDateTime } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

interface AiManagerProps {
  onServerMutated?: () => void;
}

const PROVIDER_PRESETS: {
  label: string;
  name: string;
  protocol: AiProviderProtocol;
  baseUrl: string;
  model: string;
}[] = [
  { label: 'OpenAI', name: 'OpenAI API', protocol: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o' },
  { label: 'DeepSeek', name: 'DeepSeek API', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'OpenRouter', name: 'OpenRouter', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o' },
  { label: 'Anthropic', name: 'Anthropic Claude', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-3-5-sonnet-20241022' },
  { label: 'Gemini', name: 'Google Gemini', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash' },
  { label: 'Ollama (Local)', name: 'Local Ollama', protocol: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5-coder:14b' },
];

function formatDurationMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs.toString().padStart(2, '0')}:${remMins.toString().padStart(2, '0')}:${secs
      .toString()
      .padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export const AiManager: React.FC<AiManagerProps> = ({ onServerMutated }) => {
  const { tr } = useApp();
  const [subView, setSubView] = useState<'workspace' | 'settings'>('workspace');

  const [config, setConfig] = useState<AiManagerConfig>({
    activeProviderId: null,
    autoApply: true,
    customInstructions: '',
  });
  const [providers, setProviders] = useState<AiProviderConfig[]>([]);
  const [currentTasks, setCurrentTasks] = useState<AiTask[]>([]);
  const [completedTasks, setCompletedTasks] = useState<AiTask[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [nowTs, setNowTs] = useState<number>(Date.now());

  const [promptInput, setPromptInput] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [expandedSystemPrompts, setExpandedSystemPrompts] = useState<Record<string, boolean>>({});
  const [approvalSelection, setApprovalSelection] = useState<Record<string, Record<string, boolean>>>({});
  const [completedFilter, setCompletedFilter] = useState<string>('');
  const [busyTaskIds, setBusyTaskIds] = useState<Record<string, boolean>>({});

  // Provider form
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [provName, setProvName] = useState<string>('');
  const [provProtocol, setProvProtocol] = useState<AiProviderProtocol>('openai');
  const [provBaseUrl, setProvBaseUrl] = useState<string>('https://api.openai.com/v1');
  const [provApiKey, setProvApiKey] = useState<string>('');
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [provModel, setProvModel] = useState<string>('gpt-4o');
  const [provTemp, setProvTemp] = useState<number>(0.2);
  const [provMaxTokens, setProvMaxTokens] = useState<number>(30000);
  const [provStreamEnabled, setProvStreamEnabled] = useState<boolean>(true);
  const [savingProvider, setSavingProvider] = useState<boolean>(false);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);

  const [loadedSystemPrompts, setLoadedSystemPrompts] = useState<Record<string, string>>({});
  const [loadingPromptIds, setLoadingPromptIds] = useState<Record<string, boolean>>({});
  const stateVersionRef = useRef<number | null>(null);

  const [customInstrDraft, setCustomInstrDraft] = useState<string>('');
  const [instrSynced, setInstrSynced] = useState<boolean>(false);

  const QUICK_PROMPTS = [
    {
      label: tr('Диагностика ресурсов', 'Resource Diagnostics'),
      prompt: tr(
        'Проверь текущую нагрузку CPU, RAM, свободное место на диске и открытые порты на сервере. Дай краткий отчёт.',
        'Check current CPU, RAM, disk space usage, and open ports on the server. Provide a concise report.'
      ),
    },
    {
      label: tr('Оптимизация TCP BBR', 'Enable TCP BBR'),
      prompt: tr(
        'Оптимизируй сетевой стек сервера: включи TCP BBR, TCP Fast Open и установи swappiness=10.',
        'Optimize the server network stack: enable TCP BBR, TCP Fast Open, and set swappiness=10.'
      ),
    },
    {
      label: tr('Открыть порт 8080 в UFW', 'Allow UFW Port 8080'),
      prompt: tr(
        'Добавь правило UFW, разрешающее входящий TCP-трафик на порт 8080 с комментарием "App API".',
        'Add a UFW rule allowing inbound TCP traffic on port 8080 with comment "App API".'
      ),
    },
    {
      label: tr('Cron очистки логов', 'Cron Log Cleanup'),
      prompt: tr(
        'Создай ежедневную задачу Cron на 03:30 ночи для очистки журналов старше 7 дней в /var/log.',
        'Create a daily Cron job at 03:30 to purge logs older than 7 days in /var/log.'
      ),
    },
  ];

  const getActionBadgeLabel = (type: AiServerAction['type']): string => {
    switch (type) {
      case 'shell_exec': return 'BASH';
      case 'file_write': return tr('ФАЙЛ (ЗАПИСЬ)', 'FILE WRITE');
      case 'file_delete': return tr('ФАЙЛ (УДАЛЕНИЕ)', 'FILE DELETE');
      case 'firewall_add':
      case 'firewall_delete': return 'UFW';
      case 'security_block_ip':
      case 'security_unblock_ip':
      case 'security_toggle_defense':
      case 'whitelist_add':
      case 'whitelist_remove': return tr('БЕЗОПАСНОСТЬ', 'SECURITY');
      case 'tweaks_update': return 'SYSCTL';
      case 'ssh_config_update': return 'SSH';
      case 'cron_add':
      case 'cron_toggle':
      case 'cron_delete': return 'CRON';
      case 'pm2_action':
      case 'pm2_add': return 'PM2';
      case 'vpn_add_peer':
      case 'vpn_delete_peer': return 'VPN';
      case 'https_update': return 'NGINX / HTTPS';
      case 'service_restart': return 'SYSTEMD';
      case 'backup_create': return tr('БЭКАП', 'BACKUP');
      default: return String(type).toUpperCase();
    }
  };

  const notify = (type: 'success' | 'error' | 'info', text: string) => {
    setBannerMsg({ type, text });
    setTimeout(() => {
      setBannerMsg((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  };

  const fetchState = useCallback(async (forceFull = false) => {
    try {
      const url =
        !forceFull && stateVersionRef.current !== null
          ? `/api/vps/ai/state?version=${stateVersionRef.current}`
          : '/api/vps/ai/state';
      const res = await apiFetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.unchanged) return;
        if (typeof data.version === 'number') {
          stateVersionRef.current = data.version;
        }
        setConfig(data.config);
        setProviders(data.providers || []);
        setCurrentTasks(data.currentTasks || []);
        setCompletedTasks(data.completedTasks || []);
        if (!instrSynced) {
          setCustomInstrDraft(data.config?.customInstructions || '');
          setInstrSynced(true);
        }
      }
    } catch {
      // ignore background poll errors
    } finally {
      setLoading(false);
    }
  }, [instrSynced]);

  useEffect(() => {
    fetchState(true);
  }, [fetchState]);

  const hasLiveTasks = currentTasks.some(
    (t) => t.status === 'analyzing' || t.status === 'running' || t.status === 'awaiting_approval'
  );

  useEffect(() => {
    const intervalMs = hasLiveTasks ? 500 : 3000;
    const timer = setInterval(() => {
      fetchState(false);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [hasLiveTasks, fetchState]);

  useEffect(() => {
    const timer = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setApprovalSelection((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const task of currentTasks) {
        if (task.status === 'awaiting_approval' && !next[task.id]) {
          const map: Record<string, boolean> = {};
          for (const act of task.actions) map[act.id] = true;
          next[task.id] = map;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [currentTasks]);

  const activeProvider = providers.find((p) => p.id === config.activeProviderId) || null;

  const handleSelectActiveProvider = async (providerId: string) => {
    try {
      const res = await apiFetch('/api/vps/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeProviderId: providerId }),
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        const p = providers.find((item) => item.id === providerId);
        notify('info', tr(`Активный провайдер: ${p?.name || providerId}`, `Switched active provider to: ${p?.name || providerId}`));
      }
    } catch {
      notify('error', tr('Не удалось переключить провайдера', 'Failed to switch provider'));
    }
  };

  const handleToggleAutoApply = async () => {
    const nextVal = !config.autoApply;
    try {
      const res = await apiFetch('/api/vps/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoApply: nextVal }),
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        notify(
          'info',
          nextVal
            ? tr('Автоприменение включено: ИИ сразу применяет изменения.', 'Auto-apply enabled: AI applies actions immediately.')
            : tr('Режим согласования: требуется подтверждение (✓ / ✕).', 'Approval mode enabled: confirmation required before execution.')
        );
      }
    } catch {
      notify('error', tr('Не удалось обновить режим применения', 'Failed to update auto-apply mode'));
    }
  };

  const handleSaveCustomInstructions = async () => {
    try {
      const res = await apiFetch('/api/vps/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customInstructions: customInstrDraft }),
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        notify('success', tr('Системные правила сохранены.', 'Custom system rules saved.'));
      }
    } catch {
      notify('error', tr('Ошибка сохранения инструкций', 'Failed to save instructions'));
    }
  };

  const handleSubmitPrompt = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = promptInput.trim();
    if (!clean) return;
    if (!activeProvider) {
      notify('error', tr('Добавьте API-провайдера в разделе «Настройки API».', 'Please configure an API provider in "API Settings" first.'));
      setSubView('settings');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/vps/ai/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: clean, providerId: activeProvider.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify('error', data.error || tr('Не удалось создать задачу для ИИ', 'Failed to create AI task'));
      } else {
        setPromptInput('');
        await fetchState(true);
      }
    } catch {
      notify('error', tr('Ошибка связи при отправке запроса ИИ', 'Network error sending AI task'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSystemPrompt = async (task: AiTask) => {
    const nextOpen = !expandedSystemPrompts[task.id];
    setExpandedSystemPrompts((prev) => ({ ...prev, [task.id]: nextOpen }));
    if (nextOpen && !loadedSystemPrompts[task.id] && !task.systemPromptPreview && task.hasSystemPrompt) {
      setLoadingPromptIds((prev) => ({ ...prev, [task.id]: true }));
      try {
        const res = await apiFetch(`/api/vps/ai/tasks/${task.id}/prompt`);
        if (res.ok) {
          const data = await res.json();
          if (typeof data.systemPrompt === 'string') {
            setLoadedSystemPrompts((prev) => ({ ...prev, [task.id]: data.systemPrompt }));
          }
        }
      } catch {
        // ignore
      } finally {
        setLoadingPromptIds((prev) => ({ ...prev, [task.id]: false }));
      }
    }
  };

  const runTaskCommand = async (taskId: string, endpoint: string, body?: Record<string, unknown>, successMsg?: string) => {
    setBusyTaskIds((prev) => ({ ...prev, [taskId]: true }));
    try {
      const res = await apiFetch(`/api/vps/ai/tasks/${taskId}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify('error', data.error || tr('Операция не выполнена', 'Operation failed'));
      } else {
        if (successMsg) notify('success', successMsg);
        await fetchState(true);
        if (onServerMutated && (endpoint === 'approve' || endpoint === 'rollback')) {
          onServerMutated();
        }
      }
    } catch {
      notify('error', tr('Ошибка связи с сервером', 'Server connection error'));
    } finally {
      setBusyTaskIds((prev) => ({ ...prev, [taskId]: false }));
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await apiFetch(`/api/vps/ai/tasks/${taskId}`, { method: 'DELETE' });
      await fetchState(true);
    } catch {
      notify('error', tr('Не удалось удалить задачу', 'Failed to delete task'));
    }
  };

  const resetProviderForm = () => {
    setEditingProviderId(null);
    setProvName('');
    setProvProtocol('openai');
    setProvBaseUrl('https://api.openai.com/v1');
    setProvApiKey('');
    setProvModel('gpt-4o');
    setProvTemp(0.2);
    setProvMaxTokens(30000);
    setProvStreamEnabled(true);
    setShowApiKey(false);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provBaseUrl.trim() || !provModel.trim()) {
      notify('error', tr('Укажите URL API и модель.', 'Provide both Base URL and model name.'));
      return;
    }

    setSavingProvider(true);
    try {
      const url = editingProviderId
        ? `/api/vps/ai/providers/${editingProviderId}`
        : '/api/vps/ai/providers';
      const method = editingProviderId ? 'PUT' : 'POST';

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: provName.trim() || `${provModel.trim()} (${provProtocol})`,
          protocol: provProtocol,
          baseUrl: provBaseUrl.trim(),
          apiKey: provApiKey.trim(),
          model: provModel.trim(),
          temperature: provTemp,
          maxTokens: provMaxTokens,
          streamEnabled: provStreamEnabled,
          setActive: !editingProviderId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify('error', data.error || tr('Не удалось сохранить провайдера', 'Failed to save provider'));
      } else {
        notify(
          'success',
          editingProviderId
            ? tr('Настройки провайдера обновлены.', 'Provider updated.')
            : tr('API-провайдер добавлен и активирован.', 'API provider added and activated.')
        );
        resetProviderForm();
        await fetchState(true);
      }
    } catch {
      notify('error', tr('Ошибка сохранения провайдера', 'Error saving provider'));
    } finally {
      setSavingProvider(false);
    }
  };

  const handleStartEditProvider = (p: AiProviderConfig) => {
    setEditingProviderId(p.id);
    setProvName(p.name);
    setProvProtocol(p.protocol);
    setProvBaseUrl(p.baseUrl);
    setProvApiKey('');
    setProvModel(p.model);
    setProvTemp(p.temperature ?? 0.2);
    setProvMaxTokens(p.maxTokens ?? 30000);
    setProvStreamEnabled(p.streamEnabled !== false);
  };

  const handleDeleteProvider = async (id: string) => {
    try {
      const res = await apiFetch(`/api/vps/ai/providers/${id}`, { method: 'DELETE' });
      if (res.ok) {
        if (editingProviderId === id) resetProviderForm();
        await fetchState(true);
        notify('info', tr('API-провайдер удалён.', 'API provider removed.'));
      }
    } catch {
      notify('error', tr('Ошибка удаления провайдера', 'Failed to delete provider'));
    }
  };

  const handleTestProvider = async (id: string) => {
    setTestingProviderId(id);
    try {
      const res = await apiFetch(`/api/vps/ai/providers/${id}/test`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        notify('success', tr(`Соединение OK (${data.latencyMs} мс): `, `Connection OK (${data.latencyMs} ms): `) + (data.reply?.slice(0, 100) || ''));
      } else {
        notify('error', tr(`Ошибка теста API: ${data.error}`, `API test error: ${data.error}`));
      }
      await fetchState(true);
    } catch {
      notify('error', tr('Ошибка при проверке API', 'API verification failed'));
    } finally {
      setTestingProviderId(null);
    }
  };

  const filteredCompletedTasks = completedTasks.filter((t) => {
    const q = completedFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      t.prompt.toLowerCase().includes(q) ||
      t.aiSummary.toLowerCase().includes(q) ||
      t.actions.some((a) => a.title.toLowerCase().includes(q) || (a.changeSummary || '').toLowerCase().includes(q))
    );
  });

  const renderTaskStatusLabel = (task: AiTask) => {
    switch (task.status) {
      case 'analyzing':
        return (
          <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-sky-400 text-xs font-semibold">
            <Activity className="w-3.5 h-3.5 animate-spin" />
            <span>{tr('Анализ и запрос к ИИ...', 'Analyzing server & streaming AI...')}</span>
          </span>
        );
      case 'awaiting_approval':
        return (
          <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 text-xs font-semibold">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{tr(`Ожидает согласования (${task.actions.length})`, `Awaiting Approval (${task.actions.length} steps)`)}</span>
          </span>
        );
      case 'running':
        return (
          <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
            <Zap className="w-3.5 h-3.5" />
            <span>
              {tr('Выполнение', 'Executing')} ({Math.min(task.currentActionIndex + 1, task.actions.length)}/{task.actions.length})
            </span>
          </span>
        );
      case 'paused':
        return (
          <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-300 text-xs font-semibold">
            <Pause className="w-3.5 h-3.5" />
            <span>{tr('Приостановлена', 'Paused')} ({task.currentActionIndex}/{task.actions.length})</span>
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{tr('Выполнено', 'Completed')}</span>
          </span>
        );
      case 'rolled_back':
        return (
          <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-sky-300 text-xs font-semibold">
            <Undo2 className="w-3.5 h-3.5" />
            <span>{tr('Изменения откачены', 'Rolled Back')}</span>
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1.5 text-slate-500 text-xs font-semibold">
            <XCircle className="w-3.5 h-3.5" />
            <span>{tr('Отклонено', 'Rejected')}</span>
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 text-xs font-semibold">
            <XCircle className="w-3.5 h-3.5" />
            <span>{tr('Ошибка', 'Failed')}</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Top header */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr('ИИ-менеджер сервера', 'AI Server Manager')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  'Управление Linux VPS, файлами, фаерволом, Nginx, VPN и службами через внешний API нейросети.',
                  'Manage Linux VPS services, files, firewall, Nginx, VPN, and sysctl via external LLM APIs.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5">
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {tr('Модель:', 'Model:')}
              </span>
              {providers.length > 0 ? (
                <select
                  value={config.activeProviderId || ''}
                  onChange={(e) => handleSelectActiveProvider(e.target.value)}
                  className="bg-transparent text-xs text-slate-900 dark:text-white font-semibold focus:outline-none cursor-pointer max-w-[210px] truncate"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id} className="bg-white dark:bg-[#111827] text-slate-900 dark:text-white">
                      {p.name} ({p.model})
                    </option>
                  ))}
                </select>
              ) : (
                <button
                  type="button"
                  onClick={() => setSubView('settings')}
                  className="text-xs text-amber-600 dark:text-amber-400 font-semibold whitespace-nowrap cursor-pointer"
                >
                  {tr('Добавить API', 'Add API')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleAutoApply}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                config.autoApply
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300'
              }`}
            >
              {config.autoApply ? <Zap className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
              <span>
                {config.autoApply
                  ? tr('Автоприменение: ВКЛ', 'Auto-Apply: ON')
                  : tr('Согласование: ВКЛ', 'Approval Mode: ON')}
              </span>
            </button>

            <div className="flex items-center p-1 bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setSubView('workspace')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  subView === 'workspace'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tr('Задачи', 'Workspace')}
              </button>
              <button
                type="button"
                onClick={() => setSubView('settings')}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  subView === 'settings'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{tr(`Настройки API (${providers.length})`, `API Settings (${providers.length})`)}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {bannerMsg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
            bannerMsg.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : bannerMsg.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                : 'bg-blue-50 dark:bg-sky-950/50 border-blue-200 dark:border-sky-500/30 text-blue-700 dark:text-sky-300'
          }`}
        >
          <span className="font-medium">{bannerMsg.text}</span>
          <button type="button" onClick={() => setBannerMsg(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* VIEW 1: WORKSPACE */}
      {subView === 'workspace' && (
        <div className="space-y-5">
          {!loading && providers.length === 0 && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {tr('Подключите нейросеть для управления сервером', 'Connect an LLM API Provider to Begin')}
                </h3>
                <p className="text-xs text-amber-700/80 dark:text-slate-400 mt-1">
                  {tr(
                    'Добавьте ссылку на API (OpenAI, DeepSeek, OpenRouter, Anthropic, Gemini или Ollama) и ключ в настройках.',
                    'Add an API endpoint (OpenAI, DeepSeek, OpenRouter, Anthropic, Gemini, or Ollama) and key in settings.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubView('settings')}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tr('Открыть настройки API', 'Open API Settings')}
              </button>
            </div>
          )}

          {/* Prompt composer */}
          <form onSubmit={handleSubmitPrompt} className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="ai-prompt-input" className="text-xs font-semibold text-slate-900 dark:text-white">
                {tr('Запрос к ИИ-администратору', 'Prompt to AI Server Administrator')}
              </label>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{activeProvider ? `${activeProvider.name} · ${activeProvider.model}` : tr('Провайдер не выбран', 'No provider selected')}</span>
                <span>·</span>
                <span className={config.autoApply ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                  {config.autoApply ? tr('Автоприменение', 'Auto-apply') : tr('С подтверждением', 'Requires approval')}
                </span>
              </div>
            </div>

            <textarea
              id="ai-prompt-input"
              rows={3}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmitPrompt();
                }
              }}
              placeholder={tr(
                'Опишите задачу на сервере (например: «Настрой Nginx для домена, открой порт 8080 в UFW, включи BBR»)...',
                'Describe what you want done on this VPS (e.g. "Configure Nginx with HTTPS, open port 8080 in UFW, enable BBR")...'
              )}
              className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 focus:border-emerald-500 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none resize-y min-h-[84px]"
            />

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500 mr-1">{tr('Примеры:', 'Presets:')}</span>
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    onClick={() => setPromptInput(qp.prompt)}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={submitting || !promptInput.trim()}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? tr('Отправка...', 'Sending...') : tr('Отправить (Ctrl+Enter)', 'Send (Ctrl+Enter)')}</span>
              </button>
            </div>
          </form>

          {/* Two columns: Active & Completed Tasks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Active Tasks */}
            <section className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-4 py-3 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                    {tr(`Текущие задачи (${currentTasks.length})`, `Active Tasks (${currentTasks.length})`)}
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {hasLiveTasks ? tr('В процессе', 'Live') : tr('Ожидание', 'Idle')}
                </span>
              </div>

              <div className="p-4 space-y-3 max-h-[680px] overflow-y-auto">
                {currentTasks.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('Активных или приостановленных задач нет.', 'No active or paused tasks.')}
                    </p>
                  </div>
                ) : (
                  currentTasks.map((task) => {
                    const isBusy = Boolean(busyTaskIds[task.id]);
                    const elapsedMs = nowTs - task.startedAt;
                    const selectedMap = approvalSelection[task.id] || {};

                    return (
                      <div
                        key={task.id}
                        className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {renderTaskStatusLabel(task)}
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{formatDateTime(task.startedAt)}</span>
                            <span>·</span>
                            <span className="text-slate-900 dark:text-white font-semibold font-mono">{formatDurationMs(elapsedMs)}</span>
                          </div>
                        </div>

                        <div className="text-xs text-slate-900 dark:text-white bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 leading-relaxed">
                          {task.prompt}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{task.providerName}</span>
                          <span>·</span>
                          <span className="font-mono">{task.model}</span>
                          <span>·</span>
                          <span>{task.intentTags.join(', ')}</span>
                        </div>

                        {task.status === 'analyzing' && (task.streamingText || (task.streamChars ?? 0) > 0) && (
                          <div className="rounded-lg bg-slate-900 border border-sky-500/30 p-3 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-sky-400">
                              <span className="font-semibold">{tr('Потоковый ответ (SSE)', 'Streaming Response (SSE)')}</span>
                              <span className="tabular-nums font-mono">{task.streamChars ?? task.streamingText?.length ?? 0} ch</span>
                            </div>
                            {task.streamingText && (
                              <pre className="text-[11px] text-slate-300 font-mono whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                                {task.streamingText}
                              </pre>
                            )}
                          </div>
                        )}

                        {task.aiSummary && (
                          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-2.5">
                            {task.aiSummary}
                          </div>
                        )}

                        {task.actions.length > 0 && (
                          <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                              {tr(`Действия на сервере (${task.actions.length}):`, `Server Actions (${task.actions.length}):`)}
                            </div>
                            {task.actions.map((act, idx) => {
                              const isChecked = selectedMap[act.id] !== false;
                              return (
                                <div
                                  key={act.id}
                                  className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs space-y-1"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-2 min-w-0">
                                      {task.status === 'awaiting_approval' && (
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={(e) => {
                                            const checked = e.target.checked;
                                            setApprovalSelection((prev) => ({
                                              ...prev,
                                              [task.id]: { ...(prev[task.id] || {}), [act.id]: checked },
                                            }));
                                          }}
                                          className="mt-0.5 accent-emerald-600 cursor-pointer"
                                        />
                                      )}
                                      <div className="min-w-0">
                                        <div className="text-slate-900 dark:text-white font-semibold">
                                          {idx + 1}. {act.title}
                                        </div>
                                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                                          {getActionBadgeLabel(act.type)}
                                          {act.params?.command ? ` · ${act.params.command}` : ''}
                                          {act.params?.path ? ` · ${act.params.path}` : ''}
                                        </div>
                                      </div>
                                    </div>
                                    <span
                                      className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                                        act.status === 'applied'
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : act.status === 'running'
                                            ? 'text-blue-600 dark:text-sky-400'
                                            : act.status === 'failed'
                                              ? 'text-rose-600 dark:text-rose-400'
                                              : 'text-slate-500'
                                      }`}
                                    >
                                      {act.status === 'applied'
                                        ? tr('Применено', 'Applied')
                                        : act.status === 'running'
                                          ? tr('Выполняется...', 'Running...')
                                          : act.status === 'failed'
                                            ? tr('Ошибка', 'Failed')
                                            : act.status === 'skipped'
                                              ? tr('Пропущено', 'Skipped')
                                              : tr('Ожидает', 'Pending')}
                                    </span>
                                  </div>

                                  {act.description && (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{act.description}</div>
                                  )}
                                  {act.output && (
                                    <pre className="mt-1 p-2 rounded bg-slate-900 text-[11px] font-mono text-slate-200 overflow-x-auto max-h-28 whitespace-pre-wrap">
                                      {act.output}
                                    </pre>
                                  )}
                                  {act.error && <div className="text-[11px] text-rose-600 dark:text-rose-400">{act.error}</div>}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {(task.hasSystemPrompt || task.systemPromptPreview) && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => handleToggleSystemPrompt(task)}
                              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                            >
                              {expandedSystemPrompts[task.id] ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              <span>{tr('Системный промт под запрос', 'Dynamic System Prompt')}</span>
                            </button>
                            {expandedSystemPrompts[task.id] && (
                              <pre className="mt-1.5 p-2.5 rounded-lg bg-slate-900 text-[11px] font-mono text-slate-300 max-h-48 overflow-auto whitespace-pre-wrap">
                                {loadingPromptIds[task.id]
                                  ? tr('Загрузка...', 'Loading...')
                                  : loadedSystemPrompts[task.id] || task.systemPromptPreview || ''}
                              </pre>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                          {(task.status === 'analyzing' || task.status === 'running') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runTaskCommand(task.id, 'pause', undefined, tr('Задача приостановлена.', 'Task paused.'))}
                              className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Pause className="w-3.5 h-3.5" />
                              <span>{tr('Приостановить', 'Pause')}</span>
                            </button>
                          )}

                          {task.status === 'paused' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runTaskCommand(task.id, 'resume', undefined, tr('Возобновлено.', 'Task resumed.'))}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>{tr('Возобновить', 'Resume')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runTaskCommand(task.id, 'restart', undefined, tr('Перезапущено.', 'Task restarted.'))}
                                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{tr('Заново', 'Restart')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runTaskCommand(task.id, 'reject', undefined, tr('Отменено.', 'Task cancelled.'))}
                                className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>{tr('Отменить', 'Cancel')}</span>
                              </button>
                            </>
                          )}

                          {task.status === 'awaiting_approval' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  const chosenIds = task.actions.filter((a) => selectedMap[a.id] !== false).map((a) => a.id);
                                  runTaskCommand(
                                    task.id,
                                    'approve',
                                    { selectedActionIds: chosenIds },
                                    tr('Изменения одобрены.', 'Changes approved and executing.')
                                  );
                                }}
                                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                                <span>{tr('Применить', 'Approve')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runTaskCommand(task.id, 'reject', undefined, tr('Отклонено.', 'Changes rejected.'))}
                                className="px-3.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                                <span>{tr('Отклонить', 'Reject')}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Completed Tasks */}
            <section className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-4 py-3 bg-slate-50 dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                    {tr(`Завершённые задачи (${completedTasks.length})`, `Completed Tasks (${completedTasks.length})`)}
                  </h3>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={completedFilter}
                    onChange={(e) => setCompletedFilter(e.target.value)}
                    placeholder={tr('Поиск по истории...', 'Filter history...')}
                    className="bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none w-48"
                  />
                </div>
              </div>

              <div className="p-4 space-y-3 max-h-[680px] overflow-y-auto">
                {filteredCompletedTasks.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('История выполненных задач пуста.', 'No completed tasks yet.')}
                    </p>
                  </div>
                ) : (
                  filteredCompletedTasks.map((task) => {
                    const isExpanded = Boolean(expandedTaskIds[task.id]);
                    const isBusy = Boolean(busyTaskIds[task.id]);
                    const canRollbackTask = task.status === 'completed' && task.actions.some((a) => a.canRollback);
                    const durationMs = task.finishedAt && task.startedAt ? task.finishedAt - task.startedAt : 0;

                    return (
                      <div
                        key={task.id}
                        className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {renderTaskStatusLabel(task)}
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{formatDateTime(task.startedAt)}</span>
                            {task.finishedAt && (
                              <>
                                <span>→</span>
                                <span>{formatDateTime(task.finishedAt)}</span>
                                <span>·</span>
                                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                                  {formatDurationMs(durationMs)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="text-xs text-slate-900 dark:text-white bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                          {task.prompt}
                        </div>

                        {task.error && (
                          <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
                            {task.error}
                          </div>
                        )}

                        {task.aiSummary && (
                          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{task.aiSummary}</div>
                        )}

                        {task.actions.length > 0 && (
                          <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {tr('Изменения на сервере:', 'Server changes:')}
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedTaskIds((prev) => ({ ...prev, [task.id]: !prev[task.id] }))}
                                className="text-xs text-blue-600 dark:text-sky-400 flex items-center gap-1 cursor-pointer"
                              >
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                <span>{isExpanded ? tr('Свернуть', 'Collapse') : tr('Подробности', 'Details')}</span>
                              </button>
                            </div>

                            <ul className="space-y-1 text-xs">
                              {task.actions.map((act) => (
                                <li key={act.id} className="text-slate-700 dark:text-slate-300 flex items-start justify-between gap-2">
                                  <span className="min-w-0">
                                    <span className="text-slate-400 font-mono mr-1.5">[{getActionBadgeLabel(act.type)}]</span>
                                    <span>{act.changeSummary || act.title}</span>
                                  </span>
                                  <span
                                    className={`shrink-0 font-semibold ${
                                      act.status === 'applied'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : act.status === 'rolled_back'
                                          ? 'text-blue-600 dark:text-sky-300'
                                          : act.status === 'failed'
                                            ? 'text-rose-600 dark:text-rose-400'
                                            : 'text-slate-500'
                                    }`}
                                  >
                                    {act.status === 'applied'
                                      ? tr('Применено', 'Applied')
                                      : act.status === 'rolled_back'
                                        ? tr('Откачено', 'Rolled back')
                                        : act.status === 'failed'
                                          ? tr('Ошибка', 'Failed')
                                          : tr('Пропущено', 'Skipped')}
                                  </span>
                                </li>
                              ))}
                            </ul>

                            {isExpanded && (
                              <div className="mt-2 space-y-2">
                                {task.actions.map((act) => (
                                  <div
                                    key={`${act.id}-detail`}
                                    className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-2.5 text-xs space-y-1"
                                  >
                                    <div className="font-semibold text-slate-900 dark:text-white">{act.title}</div>
                                    {act.output && (
                                      <pre className="p-2 rounded bg-slate-900 text-[11px] font-mono text-slate-200 overflow-x-auto max-h-36 whitespace-pre-wrap">
                                        {act.output}
                                      </pre>
                                    )}
                                    {act.error && <div className="text-rose-600 dark:text-rose-400">{act.error}</div>}
                                    {act.rollbackDetails && <div className="text-slate-500">{act.rollbackDetails}</div>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {task.status === 'rolled_back' && task.rollbackLog && (
                          <div className="rounded-lg bg-blue-50 dark:bg-sky-950/30 border border-blue-200 dark:border-sky-500/30 p-2.5 text-xs text-blue-800 dark:text-sky-200 space-y-1">
                            <div className="font-semibold">
                              {tr('Откат выполнен', 'Rollback completed')} ({task.rolledBackAt ? formatDateTime(task.rolledBackAt) : ''}):
                            </div>
                            <pre className="whitespace-pre-wrap font-mono text-[11px]">{task.rollbackLog}</pre>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <span className="text-[11px] text-slate-500 font-mono">
                            {task.providerName} · {task.model}
                          </span>
                          <div className="flex items-center gap-2">
                            {canRollbackTask && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  runTaskCommand(
                                    task.id,
                                    'rollback',
                                    undefined,
                                    tr('Изменения откачены.', 'Task changes rolled back.')
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-sky-950/50 border border-blue-200 dark:border-sky-500/30 text-blue-700 dark:text-sky-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Undo2 className="w-3.5 h-3.5" />
                                <span>{isBusy ? tr('Откат...', 'Rolling back...') : tr('Откатить изменения', 'Rollback')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(task.id)}
                              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                              title={tr('Удалить запись', 'Delete history entry')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* VIEW 2: API SETTINGS */}
      {subView === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleSaveProvider}
            className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {editingProviderId ? tr('Редактировать провайдера', 'Edit API Provider') : tr('Добавить API-провайдера', 'Add AI API Provider')}
              </h3>
              {editingProviderId && (
                <button type="button" onClick={resetProviderForm} className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                  {tr('Отменить', 'Cancel edit')}
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs text-slate-500 dark:text-slate-400">{tr('Быстрые шаблоны:', 'Quick presets:')}</span>
              <div className="flex flex-wrap gap-1.5">
                {PROVIDER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setProvName(preset.name);
                      setProvProtocol(preset.protocol);
                      setProvBaseUrl(preset.baseUrl);
                      setProvModel(preset.model);
                    }}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <label className="block text-slate-600 dark:text-slate-300 font-medium">{tr('Название подключения', 'Connection Name')}</label>
              <input
                type="text"
                value={provName}
                onChange={(e) => setProvName(e.target.value)}
                placeholder="OpenAI Production"
                className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="block text-slate-600 dark:text-slate-300 font-medium">{tr('Протокол API', 'API Protocol')}</label>
                <select
                  value={provProtocol}
                  onChange={(e) => setProvProtocol(e.target.value as AiProviderProtocol)}
                  className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="openai">OpenAI-compatible</option>
                  <option value="anthropic">Anthropic Messages</option>
                  <option value="gemini">Google Gemini</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-slate-600 dark:text-slate-300 font-medium">{tr('ID Модели', 'Model ID')}</label>
                <input
                  type="text"
                  required
                  value={provModel}
                  onChange={(e) => setProvModel(e.target.value)}
                  placeholder="gpt-4o"
                  className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <label className="block text-slate-600 dark:text-slate-300 font-medium">{tr('Base URL / Endpoint', 'Base URL / Endpoint')}</label>
              <input
                type="url"
                required
                value={provBaseUrl}
                onChange={(e) => setProvBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1 text-xs">
              <label className="block text-slate-600 dark:text-slate-300 font-medium">
                {tr('Ключ API', 'API Key')} {editingProviderId ? tr('(оставьте пустым, чтобы не менять)', '(leave empty to keep current)') : ''}
              </label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={provApiKey}
                  onChange={(e) => setProvApiKey(e.target.value)}
                  placeholder="sk-..."
                  className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 pl-3 pr-9 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span>{tr('Температура', 'Temperature')}</span>
                <span className="font-mono font-semibold">{provTemp.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={provTemp}
                onChange={(e) => setProvTemp(parseFloat(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>max_tokens</span>
                  <div className="flex items-center gap-1">
                    {[8192, 16384, 30000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setProvMaxTokens(val)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                          provMaxTokens === val
                            ? 'bg-emerald-600 text-white font-semibold'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min={512}
                  max={128000}
                  step={512}
                  value={provMaxTokens}
                  onChange={(e) => setProvMaxTokens(Math.max(512, Number(e.target.value) || 30000))}
                  className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 px-3 py-2 cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-200 font-medium">{tr('SSE стриминг', 'SSE Streaming')}</span>
                  <input
                    type="checkbox"
                    checked={provStreamEnabled}
                    onChange={(e) => setProvStreamEnabled(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProvider}
              className="w-full px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {savingProvider
                  ? tr('Сохранение...', 'Saving...')
                  : editingProviderId
                    ? tr('Сохранить изменения', 'Save Changes')
                    : tr('Добавить и активировать', 'Add & Activate')}
              </span>
            </button>
          </form>

          {/* Right column: Provider list & system instructions */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr(`Подключённые провайдеры (${providers.length})`, `Configured Providers (${providers.length})`)}
                </h3>
              </div>

              {providers.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  {tr('Провайдеры ещё не добавлены.', 'No API providers configured yet.')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {providers.map((p) => {
                    const isActive = config.activeProviderId === p.id;
                    const isTesting = testingProviderId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`rounded-xl p-3.5 border transition-colors ${
                          isActive
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-500/40'
                            : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{p.name}</span>
                              {isActive && (
                                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                                  · {tr('Активный', 'Active')}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 font-mono">
                              <span>{p.protocol.toUpperCase()}</span>
                              <span>·</span>
                              <span className="text-slate-800 dark:text-slate-200">{p.model}</span>
                              <span>·</span>
                              <span>{p.maxTokens ?? 30000} tok</span>
                              <span>·</span>
                              <span className="truncate max-w-[220px]">{p.baseUrl}</span>
                              <span>·</span>
                              <span>{p.hasApiKey ? p.apiKeyMasked : tr('Без ключа', 'No key')}</span>
                            </div>
                            {p.lastTestMessage && (
                              <div className={`text-[11px] ${p.lastTestStatus === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {p.lastTestMessage}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() => handleSelectActiveProvider(p.id)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                {tr('Выбрать', 'Activate')}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isTesting}
                              onClick={() => handleTestProvider(p.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
                            >
                              {isTesting ? tr('Тест...', 'Testing...') : tr('Тест', 'Test')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEditProvider(p)}
                              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              title={tr('Редактировать', 'Edit')}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProvider(p.id)}
                              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                              title={tr('Удалить', 'Delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
                {tr('Автоприменение и системные правила', 'Execution Mode & System Rules')}
              </h3>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {tr('Автоприменение без согласования', 'Auto-apply changes without confirmation')}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {tr(
                      'Если выключено — перед выполнением появится выбор (✓ Применить / ✕ Отклонить).',
                      'When disabled, you review and approve each proposed plan (✓ / ✕) before execution.'
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleAutoApply}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    config.autoApply
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-amber-500 hover:bg-amber-600 text-white'
                  }`}
                >
                  {config.autoApply ? tr('Автоприменение: ВКЛ', 'Auto-Apply: ON') : tr('Требует подтверждения', 'Approval Required')}
                </button>
              </div>

              <div className="space-y-1.5 text-xs">
                <label className="block text-slate-600 dark:text-slate-300 font-medium">
                  {tr('Постоянные правила для системного промта (опционально)', 'Persistent System Prompt Instructions (Optional)')}
                </label>
                <textarea
                  rows={3}
                  value={customInstrDraft}
                  onChange={(e) => setCustomInstrDraft(e.target.value)}
                  placeholder={tr(
                    'Например: Всегда сохраняй резервную копию конфигов Nginx перед правкой...',
                    'e.g. Always create a backup before editing /etc/nginx configs...'
                  )}
                  className="w-full rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveCustomInstructions}
                    className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {tr('Сохранить правила', 'Save Rules')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

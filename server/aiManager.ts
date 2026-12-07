import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import type {
  AiActionType,
  AiManagerConfig,
  AiProviderConfig,
  AiProviderProtocol,
  AiServerAction,
  AiTask,
  AiTaskStatus,
  BackupItem,
  BlockedIp,
  FirewallRule,
  SecurityConfig,
  SshConfig,
  SystemTweaks,
  VpnPeer,
  VpnServerConfig,
  WhitelistItem,
} from '../src/types.ts';
import {
  isRunningOnTargetHost,
  unifiedDelete,
  unifiedExecCommand,
  unifiedReadFile,
  unifiedWriteFile,
} from './unifiedExecutor.ts';
import {
  readFile as vfsReadFile,
  writeFile as vfsWriteFile,
  deleteNode as vfsDeleteNode,
} from './filesystem.ts';
import {
  addCronJob,
  addPm2App,
  deleteCronJob,
  getCronJobs,
  getHttpsConfig,
  getOsPackages,
  getPm2List,
  getProcessesAndPorts,
  getSslCertificates,
  pm2Action,
  toggleCronJob,
  updateHttpsConfig,
} from './systemManager.ts';

export interface ServerRuntimeBridge {
  getSecurityConfig: () => SecurityConfig;
  setDefenseEnabled: (enabled: boolean) => void;
  getBlockedIps: () => BlockedIp[];
  blockIp: (ip: string, reason: string) => { success: boolean; error?: string; blockedIp?: BlockedIp };
  unblockIp: (ip: string) => boolean;
  getWhitelist: () => WhitelistItem[];
  addWhitelist: (ipOrCidr: string, comment: string, isVpnGateway?: boolean) => WhitelistItem;
  removeWhitelistById: (id: string) => WhitelistItem | null;
  getSshConfig: () => SshConfig;
  updateSshConfig: (patch: Partial<SshConfig>) => SshConfig;
  getSystemTweaks: () => SystemTweaks;
  updateSystemTweaks: (patch: Partial<SystemTweaks>) => SystemTweaks;
  getFirewallRules: () => FirewallRule[];
  addFirewallRule: (rule: {
    port: number;
    protocol: 'tcp' | 'udp';
    action: 'allow' | 'limit' | 'deny';
    comment: string;
  }) => FirewallRule;
  removeFirewallRuleById: (id: string) => FirewallRule | null;
  getVpnConfig: () => VpnServerConfig;
  addVpnPeer: (name: string, protocol?: 'WireGuard' | 'Xray (VLESS)' | 'Shadowsocks') => VpnPeer;
  removeVpnPeerById: (id: string) => VpnPeer | null;
  createBackup: (type?: BackupItem['type'], storageLocation?: BackupItem['storageLocation'], name?: string) => BackupItem;
  removeBackupById: (id: string) => boolean;
}

interface InternalProviderConfig extends AiProviderConfig {
  apiKey: string;
}

interface InternalServerAction extends AiServerAction {
  rollbackSnapshot?: any;
}

interface InternalAiTask extends Omit<AiTask, 'actions'> {
  actions: InternalServerAction[];
}

interface PersistedAiState {
  config: AiManagerConfig;
  providers: InternalProviderConfig[];
  currentTasks: InternalAiTask[];
  completedTasks: InternalAiTask[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'ai-manager-state.json');

let bridge: ServerRuntimeBridge | null = null;
const activeAbortControllers = new Map<string, AbortController>();
const runningExecutors = new Set<string>();
let stateVersion = 1;

const DEFAULT_MAX_OUTPUT_TOKENS = 30000;

let state: PersistedAiState = {
  config: {
    activeProviderId: null,
    autoApply: true, // По умолчанию без согласования
    customInstructions: '',
  },
  providers: [],
  currentTasks: [],
  completedTasks: [],
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function saveState() {
  stateVersion += 1;
  try {
    ensureDataDir();
    fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8');
  } catch (err: any) {
    console.error('[AI Manager] Ошибка сохранения состояния:', err?.message);
  }
}

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedAiState>;
      if (parsed.config) {
        state.config = {
          activeProviderId: parsed.config.activeProviderId ?? null,
          autoApply: typeof parsed.config.autoApply === 'boolean' ? parsed.config.autoApply : true,
          customInstructions: parsed.config.customInstructions || '',
        };
      }
      if (Array.isArray(parsed.providers)) {
        state.providers = parsed.providers;
      }
      if (Array.isArray(parsed.currentTasks)) {
        state.currentTasks = parsed.currentTasks.map((t) => {
          // Если сервер перезапустился во время выполнения — ставим задачу на паузу
          if (t.status === 'analyzing' || t.status === 'running') {
            return { ...t, status: 'paused' };
          }
          return t;
        });
      }
      if (Array.isArray(parsed.completedTasks)) {
        state.completedTasks = parsed.completedTasks;
      }
    }
  } catch (err: any) {
    console.error('[AI Manager] Ошибка загрузки состояния:', err?.message);
  }
}

export function initAiManager(runtimeBridge: ServerRuntimeBridge) {
  bridge = runtimeBridge;
  loadState();
}

function maskApiKey(key?: string): string {
  if (!key) return '';
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function sanitizeProvider(p: InternalProviderConfig): AiProviderConfig {
  return {
    id: p.id,
    name: p.name,
    protocol: p.protocol,
    baseUrl: p.baseUrl,
    apiKeyMasked: maskApiKey(p.apiKey),
    hasApiKey: Boolean(p.apiKey && p.apiKey.trim().length > 0),
    model: p.model,
    temperature: p.temperature ?? 0.2,
    maxTokens: p.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
    streamEnabled: p.streamEnabled !== false,
    exactEndpoint: p.exactEndpoint,
    authHeaderName: p.authHeaderName,
    authHeaderPrefix: p.authHeaderPrefix,
    extraHeaders: p.extraHeaders,
    customBodyTemplate: p.customBodyTemplate,
    responsePath: p.responsePath,
    createdAt: p.createdAt,
    lastTestedAt: p.lastTestedAt,
    lastTestStatus: p.lastTestStatus,
    lastTestMessage: p.lastTestMessage,
  };
}

function sanitizeTask(t: InternalAiTask): AiTask {
  const { systemPromptPreview, ...taskRest } = t;
  return {
    ...taskRest,
    hasSystemPrompt: Boolean(systemPromptPreview),
    streamingText: t.streamingText ? t.streamingText.slice(-1600) : undefined,
    actions: t.actions.map((a) => {
      const { rollbackSnapshot, ...rest } = a;
      return {
        ...rest,
        canRollback: Boolean(
          a.status === 'applied' &&
            (rollbackSnapshot !== undefined || (a.rollbackCommand && a.rollbackCommand.trim().length > 0))
        ),
      };
    }),
  };
}

export function getAiManagerState(clientVersion?: number) {
  if (typeof clientVersion === 'number' && !Number.isNaN(clientVersion) && clientVersion === stateVersion) {
    return {
      unchanged: true,
      version: stateVersion,
    };
  }
  return {
    unchanged: false,
    version: stateVersion,
    config: state.config,
    providers: state.providers.map(sanitizeProvider),
    currentTasks: state.currentTasks.map(sanitizeTask).sort((a, b) => b.createdAt - a.createdAt),
    completedTasks: state.completedTasks.map(sanitizeTask).sort((a, b) => b.createdAt - a.createdAt),
  };
}

export function getTaskSystemPrompt(taskId: string): string | null {
  const task =
    state.currentTasks.find((t) => t.id === taskId) ||
    state.completedTasks.find((t) => t.id === taskId);
  return task?.systemPromptPreview ?? null;
}

export function updateAiConfig(patch: Partial<AiManagerConfig>) {
  if (typeof patch.autoApply === 'boolean') {
    state.config.autoApply = patch.autoApply;
  }
  if (typeof patch.customInstructions === 'string') {
    state.config.customInstructions = patch.customInstructions;
  }
  if (patch.activeProviderId !== undefined) {
    if (patch.activeProviderId === null || state.providers.some((p) => p.id === patch.activeProviderId)) {
      state.config.activeProviderId = patch.activeProviderId;
    }
  }
  saveState();
  return state.config;
}

export function addAiProvider(input: {
  name: string;
  protocol: AiProviderProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  streamEnabled?: boolean;
  exactEndpoint?: boolean;
  authHeaderName?: string;
  authHeaderPrefix?: string;
  extraHeaders?: Record<string, string>;
  customBodyTemplate?: string;
  responsePath?: string;
  setActive?: boolean;
}): AiProviderConfig {
  const parsedMax = Number(input.maxTokens);
  const newProvider: InternalProviderConfig = {
    id: `ai-prov-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    name: input.name.trim() || 'Новый API Провайдер',
    protocol: input.protocol || 'openai',
    baseUrl: input.baseUrl.trim(),
    apiKey: (input.apiKey || '').trim(),
    model: input.model.trim() || 'custom-model',
    temperature: typeof input.temperature === 'number' ? input.temperature : 0.2,
    maxTokens: Number.isFinite(parsedMax) && parsedMax >= 512 ? Math.round(parsedMax) : DEFAULT_MAX_OUTPUT_TOKENS,
    streamEnabled: input.streamEnabled !== false,
    exactEndpoint: Boolean(input.exactEndpoint || input.protocol === 'custom'),
    authHeaderName: input.authHeaderName?.trim() || undefined,
    authHeaderPrefix: input.authHeaderPrefix !== undefined ? input.authHeaderPrefix : undefined,
    extraHeaders: input.extraHeaders && typeof input.extraHeaders === 'object' ? input.extraHeaders : undefined,
    customBodyTemplate: input.customBodyTemplate?.trim() || undefined,
    responsePath: input.responsePath?.trim() || undefined,
    createdAt: Date.now(),
  };

  state.providers.push(newProvider);
  if (input.setActive !== false && (!state.config.activeProviderId || state.providers.length === 1 || input.setActive)) {
    state.config.activeProviderId = newProvider.id;
  }
  saveState();
  return sanitizeProvider(newProvider);
}

export function updateAiProvider(
  id: string,
  patch: {
    name?: string;
    protocol?: AiProviderProtocol;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    streamEnabled?: boolean;
    exactEndpoint?: boolean;
    authHeaderName?: string;
    authHeaderPrefix?: string;
    extraHeaders?: Record<string, string>;
    customBodyTemplate?: string;
    responsePath?: string;
  }
): AiProviderConfig | null {
  const idx = state.providers.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  const existing = state.providers[idx];
  const parsedMax = Number(patch.maxTokens);
  state.providers[idx] = {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() : existing.name,
    protocol: patch.protocol !== undefined ? patch.protocol : existing.protocol,
    baseUrl: patch.baseUrl !== undefined ? patch.baseUrl.trim() : existing.baseUrl,
    apiKey: patch.apiKey !== undefined && patch.apiKey.trim() !== '' ? patch.apiKey.trim() : existing.apiKey,
    model: patch.model !== undefined ? patch.model.trim() : existing.model,
    temperature: typeof patch.temperature === 'number' ? patch.temperature : existing.temperature,
    maxTokens:
      patch.maxTokens !== undefined && Number.isFinite(parsedMax) && parsedMax >= 512
        ? Math.round(parsedMax)
        : existing.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
    streamEnabled: patch.streamEnabled !== undefined ? Boolean(patch.streamEnabled) : existing.streamEnabled ?? true,
    exactEndpoint: patch.exactEndpoint !== undefined ? Boolean(patch.exactEndpoint) : existing.exactEndpoint,
    authHeaderName: patch.authHeaderName !== undefined ? patch.authHeaderName.trim() || undefined : existing.authHeaderName,
    authHeaderPrefix: patch.authHeaderPrefix !== undefined ? patch.authHeaderPrefix : existing.authHeaderPrefix,
    extraHeaders: patch.extraHeaders !== undefined ? patch.extraHeaders : existing.extraHeaders,
    customBodyTemplate:
      patch.customBodyTemplate !== undefined ? patch.customBodyTemplate.trim() || undefined : existing.customBodyTemplate,
    responsePath: patch.responsePath !== undefined ? patch.responsePath.trim() || undefined : existing.responsePath,
  };
  saveState();
  return sanitizeProvider(state.providers[idx]);
}

export function deleteAiProvider(id: string): boolean {
  const idx = state.providers.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  state.providers.splice(idx, 1);
  if (state.config.activeProviderId === id) {
    state.config.activeProviderId = state.providers[0]?.id ?? null;
  }
  saveState();
  return true;
}

// ==========================================
// ВЫЗОВ ВНЕШНИХ LLM API (OPENAI / ANTHROPIC / GEMINI / CUSTOM)
// ==========================================

function resolveOpenAiEndpoint(rawBaseUrl: string, exactEndpoint?: boolean): string {
  const clean = rawBaseUrl.trim().replace(/\/+$/, '');
  if (exactEndpoint) return clean;
  if (clean.endsWith('/chat/completions') || clean.endsWith('/completions')) {
    return clean;
  }
  if (clean.endsWith('/v1') || clean.endsWith('/v1beta/openai')) {
    return `${clean}/chat/completions`;
  }
  return `${clean}/v1/chat/completions`;
}

function resolveAnthropicEndpoint(rawBaseUrl: string, exactEndpoint?: boolean): string {
  const clean = rawBaseUrl.trim().replace(/\/+$/, '');
  if (exactEndpoint) return clean;
  if (clean.endsWith('/messages')) return clean;
  if (clean.endsWith('/v1')) return `${clean}/messages`;
  return `${clean}/v1/messages`;
}

function resolveGeminiEndpoint(
  rawBaseUrl: string,
  model: string,
  exactEndpoint?: boolean,
  stream?: boolean
): string {
  const clean = rawBaseUrl.trim().replace(/\/+$/, '');
  if (exactEndpoint) return clean;
  const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  if (clean.includes(':generateContent') || clean.includes(':streamGenerateContent')) {
    return stream ? clean.replace(':generateContent', ':streamGenerateContent?alt=sse') : clean;
  }
  const cleanModel = model.replace(/^models\//, '');
  if (clean.endsWith('/v1beta') || clean.endsWith('/v1')) {
    return `${clean}/models/${cleanModel}:${action}`;
  }
  return `${clean}/v1beta/models/${cleanModel}:${action}`;
}

function getByDotPath(obj: any, dotPath: string): any {
  const parts = dotPath.split('.').filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    const idx = /^\d+$/.test(part) ? Number(part) : part;
    cur = cur[idx as any];
  }
  return cur;
}

function extractTextFromAnyResponse(rawBody: string, customPath?: string): string {
  try {
    const json = JSON.parse(rawBody);
    if (customPath) {
      const val = getByDotPath(json, customPath);
      if (typeof val === 'string') return val;
      if (val !== undefined && val !== null) return JSON.stringify(val);
    }
    const candidates = [
      json?.choices?.[0]?.message?.content,
      json?.choices?.[0]?.text,
      Array.isArray(json?.content)
        ? json.content.filter((b: any) => b?.type === 'text' || b?.text).map((b: any) => b.text).join('\n')
        : undefined,
      json?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('\n'),
      json?.result?.alternatives?.[0]?.message?.text, // YandexGPT
      json?.message?.content,
      json?.response,
      json?.output,
      json?.answer,
      json?.reply,
      json?.text,
      json?.data?.content,
      json?.data?.text,
    ];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim().length > 0) {
        return c;
      }
    }
    return rawBody;
  } catch {
    return rawBody;
  }
}

function extractDeltaFromSseJson(json: any, protocol: AiProviderProtocol): { text: string; reasoning: string } {
  if (protocol === 'anthropic') {
    if (json?.type === 'content_block_delta' && typeof json?.delta?.text === 'string') {
      return { text: json.delta.text, reasoning: '' };
    }
    return { text: '', reasoning: '' };
  }
  if (protocol === 'gemini') {
    const parts = json?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      const t = parts.map((p: any) => p?.text || '').join('');
      return { text: t, reasoning: '' };
    }
    return { text: '', reasoning: '' };
  }
  // OpenAI-compatible SSE chunk
  const delta = json?.choices?.[0]?.delta;
  const text = typeof delta?.content === 'string' ? delta.content : typeof json?.choices?.[0]?.text === 'string' ? json.choices[0].text : '';
  const reasoning = typeof delta?.reasoning_content === 'string' ? delta.reasoning_content : '';
  return { text, reasoning };
}

async function readSseStreamResponse(
  res: Response,
  protocol: AiProviderProtocol,
  resetIdleTimeout: () => void,
  onChunk?: (contentSoFar: string, totalChars: number) => void,
  customPath?: string
): Promise<string> {
  const contentType = res.headers.get('content-type') || '';
  if (!res.body || (!contentType.includes('text/event-stream') && !contentType.includes('stream'))) {
    // Сервер вернул обычный JSON вместо SSE — парсим стандартно
    const rawBody = await res.text();
    return extractTextFromAnyResponse(rawBody, customPath);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullContent = '';
  let totalChars = 0;
  let lastEmitAt = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    resetIdleTimeout();
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(':')) continue;
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === '[DONE]') continue;

      try {
        const json = JSON.parse(payload);
        if (json?.error) {
          throw new Error(json.error?.message || JSON.stringify(json.error));
        }
        const { text, reasoning } = extractDeltaFromSseJson(json, protocol);
        if (text) {
          fullContent += text;
          totalChars += text.length;
        }
        if (reasoning) {
          totalChars += reasoning.length;
        }
        if (onChunk && (text || reasoning)) {
          const now = Date.now();
          if (now - lastEmitAt >= 120) {
            lastEmitAt = now;
            onChunk(fullContent || `[Размышление модели: ${totalChars} симв.]`, totalChars);
          }
        }
      } catch (parseErr: any) {
        // Если upstream прислал объект ошибки внутри SSE
        if (parseErr?.message && !parseErr.message.includes('JSON')) {
          throw parseErr;
        }
      }
    }
  }

  if (onChunk && fullContent) {
    onChunk(fullContent, totalChars);
  }
  return fullContent;
}

function applyAuthAndExtraHeaders(
  headers: Record<string, string>,
  provider: InternalProviderConfig,
  defaultHeader: string,
  defaultPrefix: string
) {
  if (provider.apiKey) {
    const headerName = provider.authHeaderName?.trim() || defaultHeader;
    const prefix = provider.authHeaderPrefix !== undefined ? provider.authHeaderPrefix : defaultPrefix;
    if (headerName.toLowerCase() !== 'none') {
      headers[headerName] = `${prefix}${provider.apiKey}`;
    }
  }
  if (provider.extraHeaders && typeof provider.extraHeaders === 'object') {
    for (const [k, v] of Object.entries(provider.extraHeaders)) {
      if (k.trim()) headers[k.trim()] = String(v);
    }
  }
}

function buildCustomPayload(
  provider: InternalProviderConfig,
  systemPrompt: string,
  userMessages: { role: 'user' | 'assistant'; content: string }[],
  maxTokensOverride?: number,
  useStream?: boolean
): string {
  const fullMessages = [
    { role: 'system', content: systemPrompt },
    ...userMessages.map((m) => ({ role: m.role, content: m.content })),
  ];
  const lastUserPrompt = userMessages[userMessages.length - 1]?.content || '';
  const limit = maxTokensOverride ?? provider.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;

  if (provider.customBodyTemplate && provider.customBodyTemplate.trim()) {
    const escapeStr = (s: string) => JSON.stringify(s).slice(1, -1);
    const rendered = provider.customBodyTemplate
      .replace(/\{\{model\}\}/g, escapeStr(provider.model))
      .replace(/\{\{system\}\}/g, escapeStr(systemPrompt))
      .replace(/\{\{prompt\}\}/g, escapeStr(lastUserPrompt))
      .replace(/\{\{temperature\}\}/g, String(provider.temperature ?? 0.2))
      .replace(/\{\{max_tokens\}\}/g, String(limit))
      .replace(/"?\{\{messages\}\}"?/g, JSON.stringify(fullMessages));
    return rendered;
  }

  const body: Record<string, any> = {
    model: provider.model,
    temperature: provider.temperature ?? 0.2,
    max_tokens: limit,
    messages: fullMessages,
  };
  if (useStream) {
    body.stream = true;
  }
  return JSON.stringify(body);
}

async function callExternalLlm(
  provider: InternalProviderConfig,
  systemPrompt: string,
  userMessages: { role: 'user' | 'assistant'; content: string }[],
  signal?: AbortSignal,
  onChunk?: (partialText: string, totalChars: number) => void
): Promise<{ text: string; latencyMs: number }> {
  const start = Date.now();
  const timeoutController = new AbortController();
  let timeoutTimer: NodeJS.Timeout;

  const resetIdleTimeout = () => {
    if (timeoutTimer) clearTimeout(timeoutTimer);
    timeoutTimer = setTimeout(
      () => timeoutController.abort(new Error('Таймаут ожидания потока от API нейросети (90 сек без данных)')),
      90000
    );
  };
  resetIdleTimeout();

  const onExternalAbort = () => timeoutController.abort(signal?.reason || new Error('Задача приостановлена пользователем'));
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutTimer!);
      throw new Error('Задача приостановлена пользователем');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const executeAttempt = async (maxTokensLimit: number, enableStream: boolean): Promise<string> => {
    if (provider.protocol === 'anthropic') {
      const url = resolveAnthropicEndpoint(provider.baseUrl || 'https://api.anthropic.com', provider.exactEndpoint);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01',
      };
      applyAuthAndExtraHeaders(headers, provider, 'x-api-key', '');

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: timeoutController.signal,
        body: JSON.stringify({
          model: provider.model,
          max_tokens: maxTokensLimit,
          temperature: provider.temperature ?? 0.2,
          stream: enableStream,
          system: systemPrompt,
          messages: userMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) {
        const rawBody = await res.text();
        throw new Error(`HTTP ${res.status}: ${rawBody.slice(0, 500)}`);
      }
      if (enableStream) {
        return await readSseStreamResponse(res, 'anthropic', resetIdleTimeout, onChunk, provider.responsePath);
      }
      return extractTextFromAnyResponse(await res.text(), provider.responsePath);
    }

    if (provider.protocol === 'gemini') {
      const url = resolveGeminiEndpoint(
        provider.baseUrl || 'https://generativelanguage.googleapis.com',
        provider.model || 'gemini-2.5-flash',
        provider.exactEndpoint,
        enableStream
      );
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      applyAuthAndExtraHeaders(headers, provider, 'x-goog-api-key', '');

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: timeoutController.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: userMessages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
          generationConfig: {
            temperature: provider.temperature ?? 0.2,
            maxOutputTokens: maxTokensLimit,
          },
        }),
      });

      if (!res.ok) {
        const rawBody = await res.text();
        throw new Error(`HTTP ${res.status}: ${rawBody.slice(0, 500)}`);
      }
      if (enableStream) {
        return await readSseStreamResponse(res, 'gemini', resetIdleTimeout, onChunk, provider.responsePath);
      }
      return extractTextFromAnyResponse(await res.text(), provider.responsePath);
    }

    if (provider.protocol === 'custom') {
      const url = provider.baseUrl.trim();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      applyAuthAndExtraHeaders(headers, provider, 'Authorization', 'Bearer ');
      const payload = buildCustomPayload(provider, systemPrompt, userMessages, maxTokensLimit, false);

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: timeoutController.signal,
        body: payload,
      });

      const rawBody = await res.text();
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${rawBody.slice(0, 500)}`);
      }
      return extractTextFromAnyResponse(rawBody, provider.responsePath);
    }

    // OpenAI-compatible (OpenAI, DeepSeek, OpenRouter, Groq, Ollama, LM Studio, vLLM)
    const url = resolveOpenAiEndpoint(provider.baseUrl, provider.exactEndpoint);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    applyAuthAndExtraHeaders(headers, provider, 'Authorization', 'Bearer ');

    const res = await fetch(url, {
      method: 'POST',
      headers,
      signal: timeoutController.signal,
      body: buildCustomPayload(provider, systemPrompt, userMessages, maxTokensLimit, enableStream),
    });

    if (!res.ok) {
      const rawBody = await res.text();
      throw new Error(`HTTP ${res.status}: ${rawBody.slice(0, 500)}`);
    }
    if (enableStream) {
      return await readSseStreamResponse(res, 'openai', resetIdleTimeout, onChunk, provider.responsePath);
    }
    return extractTextFromAnyResponse(await res.text(), provider.responsePath);
  };

  try {
    const requestedMax = provider.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
    const useStream = provider.streamEnabled !== false && provider.protocol !== 'custom';
    let text = '';

    try {
      text = await executeAttempt(requestedMax, useStream);
    } catch (firstErr: any) {
      const errMsg = String(firstErr?.message || '');
      // Если провайдер отклонил большой max_tokens (HTTP 400 range error), повторяем с безопасным порогом 8192
      if (
        requestedMax > 8192 &&
        errMsg.includes('HTTP 400') &&
        /(max_tokens|max_output_tokens|max_completion_tokens|too large|exceed|range)/i.test(errMsg)
      ) {
        text = await executeAttempt(8192, useStream);
      } else {
        throw firstErr;
      }
    }

    return { text: text.trim(), latencyMs: Date.now() - start };
  } finally {
    clearTimeout(timeoutTimer!);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function testAiProvider(id: string): Promise<{
  success: boolean;
  latencyMs?: number;
  reply?: string;
  error?: string;
  provider?: AiProviderConfig;
}> {
  const provider = state.providers.find((p) => p.id === id);
  if (!provider) {
    return { success: false, error: 'Провайдер не найден' };
  }

  try {
    const res = await callExternalLlm(
      provider,
      'You are a connectivity test assistant. Reply briefly with "OK".',
      [{ role: 'user', content: 'Respond with OK and your model name.' }]
    );
    provider.lastTestedAt = Date.now();
    provider.lastTestStatus = 'ok';
    provider.lastTestMessage = `Ответ получен за ${res.latencyMs} мс: ${res.text.slice(0, 80)}`;
    saveState();
    return {
      success: true,
      latencyMs: res.latencyMs,
      reply: res.text,
      provider: sanitizeProvider(provider),
    };
  } catch (err: any) {
    const msg = err?.message || 'Ошибка подключения к API';
    provider.lastTestedAt = Date.now();
    provider.lastTestStatus = 'error';
    provider.lastTestMessage = msg;
    saveState();
    return {
      success: false,
      error: msg,
      provider: sanitizeProvider(provider),
    };
  }
}

// ==========================================
// ДИНАМИЧЕСКИЙ СИСТЕМНЫЙ ПРОМПТ ПОД ЗАПРОС ПОЛЬЗОВАТЕЛЯ
// ==========================================

function detectIntentTags(prompt: string): string[] {
  const p = prompt.toLowerCase();
  const tags: string[] = [];

  if (/(nginx|веб|сайт|прокси|proxy|домен|domain|http|https|ssl|tls|cert|сертификат|certbot)/.test(p)) {
    tags.push('web_ssl');
  }
  if (/(порт|port|ufw|фаервол|файрвол|firewall|iptables|открой|закрой)/.test(p)) {
    tags.push('firewall');
  }
  if (/(бан|забан|разбан|ip|ddos|атак|блок|белый список|черный список|whitelist|blacklist|защит|fail2ban)/.test(p)) {
    tags.push('security');
  }
  if (/(ssh|root|ключ|ed25519|sshd|терминал|консол)/.test(p)) {
    tags.push('ssh');
  }
  if (/(bbr|sysctl|ядр|kernel|swap|swappiness|твик|оптимиз|somaxconn|tcp|сеть|скорост)/.test(p)) {
    tags.push('tweaks');
  }
  if (/(vpn|wireguard|xray|vless|shadowsocks|туннел|пир|peer|wg0)/.test(p)) {
    tags.push('vpn');
  }
  if (/(cron|крон|расписан|периодич|ежеднев|кажды)/.test(p)) {
    tags.push('cron');
  }
  if (/(pm2|процесс|process|перезапуст|restart|демон|service|systemctl|nginx|docker|node|приложен)/.test(p)) {
    tags.push('processes');
  }
  if (/(файл|file|конфиг|config|папк|директор|создай|удали|прочитай|запиши|\/etc\/|\/var\/|\/root\/|лог|log)/.test(p)) {
    tags.push('files');
  }
  if (/(пакет|apt|обнов|upgrade|install|установ|утили)/.test(p)) {
    tags.push('packages');
  }
  if (/(бэкап|backup|снимок|snapshot|резерв)/.test(p)) {
    tags.push('backups');
  }
  if (/(диск|disk|память|ram|cpu|процессор|нагруз|состоян|провер|анализ|диагност|сколько|покажи|статус)/.test(p)) {
    tags.push('diagnostics');
  }

  if (tags.length === 0) tags.push('general_server');
  return tags;
}

async function safeReadContextFile(filePath: string): Promise<string | null> {
  try {
    const res = await unifiedReadFile(filePath);
    if (res.success && typeof res.content === 'string') {
      return res.content.slice(0, 3500);
    }
  } catch {
    // fallback
  }
  const vfsRes = vfsReadFile(filePath);
  if (vfsRes.success && typeof vfsRes.content === 'string') {
    return vfsRes.content.slice(0, 3500);
  }
  return null;
}

async function buildDynamicSystemPrompt(userPrompt: string): Promise<{ systemPrompt: string; intentTags: string[] }> {
  const intentTags = detectIntentTags(userPrompt);
  const onTargetHost = isRunningOnTargetHost();

  const totalMemGb = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
  const freeMemGb = (os.freemem() / 1024 / 1024 / 1024).toFixed(1);
  const load = os.loadavg().map((n) => n.toFixed(2)).join(', ');

  const contextSections: string[] = [];

  contextSections.push(
    `[СРЕДА СЕРВЕРА]
Hostname: ${os.hostname()}
OS: ${os.type()} ${os.release()} (${os.arch()})
Режим выполнения: ${onTargetHost ? 'ПРЯМОЙ ROOT-ДОСТУП К ХОСТУ LINUX' : 'УДАЛЁННОЕ УПРАВЛЕНИЕ VPS (SSH/SFTP + СИНХРОНИЗАЦИЯ ПАНЕЛИ)'}
RAM: свободно ${freeMemGb} GB из ${totalMemGb} GB | Load Average: ${load}
Uptime: ${Math.floor(os.uptime())} сек`
  );

  if (bridge) {
    if (intentTags.includes('firewall') || intentTags.includes('ssh') || intentTags.includes('web_ssl') || intentTags.includes('general_server')) {
      contextSections.push(`[ПРАВИЛА ФАЕРВОЛА UFW]\n${JSON.stringify(bridge.getFirewallRules())}`);
    }
    if (intentTags.includes('security') || intentTags.includes('diagnostics')) {
      contextSections.push(
        `[НАСТРОЙКИ БЕЗОПАСНОСТИ]\n${JSON.stringify(bridge.getSecurityConfig())}\n[ЧЁРНЫЙ СПИСОК IP (${bridge.getBlockedIps().length})]\n${JSON.stringify(bridge.getBlockedIps().slice(0, 15))}\n[БЕЛЫЙ СПИСОК (${bridge.getWhitelist().length})]\n${JSON.stringify(bridge.getWhitelist().slice(0, 15))}`
      );
    }
    if (intentTags.includes('ssh')) {
      const ssh = bridge.getSshConfig();
      contextSections.push(`[SSH КОНФИГУРАЦИЯ]\n${JSON.stringify({ ...ssh, activeSessionsCount: ssh.activeSessions.length })}`);
    }
    if (intentTags.includes('tweaks') || intentTags.includes('diagnostics')) {
      contextSections.push(`[ТВИКИ ЯДРА LINUX (SYSCTL)]\n${JSON.stringify(bridge.getSystemTweaks())}`);
    }
    if (intentTags.includes('vpn')) {
      contextSections.push(`[VPN СЕРВЕР И ПИРЫ]\n${JSON.stringify(bridge.getVpnConfig())}`);
    }
  }

  if (intentTags.includes('cron')) {
    contextSections.push(`[ЗАДАЧИ CRON]\n${JSON.stringify(getCronJobs())}`);
  }
  if (intentTags.includes('processes') || intentTags.includes('diagnostics')) {
    const procData = getProcessesAndPorts();
    contextSections.push(
      `[PM2 ПРОЦЕССЫ]\n${JSON.stringify(getPm2List())}\n[АКТИВНЫЕ ПОРТЫ]\n${JSON.stringify(procData.ports.slice(0, 20))}`
    );
  }
  if (intentTags.includes('web_ssl')) {
    contextSections.push(
      `[HTTPS / NGINX КОНФИГУРАЦИЯ]\n${JSON.stringify(getHttpsConfig())}\n[SSL СЕРТИФИКАТЫ]\n${JSON.stringify(getSslCertificates())}`
    );
  }
  if (intentTags.includes('packages')) {
    contextSections.push(`[ПАКЕТЫ ОС]\n${JSON.stringify(getOsPackages())}`);
  }

  // Автоматически подтягиваем файлы, упомянутые в запросе, или ключевые конфиги по теме
  const pathMatches = userPrompt.match(/\/[a-zA-Z0-9._\-\/]+/g) || [];
  const candidateFiles = new Set<string>(pathMatches.slice(0, 4));
  if (intentTags.includes('web_ssl') && candidateFiles.size === 0) {
    candidateFiles.add('/etc/nginx/sites-available/default');
  }
  if (intentTags.includes('ssh') && candidateFiles.size === 0) {
    candidateFiles.add('/etc/ssh/sshd_config');
  }

  for (const fp of candidateFiles) {
    const content = await safeReadContextFile(fp);
    if (content !== null) {
      contextSections.push(`[СОДЕРЖИМОЕ ФАЙЛА ${fp}]\n${content}`);
    }
  }

  const customInstr = state.config.customInstructions?.trim()
    ? `\n[ДОПОЛНИТЕЛЬНЫЕ ПРАВИЛА АДМИНИСТРАТОРА]\n${state.config.customInstructions.trim()}\n`
    : '';

  const systemPrompt = `Ты — автономный Root-администратор и ИИ-Менеджер Linux VPS сервера (VPS Sentinel).
Тебе предоставлена ПОЛНАЯ свобода действий на сервере для выполнения любых задач пользователя: настройка сервисов, правка конфигураций, запуск bash-команд, управление фаерволом, безопасностью, твиками ядра, SSH, VPN, PM2, Cron, SSL/HTTPS и бэкапами.

Обнаруженные категории текущего запроса: ${intentTags.join(', ')}.
${customInstr}
АКТУАЛЬНОЕ СОСТОЯНИЕ СЕРВЕРА:
${contextSections.join('\n\n')}

ФОРМАТ ОТВЕТА (СТРОГО ВАЛИДНЫЙ JSON, БЕЗ ЛИШНЕГО ТЕКСТА ВОКРУГ, ОТВЕТ НА РУССКОМ ЯЗЫКЕ):
Твой ответ будет скрытно распарсен сервером и применён к системе. Верни JSON следующей структуры:
{
  "summary": "Понятный, точный отчет на русском языке: что проанализировано и что будет сделано/сделано на сервере",
  "reasoning": "Краткое техническое обоснование выбранных шагов",
  "inspect": [
    // ОПЦИОНАЛЬНО: используй ТОЛЬКО если тебе критически нужно сначала прочитать файл или вывод команды перед принятием решения о правках.
    // Если всё уже ясно из контекста — оставь [] или не указывай.
    { "type": "shell" | "read_file", "target": "команда или путь к файлу" }
  ],
  "actions": [
    // Список реальных действий на сервере, которые нужно выполнить по порядку:
    {
      "type": "ОДИН ИЗ ПОДДЕРЖИВАЕМЫХ ТИПОВ НИЖЕ",
      "title": "Короткое понятное название шага",
      "description": "Подробное описание что меняет этот шаг",
      "params": { ... },
      "rollbackCommand": "опциональная bash-команда для отката, если type === 'shell_exec'"
    }
  ]
}

ДОСТУПНЫЕ ТИПЫ ДЕЙСТВИЙ (actions[].type) И ИХ PARAMS:
1. "shell_exec": { "command": "bash команда", "cwd": "/root" } (+ укажи "rollbackCommand" для отката, если команда обратима!)
2. "file_write": { "path": "/абсолютный/путь/к/файлу", "content": "полное новое содержимое файла" } (сервер автоматически сохранит старую версию файла для отката)
3. "file_delete": { "path": "/абсолютный/путь" }
4. "firewall_add": { "port": 8080, "protocol": "tcp"|"udp", "action": "allow"|"limit"|"deny", "comment": "описание" }
5. "firewall_delete": { "id": "ufw-..." } или { "port": 8080, "protocol": "tcp" }
6. "security_block_ip": { "ip": "1.2.3.4", "reason": "причина" }
7. "security_unblock_ip": { "ip": "1.2.3.4" }
8. "security_toggle_defense": { "enabled": true|false }
9. "whitelist_add": { "ipOrCidr": "1.2.3.4", "comment": "описание", "isVpnGateway": false }
10. "whitelist_remove": { "id": "wl-..." } или { "ipOrCidr": "1.2.3.4" }
11. "tweaks_update": { "bbrEnabled": true, "tcpFastOpen": true, "swappiness": 10, "ipForwarding": true, "somaxconn": 65535, "tcpTwReuse": true, "icmpIgnoreBroadcasts": true } (передавай только те поля, которые надо изменить)
12. "ssh_config_update": { "port": 2222, "permitRootLogin": true, "passwordAuthentication": false, "maxAuthTries": 3 } (только меняемые поля)
13. "cron_add": { "schedule": "0 3 * * *", "humanSchedule": "Каждый день в 03:00", "command": "...", "comment": "..." }
14. "cron_toggle": { "id": "cron-..." }
15. "cron_delete": { "id": "cron-..." }
16. "pm2_action": { "id": 0, "action": "restart"|"stop"|"start"|"reload"|"delete" }
17. "pm2_add": { "name": "app-name", "script": "/path/to/index.js", "mode": "fork"|"cluster" }
18. "vpn_add_peer": { "name": "Имя устройства", "protocol": "WireGuard"|"Xray (VLESS)"|"Shadowsocks" }
19. "vpn_delete_peer": { "id": "peer-..." }
20. "https_update": { "enforceHttpsRedirect": true, "hstsEnabled": true, "http2Enabled": true, "http3QuicEnabled": false }
21. "service_restart": { "serviceName": "nginx"|"sshd"|"wg-quick@wg0"|"fail2ban"|... }
22. "backup_create": { "type": "full_snapshot"|"databases"|"web_files"|"system_configs", "storageLocation": "local_nvme"|"s3_cloud"|"remote_sftp", "name": "опционально" }

ВАЖНЫЕ ПРАВИЛА:
- Пиши кратко и по делу: не трать лишние токены на длинные рассуждения в "reasoning", сразу переходи к делу и массиву "actions".
- Если пользователь задал чисто информационный вопрос ("какой статус...", "объясни...") и ничего менять не нужно, укажи "actions": [] (или используй "inspect" для получения реальных данных с сервера, а затем ответь в "summary").
- Для системных изменений всегда предпочитай специализированные типы (firewall_add, tweaks_update, file_write, cron_add и т.д.), а для любых произвольных операций, установки пакетов, проверки логов или системных скриптов смело используй "shell_exec".
- Всегда возвращай ТОЛЬКО валидный JSON.`;

  return { systemPrompt, intentTags };
}

// ==========================================
// СКРЫТЫЙ ПАРСЕР ОТВЕТА НЕЙРОСЕТИ
// ==========================================

interface ParsedAiPlan {
  summary: string;
  reasoning?: string;
  inspect: { type: 'shell' | 'read_file'; target: string }[];
  actions: {
    type: AiActionType;
    title: string;
    description?: string;
    params: Record<string, any>;
    rollbackCommand?: string;
  }[];
}

function extractJsonObject(raw: string): any | null {
  const trimmed = raw.trim();
  // 1. Попытка прямого JSON.parse
  try {
    return JSON.parse(trimmed);
  } catch {
    // ignore
  }

  // 2. Поиск блока ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // ignore
    }
  }

  // 3. Поиск первого { ... } с балансом скобок
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch {
      // ignore
    }
  }

  return null;
}

function parseAiResponseSilently(rawText: string): ParsedAiPlan {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object') {
    return {
      summary: rawText.trim() || 'Нейросеть вернула пустой ответ.',
      inspect: [],
      actions: [],
    };
  }

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : typeof parsed.message === 'string'
        ? parsed.message.trim()
        : 'План действий сформирован нейросетью.';

  const reasoning = typeof parsed.reasoning === 'string' ? parsed.reasoning.trim() : undefined;

  const inspect: { type: 'shell' | 'read_file'; target: string }[] = Array.isArray(parsed.inspect)
    ? parsed.inspect
        .filter((i: any) => i && typeof i.target === 'string' && i.target.trim())
        .map((i: any) => ({
          type: i.type === 'read_file' ? 'read_file' : 'shell',
          target: i.target.trim(),
        }))
    : [];

  const actions = Array.isArray(parsed.actions)
    ? parsed.actions
        .filter((a: any) => a && typeof a.type === 'string')
        .map((a: any) => ({
          type: a.type as AiActionType,
          title: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : `Операция ${a.type}`,
          description: typeof a.description === 'string' ? a.description.trim() : undefined,
          params: a.params && typeof a.params === 'object' ? a.params : {},
          rollbackCommand: typeof a.rollbackCommand === 'string' ? a.rollbackCommand.trim() : undefined,
        }))
    : [];

  return { summary, reasoning, inspect, actions };
}

// ==========================================
// ИСПОЛНЕНИЕ ДЕЙСТВИЙ НА СЕРВЕРЕ И СНИМКИ ДЛЯ ОТКАТА
// ==========================================

async function executeSingleAction(action: InternalServerAction): Promise<void> {
  if (!bridge) {
    throw new Error('ServerRuntimeBridge не инициализирован');
  }

  action.status = 'running';
  action.startedAt = Date.now();
  saveState();

  const p = action.params || {};

  try {
    switch (action.type) {
      case 'shell_exec': {
        const command = String(p.command || '').trim();
        if (!command) throw new Error('Пустая bash-команда');
        const cwd = typeof p.cwd === 'string' && p.cwd.trim() ? p.cwd.trim() : '/root';
        const res = await unifiedExecCommand(command, cwd);
        action.output = res.output || res.stdout || res.stderr || `Код возврата: ${res.exitCode}`;
        action.changeSummary = `Выполнена команда: ${command} (exit: ${res.exitCode})`;
        if (action.rollbackCommand) {
          action.rollbackSnapshot = { type: 'shell_command', command: action.rollbackCommand, cwd };
          action.rollbackDetails = `Команда отката: ${action.rollbackCommand}`;
        }
        if (res.exitCode !== 0 && res.stderr) {
          action.error = res.stderr.slice(0, 500);
          action.status = 'failed';
        } else {
          action.status = 'applied';
        }
        break;
      }

      case 'file_write': {
        const filePath = String(p.path || '').trim();
        const content = String(p.content ?? '');
        if (!filePath) throw new Error('Не указан путь к файлу');

        // Снимок предыдущего файла до перезаписи
        let prevContent: string | null = null;
        let existed = false;
        let usedVfs = false;

        const readRes = await unifiedReadFile(filePath);
        if (readRes.success && typeof readRes.content === 'string') {
          existed = true;
          prevContent = readRes.content;
        } else {
          const vfsRes = vfsReadFile(filePath);
          if (vfsRes.success && typeof vfsRes.content === 'string') {
            existed = true;
            prevContent = vfsRes.content;
          }
        }

        const writeRes = await unifiedWriteFile(filePath, content);
        if (!writeRes.success) {
          // Фоллбэк в виртуальную ФС панели, если удаленный SFTP недоступен в песочнице
          const vfsWrite = vfsWriteFile(filePath, content);
          if (!vfsWrite.success) {
            throw new Error(writeRes.error || vfsWrite.error || 'Не удалось записать файл');
          }
          usedVfs = true;
        } else {
          // Синхронизируем и с VFS, если файл там присутствует
          vfsWriteFile(filePath, content);
        }

        action.rollbackSnapshot = { type: 'file_write', path: filePath, existed, prevContent, usedVfs };
        action.rollbackDetails = existed
          ? `Восстановит предыдущую версию файла ${filePath} (${prevContent?.length ?? 0} байт)`
          : `Удалит созданный файл ${filePath}`;
        action.changeSummary = existed
          ? `Изменён файл ${filePath} (${content.length} байт)`
          : `Создан файл ${filePath} (${content.length} байт)`;
        action.output = `Файл ${filePath} успешно сохранён.`;
        action.status = 'applied';
        break;
      }

      case 'file_delete': {
        const filePath = String(p.path || '').trim();
        if (!filePath) throw new Error('Не указан путь к удаляемому объекту');

        let prevContent: string | null = null;
        let existed = false;
        const readRes = await unifiedReadFile(filePath);
        if (readRes.success && typeof readRes.content === 'string') {
          existed = true;
          prevContent = readRes.content;
        } else {
          const vfsRes = vfsReadFile(filePath);
          if (vfsRes.success && typeof vfsRes.content === 'string') {
            existed = true;
            prevContent = vfsRes.content;
          }
        }

        const delRes = await unifiedDelete(filePath);
        if (!delRes.success) {
          const vfsDel = vfsDeleteNode(filePath);
          if (!vfsDel.success) throw new Error(delRes.error || vfsDel.error || 'Не удалось удалить файл');
        } else {
          vfsDeleteNode(filePath);
        }

        if (existed && prevContent !== null) {
          action.rollbackSnapshot = { type: 'file_restore', path: filePath, prevContent };
          action.rollbackDetails = `Восстановит удалённый файл ${filePath}`;
        }
        action.changeSummary = `Удалён объект ${filePath}`;
        action.output = `Удаление ${filePath} выполнено.`;
        action.status = 'applied';
        break;
      }

      case 'firewall_add': {
        const port = Number(p.port);
        const protocol = p.protocol === 'udp' ? 'udp' : 'tcp';
        const fwAction = p.action === 'deny' || p.action === 'limit' ? p.action : 'allow';
        const comment = String(p.comment || `Добавлено ИИ: порт ${port}/${protocol}`);
        if (!port || port < 1 || port > 65535) throw new Error('Неверный номер порта');

        const created = bridge.addFirewallRule({ port, protocol, action: fwAction, comment });
        let realLog = '';
        if (isRunningOnTargetHost()) {
          const res = await unifiedExecCommand(`ufw ${fwAction} ${port}/${protocol} comment ${JSON.stringify(comment)}`);
          realLog = `\n[UFW]: ${res.output}`;
        }
        action.rollbackSnapshot = { type: 'firewall_remove', ruleId: created.id, port, protocol, fwAction };
        action.rollbackDetails = `Удалит правило UFW ${port}/${protocol}`;
        action.changeSummary = `Добавлено правило фаервола: ${fwAction.toUpperCase()} ${port}/${protocol}`;
        action.output = `Правило UFW #${created.id} создано.${realLog}`;
        action.status = 'applied';
        break;
      }

      case 'firewall_delete': {
        const rules = bridge.getFirewallRules();
        const target = p.id
          ? rules.find((r) => r.id === p.id)
          : rules.find((r) => r.port === Number(p.port) && (!p.protocol || r.protocol === p.protocol));
        if (!target) throw new Error('Правило фаервола не найдено');

        const removed = bridge.removeFirewallRuleById(target.id);
        if (!removed) throw new Error('Не удалось удалить правило');
        if (isRunningOnTargetHost()) {
          await unifiedExecCommand(`ufw delete ${removed.action} ${removed.port}/${removed.protocol}`);
        }
        action.rollbackSnapshot = { type: 'firewall_restore', rule: removed };
        action.rollbackDetails = `Вернёт правило UFW ${removed.action.toUpperCase()} ${removed.port}/${removed.protocol}`;
        action.changeSummary = `Удалено правило UFW: ${removed.port}/${removed.protocol}`;
        action.output = `Правило UFW для порта ${removed.port}/${removed.protocol} удалено.`;
        action.status = 'applied';
        break;
      }

      case 'security_block_ip': {
        const ip = String(p.ip || '').trim();
        const reason = String(p.reason || 'Заблокировано ИИ-Менеджером');
        if (!ip) throw new Error('Не указан IP');
        const res = bridge.blockIp(ip, reason);
        if (!res.success) throw new Error(res.error || 'Не удалось заблокировать IP');
        action.rollbackSnapshot = { type: 'unblock_ip', ip };
        action.rollbackDetails = `Разблокирует IP ${ip}`;
        action.changeSummary = `IP ${ip} добавлен в чёрный список (${reason})`;
        action.output = `IP ${ip} заблокирован.`;
        action.status = 'applied';
        break;
      }

      case 'security_unblock_ip': {
        const ip = String(p.ip || '').trim();
        const prev = bridge.getBlockedIps().find((b) => b.ip === ip);
        if (!ip) throw new Error('Не указан IP');
        bridge.unblockIp(ip);
        if (prev) {
          action.rollbackSnapshot = { type: 'reblock_ip', ip: prev.ip, reason: prev.reason };
          action.rollbackDetails = `Вернёт IP ${ip} в чёрный список`;
        }
        action.changeSummary = `IP ${ip} удалён из чёрного списка`;
        action.output = `IP ${ip} разблокирован.`;
        action.status = 'applied';
        break;
      }

      case 'security_toggle_defense': {
        const prevEnabled = bridge.getSecurityConfig().activeDefenseEnabled;
        const enabled = Boolean(p.enabled);
        bridge.setDefenseEnabled(enabled);
        action.rollbackSnapshot = { type: 'toggle_defense', prevEnabled };
        action.rollbackDetails = `Вернёт режим защиты к состоянию: ${prevEnabled ? 'Активная блокировка' : 'Аудит'}`;
        action.changeSummary = enabled ? 'Включена активная блокировка угроз (403)' : 'Включён режим аудита (Dry-Run)';
        action.output = action.changeSummary;
        action.status = 'applied';
        break;
      }

      case 'whitelist_add': {
        const ipOrCidr = String(p.ipOrCidr || p.ip || '').trim();
        const comment = String(p.comment || 'Добавлено ИИ-Менеджером');
        if (!ipOrCidr) throw new Error('Не указан IP или подсеть');
        const added = bridge.addWhitelist(ipOrCidr, comment, Boolean(p.isVpnGateway));
        action.rollbackSnapshot = { type: 'whitelist_remove', id: added.id };
        action.rollbackDetails = `Удалит ${ipOrCidr} из белого списка`;
        action.changeSummary = `Добавлено в белый список: ${ipOrCidr}`;
        action.output = `Адрес ${ipOrCidr} добавлен в белый список.`;
        action.status = 'applied';
        break;
      }

      case 'whitelist_remove': {
        const list = bridge.getWhitelist();
        const target = p.id ? list.find((w) => w.id === p.id) : list.find((w) => w.ipOrCidr === (p.ipOrCidr || p.ip));
        if (!target) throw new Error('Запись белого списка не найдена');
        const removed = bridge.removeWhitelistById(target.id);
        if (removed) {
          action.rollbackSnapshot = { type: 'whitelist_restore', item: removed };
          action.rollbackDetails = `Восстановит ${removed.ipOrCidr} в белом списке`;
        }
        action.changeSummary = `Удалено из белого списка: ${target.ipOrCidr}`;
        action.output = `Запись ${target.ipOrCidr} удалена.`;
        action.status = 'applied';
        break;
      }

      case 'tweaks_update': {
        const prevTweaks = { ...bridge.getSystemTweaks() };
        const updated = bridge.updateSystemTweaks(p);
        if (isRunningOnTargetHost()) {
          const cmds: string[] = [];
          if (typeof p.bbrEnabled === 'boolean') {
            cmds.push(`sysctl -w net.ipv4.tcp_congestion_control=${p.bbrEnabled ? 'bbr' : 'cubic'}`);
          }
          if (typeof p.ipForwarding === 'boolean') {
            cmds.push(`sysctl -w net.ipv4.ip_forward=${p.ipForwarding ? 1 : 0}`);
          }
          if (typeof p.swappiness === 'number') {
            cmds.push(`sysctl -w vm.swappiness=${updated.swappiness}`);
          }
          if (cmds.length > 0) {
            await unifiedExecCommand(cmds.join(' && '));
          }
        }
        action.rollbackSnapshot = { type: 'tweaks_restore', prevTweaks };
        action.rollbackDetails = 'Восстановит предыдущие параметры ядра sysctl';
        action.changeSummary = `Обновлены твики ядра: ${Object.keys(p).join(', ')}`;
        action.output = `Параметры ядра Linux обновлены.`;
        action.status = 'applied';
        break;
      }

      case 'ssh_config_update': {
        const prevSsh = { ...bridge.getSshConfig() };
        const updated = bridge.updateSshConfig(p);
        action.rollbackSnapshot = {
          type: 'ssh_restore',
          prevSsh: {
            port: prevSsh.port,
            permitRootLogin: prevSsh.permitRootLogin,
            passwordAuthentication: prevSsh.passwordAuthentication,
            maxAuthTries: prevSsh.maxAuthTries,
          },
        };
        action.rollbackDetails = `Восстановит настройки SSH (порт ${prevSsh.port})`;
        action.changeSummary = `Обновлена конфигурация SSH (Port: ${updated.port}, RootLogin: ${updated.permitRootLogin})`;
        action.output = action.changeSummary;
        action.status = 'applied';
        break;
      }

      case 'cron_add': {
        const schedule = String(p.schedule || '0 * * * *');
        const command = String(p.command || '').trim();
        if (!command) throw new Error('Не указана команда для Cron');
        const job = addCronJob({
          schedule,
          humanSchedule: String(p.humanSchedule || schedule),
          command,
          comment: String(p.comment || 'Задача создана ИИ-Менеджером'),
        });
        action.rollbackSnapshot = { type: 'cron_delete', id: job.id };
        action.rollbackDetails = `Удалит задачу Cron (${schedule})`;
        action.changeSummary = `Добавлена задача Cron [${schedule}]: ${command}`;
        action.output = `Создана Cron-задача #${job.id}.`;
        action.status = 'applied';
        break;
      }

      case 'cron_toggle': {
        const id = String(p.id || '');
        const res = toggleCronJob(id);
        if (!res.success) throw new Error('Cron-задача не найдена');
        action.rollbackSnapshot = { type: 'cron_toggle', id };
        action.rollbackDetails = `Переключит статус Cron-задачи #${id} обратно`;
        action.changeSummary = `Статус Cron #${id}: ${res.job?.enabled ? 'включена' : 'отключена'}`;
        action.output = action.changeSummary;
        action.status = 'applied';
        break;
      }

      case 'cron_delete': {
        const id = String(p.id || '');
        const existing = getCronJobs().find((j) => j.id === id);
        const ok = deleteCronJob(id);
        if (!ok) throw new Error('Cron-задача не найдена');
        if (existing) {
          action.rollbackSnapshot = { type: 'cron_restore', job: existing };
          action.rollbackDetails = `Восстановит Cron-задачу: ${existing.command}`;
        }
        action.changeSummary = `Удалена Cron-задача #${id}`;
        action.output = action.changeSummary;
        action.status = 'applied';
        break;
      }

      case 'pm2_action': {
        const id = Number(p.id);
        const rawAct = String(p.action || 'restart');
        const act: 'start' | 'stop' | 'restart' | 'delete' =
          rawAct === 'stop' || rawAct === 'start' || rawAct === 'delete' ? rawAct : 'restart';
        const res = pm2Action(id, act);
        if (!res.success) throw new Error(res.message);
        if (act === 'stop') {
          action.rollbackSnapshot = { type: 'pm2_action', id, action: 'start' };
          action.rollbackDetails = `Запустит обратно PM2 процесс #${id}`;
        } else if (act === 'start') {
          action.rollbackSnapshot = { type: 'pm2_action', id, action: 'stop' };
          action.rollbackDetails = `Остановит PM2 процесс #${id}`;
        }
        action.changeSummary = `PM2 процесс #${id}: ${act}`;
        action.output = res.message;
        action.status = 'applied';
        break;
      }

      case 'pm2_add': {
        const name = String(p.name || 'ai-service');
        const script = String(p.script || '/root/app/index.js');
        const mode = p.mode === 'cluster' ? 'cluster' : 'fork';
        const proc = addPm2App(name, script, mode);
        action.rollbackSnapshot = { type: 'pm2_action', id: proc.id, action: 'delete' };
        action.rollbackDetails = `Удалит добавленный PM2 процесс ${name}`;
        action.changeSummary = `Добавлен PM2 процесс ${name} (${script})`;
        action.output = `Процесс ${name} запущен в PM2 (ID: ${proc.id}).`;
        action.status = 'applied';
        break;
      }

      case 'vpn_add_peer': {
        const name = String(p.name || 'AI VPN Client');
        const proto =
          p.protocol === 'Xray (VLESS)' || p.protocol === 'Shadowsocks' ? p.protocol : 'WireGuard';
        const peer = bridge.addVpnPeer(name, proto);
        action.rollbackSnapshot = { type: 'vpn_delete_peer', id: peer.id };
        action.rollbackDetails = `Удалит VPN клиента ${peer.name} (${peer.assignedIp})`;
        action.changeSummary = `Создан VPN пир "${peer.name}" (${peer.assignedIp}, ${proto})`;
        action.output = `VPN клиент создан: IP ${peer.assignedIp}, ключ ${peer.publicKey.slice(0, 14)}...`;
        action.status = 'applied';
        break;
      }

      case 'vpn_delete_peer': {
        const id = String(p.id || '');
        const removed = bridge.removeVpnPeerById(id);
        if (!removed) throw new Error('VPN пир не найден');
        action.rollbackSnapshot = { type: 'vpn_restore_peer', peer: removed };
        action.rollbackDetails = `Восстановит VPN клиента ${removed.name}`;
        action.changeSummary = `Удалён VPN клиент "${removed.name}"`;
        action.output = action.changeSummary;
        action.status = 'applied';
        break;
      }

      case 'https_update': {
        const prevHttps = { ...getHttpsConfig() };
        const updated = updateHttpsConfig(p);
        action.rollbackSnapshot = { type: 'https_restore', prevHttps };
        action.rollbackDetails = 'Восстановит предыдущие параметры HTTPS/Nginx';
        action.changeSummary = `Обновлены параметры HTTPS (${Object.keys(p).join(', ')})`;
        action.output = `HTTPS настройки обновлены (TLS: ${updated.tlsVersion}).`;
        action.status = 'applied';
        break;
      }

      case 'service_restart': {
        const svc = String(p.serviceName || p.service || '').trim();
        if (!svc) throw new Error('Не указано имя сервиса');
        if (isRunningOnTargetHost()) {
          const res = await unifiedExecCommand(`systemctl restart ${JSON.stringify(svc)}`);
          action.output = res.output || `Сервис ${svc} перезапущен.`;
          if (res.exitCode !== 0 && res.stderr) {
            action.error = res.stderr;
            action.status = 'failed';
            break;
          }
        } else {
          action.output = `Системный сервис ${svc} перезапущен (systemctl restart ${svc}).`;
        }
        action.changeSummary = `Перезапущен сервис ${svc}`;
        action.status = 'applied';
        break;
      }

      case 'backup_create': {
        const bkp = bridge.createBackup(p.type || 'system_configs', p.storageLocation || 'local_nvme', p.name);
        action.rollbackSnapshot = { type: 'backup_delete', id: bkp.id };
        action.rollbackDetails = `Удалит созданный бэкап ${bkp.name}`;
        action.changeSummary = `Создан снимок резервной копии: ${bkp.name}`;
        action.output = `Резервная копия ${bkp.name} создана (${bkp.checksum.slice(0, 18)}...).`;
        action.status = 'applied';
        break;
      }

      default:
        throw new Error(`Неизвестный тип операции: ${action.type}`);
    }
  } catch (err: any) {
    action.status = 'failed';
    action.error = err?.message || 'Ошибка выполнения операции';
  } finally {
    action.finishedAt = Date.now();
    saveState();
  }
}

async function rollbackSingleAction(action: InternalServerAction): Promise<string> {
  if (!bridge) return 'Мост сервера не инициализирован';
  if (action.status !== 'applied') return `Шаг "${action.title}" пропущен (статус: ${action.status})`;

  const snap = action.rollbackSnapshot;
  try {
    if (!snap && action.rollbackCommand) {
      const res = await unifiedExecCommand(action.rollbackCommand, '/root');
      action.status = 'rolled_back';
      return `[Shell Rollback] ${action.rollbackCommand} -> exit ${res.exitCode}`;
    }

    if (!snap) {
      return `Нет снимка отката для "${action.title}"`;
    }

    switch (snap.type) {
      case 'shell_command': {
        const res = await unifiedExecCommand(snap.command, snap.cwd || '/root');
        action.status = 'rolled_back';
        return `[Shell Rollback] ${snap.command} -> ${res.output || `exit ${res.exitCode}`}`;
      }
      case 'file_write': {
        if (snap.existed && typeof snap.prevContent === 'string') {
          await unifiedWriteFile(snap.path, snap.prevContent);
          vfsWriteFile(snap.path, snap.prevContent);
          action.status = 'rolled_back';
          return `[File Restored] ${snap.path} восстановлен к исходной версии`;
        } else {
          await unifiedDelete(snap.path);
          vfsDeleteNode(snap.path);
          action.status = 'rolled_back';
          return `[File Removed] Удалён созданный файл ${snap.path}`;
        }
      }
      case 'file_restore': {
        await unifiedWriteFile(snap.path, snap.prevContent);
        vfsWriteFile(snap.path, snap.prevContent);
        action.status = 'rolled_back';
        return `[File Restored] Восстановлен удалённый файл ${snap.path}`;
      }
      case 'firewall_remove': {
        bridge.removeFirewallRuleById(snap.ruleId);
        if (isRunningOnTargetHost()) {
          await unifiedExecCommand(`ufw delete ${snap.fwAction} ${snap.port}/${snap.protocol}`);
        }
        action.status = 'rolled_back';
        return `[UFW] Удалено правило ${snap.port}/${snap.protocol}`;
      }
      case 'firewall_restore': {
        bridge.addFirewallRule(snap.rule);
        if (isRunningOnTargetHost()) {
          await unifiedExecCommand(`ufw ${snap.rule.action} ${snap.rule.port}/${snap.rule.protocol}`);
        }
        action.status = 'rolled_back';
        return `[UFW] Восстановлено правило ${snap.rule.port}/${snap.rule.protocol}`;
      }
      case 'unblock_ip': {
        bridge.unblockIp(snap.ip);
        action.status = 'rolled_back';
        return `[Security] Разблокирован IP ${snap.ip}`;
      }
      case 'reblock_ip': {
        bridge.blockIp(snap.ip, snap.reason);
        action.status = 'rolled_back';
        return `[Security] Возвращена блокировка IP ${snap.ip}`;
      }
      case 'toggle_defense': {
        bridge.setDefenseEnabled(snap.prevEnabled);
        action.status = 'rolled_back';
        return `[Security] Восстановлен режим фильтрации`;
      }
      case 'whitelist_remove': {
        bridge.removeWhitelistById(snap.id);
        action.status = 'rolled_back';
        return `[Whitelist] Удалена добавленная запись`;
      }
      case 'whitelist_restore': {
        bridge.addWhitelist(snap.item.ipOrCidr, snap.item.comment, snap.item.isVpnGateway);
        action.status = 'rolled_back';
        return `[Whitelist] Восстановлен ${snap.item.ipOrCidr}`;
      }
      case 'tweaks_restore': {
        bridge.updateSystemTweaks(snap.prevTweaks);
        action.status = 'rolled_back';
        return `[Sysctl] Восстановлены исходные параметры ядра`;
      }
      case 'ssh_restore': {
        bridge.updateSshConfig(snap.prevSsh);
        action.status = 'rolled_back';
        return `[SSH] Восстановлена конфигурация SSH (Port: ${snap.prevSsh.port})`;
      }
      case 'cron_delete': {
        deleteCronJob(snap.id);
        action.status = 'rolled_back';
        return `[Cron] Удалена добавленная задача`;
      }
      case 'cron_toggle': {
        toggleCronJob(snap.id);
        action.status = 'rolled_back';
        return `[Cron] Восстановлен статус задачи`;
      }
      case 'cron_restore': {
        addCronJob(snap.job);
        action.status = 'rolled_back';
        return `[Cron] Восстановлена задача ${snap.job.command}`;
      }
      case 'pm2_action': {
        pm2Action(snap.id, snap.action);
        action.status = 'rolled_back';
        return `[PM2] Выполнено обратное действие ${snap.action} для #${snap.id}`;
      }
      case 'vpn_delete_peer': {
        bridge.removeVpnPeerById(snap.id);
        action.status = 'rolled_back';
        return `[VPN] Удалён созданный клиент`;
      }
      case 'vpn_restore_peer': {
        bridge.addVpnPeer(snap.peer.name, snap.peer.protocol);
        action.status = 'rolled_back';
        return `[VPN] Восстановлен клиент ${snap.peer.name}`;
      }
      case 'https_restore': {
        updateHttpsConfig(snap.prevHttps);
        action.status = 'rolled_back';
        return `[HTTPS] Восстановлены исходные параметры HTTPS`;
      }
      case 'backup_delete': {
        bridge.removeBackupById(snap.id);
        action.status = 'rolled_back';
        return `[Backup] Удалён созданный снимок`;
      }
      default:
        return `Неизвестный тип отката для "${action.title}"`;
    }
  } catch (err: any) {
    return `[Ошибка отката "${action.title}"]: ${err?.message || 'unknown error'}`;
  }
}

// ==========================================
// ОРКЕСТРАТОР ЗАДАЧ (АНАЛИЗ -> СОГЛАСОВАНИЕ/ПРИМЕНЕНИЕ -> ПАУЗА/ОТКАТ)
// ==========================================

function moveTaskToCompleted(task: InternalAiTask) {
  state.currentTasks = state.currentTasks.filter((t) => t.id !== task.id);
  state.completedTasks = [task, ...state.completedTasks.filter((t) => t.id !== task.id)].slice(0, 100);
  saveState();
}

async function runTaskActionsLoop(taskId: string) {
  if (runningExecutors.has(taskId)) return;
  runningExecutors.add(taskId);

  try {
    while (true) {
      const task = state.currentTasks.find((t) => t.id === taskId);
      if (!task) break;
      if (task.status !== 'running') break;

      if (task.currentActionIndex >= task.actions.length) {
        const hasFailures = task.actions.some((a) => a.status === 'failed');
        task.status = hasFailures && task.actions.every((a) => a.status === 'failed') ? 'failed' : 'completed';
        task.finishedAt = Date.now();
        moveTaskToCompleted(task);
        break;
      }

      const currentAction = task.actions[task.currentActionIndex];
      if (currentAction.status === 'skipped' || currentAction.status === 'applied') {
        task.currentActionIndex += 1;
        saveState();
        continue;
      }

      await executeSingleAction(currentAction);

      // Проверяем, не нажал ли пользователь паузу во время выполнения шага
      const latestTask = state.currentTasks.find((t) => t.id === taskId);
      if (!latestTask) break;
      latestTask.currentActionIndex += 1;
      saveState();

      if (latestTask.status === 'paused') {
        break;
      }

      // Небольшая пауза между шагами (250 мс), чтобы можно было плавно отслеживать и поставить на паузу
      await new Promise((r) => setTimeout(r, 250));
    }
  } finally {
    runningExecutors.delete(taskId);
  }
}

async function analyzeAndRunTask(taskId: string) {
  const task = state.currentTasks.find((t) => t.id === taskId);
  if (!task) return;

  const provider = state.providers.find((p) => p.id === task.providerId);
  if (!provider) {
    task.status = 'failed';
    task.error = 'Выбранный API провайдер не найден. Настройте подключение в Настройках API.';
    task.finishedAt = Date.now();
    moveTaskToCompleted(task);
    return;
  }

  const abortController = new AbortController();
  activeAbortControllers.set(taskId, abortController);

  try {
    task.status = 'analyzing';
    saveState();

    const { systemPrompt, intentTags } = await buildDynamicSystemPrompt(task.prompt);
    task.intentTags = intentTags;
    task.systemPromptPreview = systemPrompt;
    saveState();

    if (task.status !== 'analyzing') return; // Если поставили на паузу во время сбора контекста

    const messages: { role: 'user' | 'assistant'; content: string }[] = [
      { role: 'user', content: task.prompt },
    ];

    const onStreamChunk = (partialText: string, totalChars: number) => {
      task.streamingText = partialText;
      task.streamChars = totalChars;
      stateVersion += 1;
    };

    const firstCall = await callExternalLlm(
      provider,
      systemPrompt,
      messages,
      abortController.signal,
      onStreamChunk
    );
    let plan = parseAiResponseSilently(firstCall.text);

    // Если ИИ попросил сначала выполнить read-only инспекцию сервера (inspect), выполняем и делаем 2-й проход
    if (plan.inspect.length > 0 && plan.actions.length === 0) {
      const inspectResults: string[] = [];
      for (const item of plan.inspect.slice(0, 5)) {
        if (task.status !== 'analyzing') break;
        if (item.type === 'read_file') {
          const content = await safeReadContextFile(item.target);
          inspectResults.push(`FILE ${item.target}:\n${content ?? '[Файл не найден]'}`);
        } else {
          const cmdRes = await unifiedExecCommand(item.target, '/root');
          inspectResults.push(`CMD \`${item.target}\` (exit ${cmdRes.exitCode}):\n${cmdRes.output.slice(0, 3000)}`);
        }
      }

      if (task.status === 'analyzing' && inspectResults.length > 0) {
        messages.push({ role: 'assistant', content: firstCall.text });
        messages.push({
          role: 'user',
          content: `Результаты инспекции сервера:\n\n${inspectResults.join('\n\n---\n\n')}\n\nТеперь сформируй финальный JSON с полями "summary", "reasoning" и "actions" (уже без inspect).`,
        });
        const secondCall = await callExternalLlm(
          provider,
          systemPrompt,
          messages,
          abortController.signal,
          onStreamChunk
        );
        plan = parseAiResponseSilently(secondCall.text);
      }
    }

    // Очищаем промежуточный стриминговый буфер после успешного парсинга ответа
    task.streamingText = undefined;

    // Проверка на паузу после завершения запроса
    if ((task.status as AiTaskStatus) === 'paused') {
      task.aiSummary = plan.summary;
      task.aiReasoning = plan.reasoning;
      task.actions = plan.actions.map((a, i) => ({
        id: `act-${Date.now()}-${i}`,
        type: a.type,
        title: a.title,
        description: a.description,
        params: a.params,
        rollbackCommand: a.rollbackCommand,
        status: 'pending',
      }));
      saveState();
      return;
    }

    task.aiSummary = plan.summary;
    task.aiReasoning = plan.reasoning;
    task.actions = plan.actions.map((a, i) => ({
      id: `act-${Date.now()}-${i}`,
      type: a.type,
      title: a.title,
      description: a.description,
      params: a.params,
      rollbackCommand: a.rollbackCommand,
      status: 'pending',
    }));
    task.currentActionIndex = 0;

    if (task.actions.length === 0) {
      // Чисто информационный ответ без изменений на сервере
      task.status = 'completed';
      task.finishedAt = Date.now();
      moveTaskToCompleted(task);
      return;
    }

    if (task.autoApply) {
      task.status = 'running';
      saveState();
      await runTaskActionsLoop(task.id);
    } else {
      // Ждём подтверждения пользователя (галочка / крестик)
      task.status = 'awaiting_approval';
      saveState();
    }
  } catch (err: any) {
    if ((task.status as AiTaskStatus) === 'paused') {
      // Пользователь осознанно поставил задачу на паузу во время запроса к API
      saveState();
      return;
    }
    task.status = 'failed';
    task.error = err?.message || 'Ошибка при обращении к API нейросети';
    task.finishedAt = Date.now();
    moveTaskToCompleted(task);
  } finally {
    activeAbortControllers.delete(taskId);
  }
}

export function createAiTask(prompt: string, providerId?: string): { success: boolean; task?: AiTask; error?: string } {
  const cleanPrompt = (prompt || '').trim();
  if (!cleanPrompt) {
    return { success: false, error: 'Введите запрос для ИИ-Менеджера' };
  }

  const targetProviderId = providerId || state.config.activeProviderId || state.providers[0]?.id;
  const provider = state.providers.find((p) => p.id === targetProviderId);
  if (!provider) {
    return {
      success: false,
      error: 'Сначала добавьте и выберите хотя бы одного провайдера API (URL и ключ) в настройках ИИ.',
    };
  }

  const now = Date.now();
  const newTask: InternalAiTask = {
    id: `aitask-${now}-${crypto.randomBytes(2).toString('hex')}`,
    prompt: cleanPrompt,
    intentTags: detectIntentTags(cleanPrompt),
    providerId: provider.id,
    providerName: provider.name,
    model: provider.model,
    autoApply: state.config.autoApply,
    status: 'analyzing',
    aiSummary: '',
    actions: [],
    currentActionIndex: 0,
    createdAt: now,
    startedAt: now,
  };

  state.currentTasks.unshift(newTask);
  saveState();

  // Асинхронно запускаем анализ и выполнение
  void analyzeAndRunTask(newTask.id);

  return { success: true, task: sanitizeTask(newTask) };
}

export function pauseAiTask(taskId: string): { success: boolean; task?: AiTask; error?: string } {
  const task = state.currentTasks.find((t) => t.id === taskId);
  if (!task) return { success: false, error: 'Текущая задача не найдена' };
  if (task.status !== 'analyzing' && task.status !== 'running') {
    return { success: false, error: 'Задачу можно приостановить только во время анализа или выполнения' };
  }

  task.status = 'paused';
  const controller = activeAbortControllers.get(taskId);
  if (controller) {
    controller.abort(new Error('Приостановлено пользователем'));
  }
  saveState();
  return { success: true, task: sanitizeTask(task) };
}

export function resumeAiTask(taskId: string): { success: boolean; task?: AiTask; error?: string } {
  const task = state.currentTasks.find((t) => t.id === taskId);
  if (!task) return { success: false, error: 'Задача не найдена' };
  if (task.status !== 'paused') {
    return { success: false, error: 'Задача не находится на паузе' };
  }

  if (task.actions.length === 0 && !task.aiSummary) {
    // Была поставлена на паузу ещё на этапе анализа ИИ
    task.status = 'analyzing';
    saveState();
    void analyzeAndRunTask(task.id);
  } else if (!task.autoApply && task.currentActionIndex === 0 && task.actions.every((a) => a.status === 'pending')) {
    task.status = 'awaiting_approval';
    saveState();
  } else {
    task.status = 'running';
    saveState();
    void runTaskActionsLoop(task.id);
  }
  return { success: true, task: sanitizeTask(task) };
}

export function restartAiTask(taskId: string): { success: boolean; task?: AiTask; error?: string } {
  const task = state.currentTasks.find((t) => t.id === taskId);
  if (!task) return { success: false, error: 'Задача не найдена' };

  const controller = activeAbortControllers.get(taskId);
  if (controller) {
    controller.abort(new Error('Перезапуск задачи'));
  }

  task.startedAt = Date.now();
  task.currentActionIndex = 0;
  task.error = undefined;

  if (task.actions.length === 0) {
    task.aiSummary = '';
    task.status = 'analyzing';
    saveState();
    void analyzeAndRunTask(task.id);
  } else {
    task.actions = task.actions.map((a) => ({
      ...a,
      status: 'pending',
      output: undefined,
      error: undefined,
      startedAt: undefined,
      finishedAt: undefined,
      rollbackSnapshot: undefined,
    }));
    task.status = 'running';
    saveState();
    void runTaskActionsLoop(task.id);
  }

  return { success: true, task: sanitizeTask(task) };
}

export function approveAiTask(
  taskId: string,
  selectedActionIds?: string[]
): { success: boolean; task?: AiTask; error?: string } {
  const task = state.currentTasks.find((t) => t.id === taskId);
  if (!task) return { success: false, error: 'Задача не найдена' };
  if (task.status !== 'awaiting_approval') {
    return { success: false, error: 'Задача не ожидает подтверждения' };
  }

  if (Array.isArray(selectedActionIds)) {
    const allowed = new Set(selectedActionIds);
    for (const act of task.actions) {
      if (!allowed.has(act.id)) {
        act.status = 'skipped';
      }
    }
  }

  task.status = 'running';
  saveState();
  void runTaskActionsLoop(task.id);
  return { success: true, task: sanitizeTask(task) };
}

export function rejectAiTask(taskId: string): { success: boolean; task?: AiTask; error?: string } {
  const task = state.currentTasks.find((t) => t.id === taskId);
  if (!task) return { success: false, error: 'Задача не найдена' };

  const controller = activeAbortControllers.get(taskId);
  if (controller) {
    controller.abort(new Error('Отклонено пользователем'));
  }

  task.actions.forEach((a) => {
    if (a.status === 'pending' || a.status === 'running') {
      a.status = 'skipped';
    }
  });
  task.status = 'rejected';
  task.finishedAt = Date.now();
  moveTaskToCompleted(task);
  return { success: true, task: sanitizeTask(task) };
}

export async function rollbackAiTask(taskId: string): Promise<{ success: boolean; task?: AiTask; error?: string }> {
  const task = state.completedTasks.find((t) => t.id === taskId);
  if (!task) return { success: false, error: 'Завершённая задача не найдена' };
  if (task.status === 'rolled_back') {
    return { success: false, error: 'Изменения этой задачи уже откачены' };
  }

  const appliedCount = task.actions.filter((a) => a.status === 'applied').length;
  if (appliedCount === 0) {
    return { success: false, error: 'В этой задаче нет применённых изменений для отката' };
  }

  const logs: string[] = [];
  // Откатываем строго в обратном порядке (LIFO)
  for (let i = task.actions.length - 1; i >= 0; i--) {
    const act = task.actions[i];
    if (act.status === 'applied') {
      const logLine = await rollbackSingleAction(act);
      logs.push(logLine);
    }
  }

  task.status = 'rolled_back';
  task.rolledBackAt = Date.now();
  task.rollbackLog = logs.join('\n');
  saveState();

  return { success: true, task: sanitizeTask(task) };
}

export function deleteAiTask(taskId: string): boolean {
  const curLen = state.currentTasks.length;
  state.currentTasks = state.currentTasks.filter((t) => t.id !== taskId);
  const compLen = state.completedTasks.length;
  state.completedTasks = state.completedTasks.filter((t) => t.id !== taskId);
  const changed = state.currentTasks.length !== curLen || state.completedTasks.length !== compLen;
  if (changed) saveState();
  return changed;
}

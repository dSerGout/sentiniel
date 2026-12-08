export interface SystemMetrics {
  cpuUsagePercent: number;
  cpuCores: number;
  cpuModel: string;
  memoryTotalBytes: number;
  memoryUsedBytes: number;
  memoryFreeBytes: number;
  memoryUsagePercent: number;
  swapTotalBytes: number;
  swapUsedBytes: number;
  swapUsagePercent: number;
  diskTotalBytes: number;
  diskUsedBytes: number;
  diskUsagePercent: number;
  networkRxBps: number;
  networkTxBps: number;
  networkTotalRxBytes: number;
  networkTotalTxBytes: number;
  loadAverage: [number, number, number]; // 1m, 5m, 15m
  uptimeSeconds: number;
  hostname: string;
  osPlatform: string;
  osRelease: string;
  activeServices: VpsService[];
}

export interface VpsService {
  name: string;
  displayName: string;
  status: 'active' | 'inactive' | 'failed';
  memoryMb: number;
  cpuPercent: number;
  pid: number;
  uptime: string;
}

export type ThreatLevel = 'normal' | 'elevated' | 'under_attack';

export interface IncomingRequest {
  id: string;
  timestamp: number;
  ip: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  userAgent: string;
  countryCode?: string;
  isSuspicious: boolean;
  threatReason?: string;
  blockedAction: 'none' | 'flagged_dry_run' | 'blocked_enforced';
  isVpn?: boolean;
  vpnProtocol?: 'WireGuard' | 'OpenVPN' | 'Xray (VLESS)' | 'Shadowsocks' | 'IPsec';
  isWhitelisted?: boolean;
}

export interface DdosStatus {
  isAttacking: boolean;
  threatLevel: ThreatLevel;
  attackType: string;
  currentRps: number;
  peakRps: number;
  baselineRps: number;
  activeSuspiciousIpsCount: number;
  attackStartTime?: number;
  totalRequestsAnalyzed: number;
  rpsHistory: { timestamp: number; rps: number; normalRps: number; vpnRps?: number; attackRps: number }[];
}

export interface WhitelistItem {
  id: string;
  ipOrCidr: string;
  comment: string;
  addedAt: number;
  isVpnGateway?: boolean;
}

export interface BlockedIp {
  ip: string;
  reason: string;
  firstSeen: number;
  lastSeen: number;
  requestCount: number;
  isAutoBlocked: boolean;
  status: 'flagged_dry_run' | 'actively_blocked';
  country?: string;
  samplePath: string;
}

export interface SecurityConfig {
  activeDefenseEnabled: boolean; // false by default
  autoBlockSuspiciousIps: boolean;
  rateLimitThresholdRps: number;
  banDurationMinutes: number;
  scannerFilterEnabled: boolean;
  allowVpnTraffic: boolean;
}

export interface BackupItem {
  id: string;
  name: string;
  type: 'full_snapshot' | 'databases' | 'web_files' | 'system_configs';
  sizeBytes: number;
  createdAt: number;
  durationSeconds: number;
  status: 'completed' | 'in_progress' | 'failed';
  checksum: string;
  storageLocation: 'local_nvme' | 's3_cloud' | 'remote_sftp';
  verified: boolean;
}

export interface BackupScheduleConfig {
  enabled: boolean;
  frequency: 'every_6h' | 'daily_night' | 'weekly_sunday';
  target: 'full_snapshot' | 'databases' | 'web_files' | 'system_configs';
  destination: 'local_nvme' | 's3_cloud' | 'remote_sftp';
  retentionCount: number;
  nextRunTimestamp: number;
  lastRunTimestamp?: number;
}

// Настройки SSH и тоннелей
export interface SshConfig {
  port: number;
  host: string;
  username: string;
  permitRootLogin: boolean;
  passwordAuthentication: boolean;
  maxAuthTries: number;
  activeSessions: SshSession[];
  tunnelStatus: 'active' | 'stopped';
  publicKeyEd25519: string;
}

export interface SshSession {
  id: string;
  user: string;
  clientIp: string;
  connectedAt: number;
  tty: string;
}

// Системные твики ядра Linux
export interface SystemTweaks {
  bbrEnabled: boolean;
  tcpFastOpen: boolean;
  swappiness: number; // 10 - 60
  ipForwarding: boolean;
  somaxconn: number;
  tcpTwReuse: boolean;
  icmpIgnoreBroadcasts: boolean;
}

// Правила фаервола UFW
export interface FirewallRule {
  id: string;
  port: number;
  protocol: 'tcp' | 'udp';
  action: 'allow' | 'limit' | 'deny';
  comment: string;
  enabled: boolean;
}

// Настройки VPN туннелей (WireGuard / Xray / Shadowsocks)
export interface VpnPeer {
  id: string;
  name: string;
  assignedIp: string;
  publicKey: string;
  rxBytes: number;
  txBytes: number;
  lastHandshake: number;
  status: 'online' | 'idle' | 'offline';
  protocol: 'WireGuard' | 'Xray (VLESS)' | 'Shadowsocks';
}

export interface VpnServerConfig {
  enabled: boolean;
  listenPort: number;
  serverSubnet: string;
  serverEndpoint: string;
  dnsServer: string;
  totalPeers: number;
  peers: VpnPeer[];
}

// --- Новые типы для расширенных настроек сервера ---

// SSL/TLS Сертификаты
export interface SslCertificate {
  id: string;
  domain: string;
  altNames: string[];
  issuer: string;
  validFrom: number;
  validTo: number;
  daysRemaining: number;
  status: 'valid' | 'expiring' | 'expired';
  autoRenew: boolean;
  keyType: string;
  certPath: string;
}

// Пакеты ОС и обновления
export interface OsPackage {
  name: string;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  description: string;
  section: string;
  sizeMb: number;
}

// Системные процессы (ps aux)
export interface SystemProcess {
  pid: number;
  ppid: number;
  user: string;
  cpuPercent: number;
  memoryPercent: number;
  memoryMb: number;
  uptime: string;
  command: string;
  name: string;
  priority: number;
  state: 'running' | 'sleeping' | 'stopped' | 'zombie';
}

// Сетевые порты (netstat / ss -tulpn)
export interface NetworkPortUsage {
  protocol: 'tcp' | 'udp';
  localAddress: string;
  port: number;
  foreignAddress: string;
  state: 'LISTEN' | 'ESTABLISHED' | 'TIME_WAIT' | 'CLOSE_WAIT' | 'UNCONN';
  pid: number;
  processName: string;
  serviceDescription: string;
}

// PM2 Процессы
export interface Pm2Process {
  id: number;
  name: string;
  status: 'online' | 'stopped' | 'errored';
  mode: 'fork' | 'cluster';
  cpu: number;
  memoryMb: number;
  restarts: number;
  uptime: string;
  script: string;
  instances: number;
  nodeVersion: string;
}

// Задачи планировщика CRON
export interface CronJob {
  id: string;
  schedule: string;
  humanSchedule: string;
  command: string;
  comment: string;
  user: string;
  enabled: boolean;
  lastRun?: number;
  lastStatus?: 'success' | 'failed';
  nextRun?: number;
}

// Файловый проводник (SFTP)
export interface FileItem {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
  permissions: string; // rwxr-xr-x
  octalPermissions: string; // 0755
  owner: string;
  group: string;
  extension?: string;
}

// Авторизация и статус сессии
export interface AuthState {
  isAuthenticated: boolean;
  setupRequired: boolean;
  username: string;
}

// Конфигурация HTTPS и SSL сервера
export interface HttpsConfig {
  httpsEnabled: boolean;
  enforceHttpsRedirect: boolean;
  hstsEnabled: boolean;
  http2Enabled: boolean;
  http3QuicEnabled: boolean;
  sslPort: number;
  httpPort: number;
  activeDomain: string;
  activeCertificateId: string;
  activeCertificateName: string;
  tlsVersion: string;
  cipherSuite: string;
  ocspStapling: boolean;
  panelUrl: string;
  nginxConfigSnippet: string;
  certbotAutoRenew: boolean;
  lastUpdated: number;
}

// --- ИИ-Менеджер Сервера (AI Autonomous Agent) ---

export type AiProviderProtocol = 'openai' | 'anthropic' | 'gemini' | 'custom';

export interface AiProviderConfig {
  id: string;
  name: string;
  protocol: AiProviderProtocol;
  baseUrl: string;
  apiKey?: string; // Только при отправке на сервер; с сервера возвращается замаскированным
  apiKeyMasked?: string;
  hasApiKey?: boolean;
  model: string;
  temperature: number;
  maxTokens?: number; // Лимит токенов/символов ответа (по умолчанию 30000)
  streamEnabled?: boolean; // Потоковая передача ответа (SSE, по умолчанию true)
  // Поля для кастомных провайдеров и прокси
  exactEndpoint?: boolean; // Не дописывать /v1/chat/completions к URL
  authHeaderName?: string; // Напр. Authorization, X-API-Key, api-key
  authHeaderPrefix?: string; // Напр. "Bearer " или пусто
  extraHeaders?: Record<string, string>;
  customBodyTemplate?: string; // Необязательный JSON шаблон с {{model}}, {{system}}, {{prompt}}, {{messages}}
  responsePath?: string; // Путь к тексту ответа в JSON (напр. data.answer или choices.0.message.content)
  createdAt: number;
  lastTestedAt?: number;
  lastTestStatus?: 'ok' | 'error';
  lastTestMessage?: string;
}

export type AiActionType =
  | 'shell_exec'
  | 'file_write'
  | 'file_delete'
  | 'firewall_add'
  | 'firewall_delete'
  | 'security_block_ip'
  | 'security_unblock_ip'
  | 'security_toggle_defense'
  | 'whitelist_add'
  | 'whitelist_remove'
  | 'tweaks_update'
  | 'ssh_config_update'
  | 'cron_add'
  | 'cron_toggle'
  | 'cron_delete'
  | 'pm2_action'
  | 'pm2_add'
  | 'vpn_add_peer'
  | 'vpn_delete_peer'
  | 'https_update'
  | 'service_restart'
  | 'backup_create';

export type AiActionStatus =
  | 'pending'
  | 'running'
  | 'applied'
  | 'skipped'
  | 'failed'
  | 'rolled_back';

export interface AiServerAction {
  id: string;
  type: AiActionType;
  title: string;
  description?: string;
  params: Record<string, any>;
  rollbackCommand?: string;
  status: AiActionStatus;
  output?: string;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
  changeSummary?: string;
  canRollback?: boolean;
  rollbackDetails?: string;
}

export type AiTaskStatus =
  | 'analyzing'
  | 'awaiting_approval'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'rejected'
  | 'rolled_back';

export interface AiTask {
  id: string;
  prompt: string;
  intentTags: string[];
  providerId: string;
  providerName: string;
  model: string;
  autoApply: boolean;
  status: AiTaskStatus;
  systemPromptPreview?: string;
  hasSystemPrompt?: boolean;
  streamingText?: string;
  streamChars?: number;
  aiSummary: string;
  aiReasoning?: string;
  actions: AiServerAction[];
  currentActionIndex: number;
  createdAt: number;
  startedAt: number;
  finishedAt?: number;
  rolledBackAt?: number;
  rollbackLog?: string;
  error?: string;
}

export interface AiManagerConfig {
  activeProviderId: string | null;
  autoApply: boolean; // По умолчанию true (без согласования)
  customInstructions: string;
}

// --- Автообновление панели (GitHub Releases) ---

export interface PanelUpdateInfo {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  tagName: string;
  name: string;
  body: string; // changelog / что нового
  publishedAt: string;
  assets: PanelUpdateAsset[];
}

export interface PanelUpdateAsset {
  name: string;
  browserDownloadUrl: string;
  size: number;
  downloadCount: number;
}

export interface PanelUpdateState {
  lastChecked: number | null;
  updateInfo: PanelUpdateInfo | null;
  checking: boolean;
  installInProgress: boolean;
  installLog: string[];
}

// --- Двухфакторная аутентификация (TOTP / Authenticator App) ---

export type TwoFactorMode = 'none' | 'password_only' | 'password_plus_2fa' | '2fa_only';

export interface TwoFactorSettings {
  enabled: boolean;
  mode: TwoFactorMode;
  secret: string | null; // base32 secret
  backupCodes: string[]; // 8 one-time recovery codes
  qrCodeUrl: string | null; // otpauth:// URL
  verifiedAt: number | null;
}

export interface TOTPSecret {
  secret: string; // base32
  uri: string; // otpauth://totp/VPS%20Sentinel:admin?secret=...&issuer=VPS%20Sentinel
  qrCodeDataUrl: string; // data:image/svg+xml;base64,...
  backupCodes: string[];
}

export interface VerifyTOTPRequest {
  token: string; // 6-digit code
  backupCode?: string;
}

export interface VerifyTOTPResponse {
  success: boolean;
  token?: string; // session token on success
  error?: string;
  remainingBackupCodes?: number;
}

// --- WireGuard VPN реал-конфиги ---

export interface WireGuardPeerConfig {
  name: string;
  privateKey: string;
  publicKey: string;
  presharedKey: string | null;
  allowedIp: string;
  enabled: boolean;
  createdAt: string;
  // Опциональная телеметрия, если пир синхронизирован с wg-интерфейсом
  rxBytes?: number;
  txBytes?: number;
  lastHandshake?: number;
  status?: 'online' | 'idle' | 'offline';
}

export interface WireGuardServerConfig {
  enabled: boolean;
  listenPort: number;
  serverSubnet: string;
  serverEndpoint: string; // real public IP:port
  privateKey: string;
  publicKey: string;
  listenPortRange: string;
  peers: WireGuardPeerConfig[];
}

// Расширяем VpnServerConfig полями WireGuard
export interface VpnServerConfigExtended extends VpnServerConfig {
  wireguard?: WireGuardServerConfig;
}

